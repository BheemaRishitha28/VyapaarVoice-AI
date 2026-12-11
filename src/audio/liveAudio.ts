// Real-time 16kHz PCM microphone capture + 24kHz PCM playback for Gemini Live API

export function isMicrophoneSupported(): boolean {
  return Boolean(typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
}

export async function listAudioDevices(): Promise<{
  microphones: MediaDeviceInfo[];
  speakers: MediaDeviceInfo[];
  sinkSelectionSupported: boolean;
}> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
    return { microphones: [], speakers: [], sinkSelectionSupported: false };
  }
  const devices = await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]);
  const microphones = devices.filter((d) => d.kind === 'audioinput');
  const speakers = devices.filter((d) => d.kind === 'audiooutput');
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const sinkSelectionSupported = Boolean(AudioCtx && 'setSinkId' in AudioCtx.prototype);
  return { microphones, speakers, sinkSelectionSupported };
}

export class LiveAudioEngine {
  private captureCtx: AudioContext | null = null;
  private playbackCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private silentSinkNode: GainNode | null = null;
  private outputGain: GainNode | null = null;
  private nextPlaybackTime = 0;
  private activeSources = new Set<AudioBufferSourceNode>();
  private micMuted = false;
  private speakerMuted = false;
  private levelCallback?: (level: number) => void;
  private playbackLevelTimer: number | null = null;
  private lastOutputAudioEndMs = 0;
  private preferredSpeakerId = '';

  /**
   * Call synchronously inside user click/tap gesture so browsers unlock WebAudio playback.
   */
  public warmUp(): void {
    try {
      const ctx = this.ensurePlaybackContext();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }
    } catch {
      // ignore if AudioContext unavailable
    }
  }

  public async startCapture(
    onPcmChunk: (base64Pcm16k: string) => void,
    onMicLevel: (level: number) => void,
    onSpeakerLevel?: (level: number) => void,
    preferredMicId?: string,
    preferredSpeakerId?: string
  ): Promise<void> {
    if (!isMicrophoneSupported()) {
      throw new Error('Browser microphone API is unavailable in this context (requires HTTPS or localhost).');
    }

    if (preferredSpeakerId !== undefined) {
      this.preferredSpeakerId = preferredSpeakerId;
    }
    this.levelCallback = onSpeakerLevel;
    this.mediaStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(preferredMicId ? { deviceId: { exact: preferredMicId } } : {}),
        channelCount: 1,
        sampleRate: { ideal: 16000 },
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.captureCtx = new AudioCtx({ sampleRate: 16000 });
    if (this.captureCtx.state === 'suspended') {
      await this.captureCtx.resume();
    }

    this.sourceNode = this.captureCtx.createMediaStreamSource(this.mediaStream);
    // 1024 samples (~64ms at 16kHz; ~21ms at 48kHz) keeps turn-around latency ultra-low
    this.processorNode = this.captureCtx.createScriptProcessor(1024, 1, 1);

    // Route processorNode through a 0-gain sink so Chrome/Edge keep processing without mic echo
    this.silentSinkNode = this.captureCtx.createGain();
    this.silentSinkNode.gain.value = 0;

    this.processorNode.onaudioprocess = (ev) => {
      // Zero output buffer defensively
      const out = ev.outputBuffer.getChannelData(0);
      out.fill(0);

      if (this.micMuted) {
        onMicLevel(0);
        return;
      }

      const input = ev.inputBuffer.getChannelData(0);
      let sum = 0;
      for (let i = 0; i < input.length; i++) {
        sum += input[i] * input[i];
      }
      const rms = Math.sqrt(sum / input.length);
      onMicLevel(Math.min(1, rms * 5.2));

      const downsampled = downsampleBuffer(input, this.captureCtx?.sampleRate || 16000, 16000);
      const pcm16 = new Int16Array(downsampled.length);
      for (let i = 0; i < downsampled.length; i++) {
        const s = Math.max(-1, Math.min(1, downsampled[i]));
        pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }

      const base64 = arrayBufferToBase64(pcm16.buffer);
      onPcmChunk(base64);
    };

    this.sourceNode.connect(this.processorNode);
    this.processorNode.connect(this.silentSinkNode);
    this.silentSinkNode.connect(this.captureCtx.destination);

    this.ensurePlaybackContext();
  }

  private ensurePlaybackContext(): AudioContext {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!this.playbackCtx || this.playbackCtx.state === 'closed') {
      this.playbackCtx = new AudioCtx({ sampleRate: 24000 });
      this.outputGain = this.playbackCtx.createGain();
      this.outputGain.gain.value = this.speakerMuted ? 0 : 1;
      this.outputGain.connect(this.playbackCtx.destination);
      this.nextPlaybackTime = this.playbackCtx.currentTime;
      if (this.preferredSpeakerId) {
        void this.setSinkId(this.preferredSpeakerId);
      }
    }
    if (this.playbackCtx.state === 'suspended') {
      void this.playbackCtx.resume().catch(() => undefined);
    }
    return this.playbackCtx;
  }

  public playPcm24k(base64: string): void {
    if (!base64) return;
    const ctx = this.ensurePlaybackContext();
    if (!this.outputGain) return;

    const bytes = base64ToUint8Array(base64);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    if (sampleCount <= 0) return;

    const view = new DataView(bytes.buffer, bytes.byteOffset, sampleCount * 2);
    const float32 = new Float32Array(sampleCount);
    let sum = 0;

    for (let i = 0; i < sampleCount; i++) {
      const sample = view.getInt16(i * 2, true) / 32768;
      float32[i] = sample;
      sum += sample * sample;
    }

    const rms = Math.min(1, Math.sqrt(sum / sampleCount) * 3.8);
    if (this.levelCallback && !this.speakerMuted) {
      this.levelCallback(rms);
    }

    const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const src = ctx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(this.outputGain);

    const now = ctx.currentTime;
    if (this.nextPlaybackTime < now + 0.015) {
      this.nextPlaybackTime = now + 0.025;
    }

    src.start(this.nextPlaybackTime);
    this.nextPlaybackTime += audioBuffer.duration;
    this.lastOutputAudioEndMs = Date.now() + Math.max(0, (this.nextPlaybackTime - now) * 1000);
    this.activeSources.add(src);
    src.onended = () => {
      this.activeSources.delete(src);
      if (this.activeSources.size === 0 && this.levelCallback) {
        this.levelCallback(0);
      }
    };
  }

  public clearPlayback(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    this.activeSources.clear();
    if (this.playbackCtx) {
      this.nextPlaybackTime = this.playbackCtx.currentTime;
    }
    this.lastOutputAudioEndMs = 0;
    this.levelCallback?.(0);
  }

  public isAudioPlaying(): boolean {
    return this.activeSources.size > 0 || Date.now() < this.lastOutputAudioEndMs;
  }

  public setMicMuted(muted: boolean): void {
    this.micMuted = muted;
  }

  public async setSinkId(deviceId: string): Promise<void> {
    this.preferredSpeakerId = deviceId;
    const ctx = this.playbackCtx as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (ctx && typeof ctx.setSinkId === 'function' && deviceId) {
      await ctx.setSinkId(deviceId).catch(() => undefined);
    }
  }

  public setSpeakerMuted(muted: boolean): void {
    this.speakerMuted = muted;
    if (this.outputGain && this.playbackCtx) {
      this.outputGain.gain.setValueAtTime(muted ? 0 : 1, this.playbackCtx.currentTime);
    }
  }

  public async stop(): Promise<void> {
    this.clearPlayback();
    if (this.playbackLevelTimer) {
      window.clearInterval(this.playbackLevelTimer);
      this.playbackLevelTimer = null;
    }
    if (this.processorNode) {
      this.processorNode.onaudioprocess = null;
      try {
        this.processorNode.disconnect();
      } catch {
        // ignore
      }
      this.processorNode = null;
    }
    if (this.silentSinkNode) {
      try {
        this.silentSinkNode.disconnect();
      } catch {
        // ignore
      }
      this.silentSinkNode = null;
    }
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }
    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        track.stop();
      }
      this.mediaStream = null;
    }
    if (this.captureCtx && this.captureCtx.state !== 'closed') {
      await this.captureCtx.close().catch(() => undefined);
      this.captureCtx = null;
    }
    if (this.playbackCtx && this.playbackCtx.state !== 'closed') {
      await this.playbackCtx.close().catch(() => undefined);
      this.playbackCtx = null;
    }
  }
}

function downsampleBuffer(buffer: Float32Array, sampleRate: number, outRate: number): Float32Array {
  if (sampleRate === outRate || sampleRate < outRate) return buffer;
  const ratio = sampleRate / outRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...sub);
  }
  return btoa(binary);
}

function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}
