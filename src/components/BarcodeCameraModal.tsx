import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, ScanLine, X } from 'lucide-react';
import { api } from '../api/client';
import { GlassBadge, GlassButton, GlassPanel } from './GlassUI';

interface BarcodeDetectorLike {
  detect: (src: HTMLVideoElement | HTMLCanvasElement) => Promise<Array<{ rawValue?: string }>>;
}

interface BarcodeDetectorStatic {
  new (opts?: { formats?: string[] }): BarcodeDetectorLike;
  getSupportedFormats?: () => Promise<string[]>;
}

export interface CameraScanSuggestion {
  barcode?: string;
  name?: string;
  brand?: string;
  category?: string;
  pack_size?: string;
  unit?: string;
}

interface BarcodeCameraModalProps {
  open: boolean;
  title?: string;
  onClose: () => void;
  onBarcodeDetected: (barcode: string, snapshotDataUrl?: string, suggestion?: CameraScanSuggestion | null) => void;
}

export const BarcodeCameraModal: React.FC<BarcodeCameraModalProps> = ({
  open,
  title = 'Scan Barcode (Camera)',
  onClose,
  onBarcodeDetected,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>('Requesting camera access...');
  const [cameraActive, setCameraActive] = useState(false);
  const [analyzingFrame, setAnalyzingFrame] = useState(false);
  const [manualCode, setManualCode] = useState('');

  const stopCamera = () => {
    if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  };

  // Attach MediaStream reliably whenever video element mounts
  useEffect(() => {
    if (!cameraActive || !streamRef.current || !videoRef.current) return;
    const video = videoRef.current;
    if (video.srcObject !== streamRef.current) {
      video.srcObject = streamRef.current;
    }
    void video.play().catch(() => undefined);
  }, [cameraActive]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      return;
    }
    let cancelled = false;
    setManualCode('');
    setAnalyzingFrame(false);
    setStatusMsg('Requesting camera access...');

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setStatusMsg('Camera access unavailable on this browser. Type barcode below.');
        return;
      }
      try {
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        setCameraActive(true);

        const BdCtor = (window as unknown as { BarcodeDetector?: BarcodeDetectorStatic }).BarcodeDetector;
        if (!BdCtor) {
          setStatusMsg('Camera live — hold barcode steady and tap "Capture & Read Barcode" below, or type digits.');
          return;
        }

        let detector: BarcodeDetectorLike | null = null;
        try {
          const supported = BdCtor.getSupportedFormats ? await BdCtor.getSupportedFormats() : [];
          const wanted = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code', 'itf'];
          const usable = supported.length > 0 ? wanted.filter((f) => supported.includes(f)) : wanted;
          detector = usable.length > 0 ? new BdCtor({ formats: usable }) : new BdCtor();
        } catch {
          try {
            detector = new BdCtor();
          } catch {
            detector = null;
          }
        }

        if (!detector) {
          setStatusMsg('Camera live — tap "Capture & Read Barcode" below to scan with AI camera.');
          return;
        }

        setStatusMsg('Camera active — point at barcode or tap "Capture & Read Barcode".');
        const scanLoop = async () => {
          if (cancelled || !streamRef.current || !videoRef.current || !detector) return;
          try {
            if (videoRef.current.readyState >= 2 && videoRef.current.videoWidth > 0) {
              const hits = await detector.detect(videoRef.current);
              if (hits?.[0]?.rawValue) {
                const raw = hits[0].rawValue.trim();
                let snap: string | undefined;
                try {
                  const canvas = document.createElement('canvas');
                  canvas.width = videoRef.current.videoWidth || 640;
                  canvas.height = videoRef.current.videoHeight || 480;
                  canvas.getContext('2d')?.drawImage(videoRef.current, 0, 0);
                  snap = canvas.toDataURL('image/jpeg', 0.78);
                } catch {
                  // ignore snapshot failure
                }
                stopCamera();
                onBarcodeDetected(raw, snap, null);
                return;
              }
            }
          } catch {
            // continue scanning
          }
          if (!cancelled && streamRef.current) {
            timerRef.current = window.setTimeout(() => void scanLoop(), 380);
          }
        };
        timerRef.current = window.setTimeout(() => void scanLoop(), 450);
      } catch (err) {
        const msg =
          err && typeof err === 'object' && 'name' in err && String((err as { name: unknown }).name).includes('NotAllowed')
            ? 'Camera permission denied. Allow camera permission in browser settings or type barcode below.'
            : 'Unable to open camera on this device. Enter barcode manually below.';
        setStatusMsg(msg);
      }
    };

    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, onBarcodeDetected]);

  if (!open) return null;

  const capturePhotoAndRead = async () => {
    const cleanManual = manualCode.trim();
    if (cleanManual) {
      stopCamera();
      onBarcodeDetected(cleanManual, undefined, null);
      return;
    }
    if (!videoRef.current || videoRef.current.readyState < 2 || videoRef.current.videoWidth <= 0) {
      setStatusMsg('Camera video frame not ready yet. Wait a second or enter barcode below.');
      return;
    }

    setAnalyzingFrame(true);
    setStatusMsg('Reading camera frame (barcode & product label)...');
    let snap = '';
    try {
      const canvas = document.createElement('canvas');
      canvas.width = videoRef.current.videoWidth || 640;
      canvas.height = videoRef.current.videoHeight || 480;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      snap = canvas.toDataURL('image/jpeg', 0.85);
    } catch {
      setAnalyzingFrame(false);
      setStatusMsg('Could not capture frame from camera.');
      return;
    }

    try {
      const analysis = await api.analyzeProductImage(snap, 'image/jpeg');
      const detectedCode = String(analysis.suggestion?.barcode || '').trim();
      if (detectedCode || analysis.suggestion?.name) {
        stopCamera();
        onBarcodeDetected(detectedCode, snap, analysis.suggestion);
        return;
      }
      setStatusMsg(analysis.message || 'No barcode or label recognized in frame. Hold closer and try again.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Camera scan analysis failed — try again or type barcode.');
    } finally {
      setAnalyzingFrame(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 95,
        background: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 14,
      }}
    >
      <GlassPanel
        prism
        style={{
          width: 'min(480px, 100%)',
          padding: 18,
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ScanLine size={18} color="var(--primary-blue)" />
            <h2 className="lg-card-title">{title}</h2>
          </div>
          <GlassButton
            type="button"
            size="sm"
            variant="glass"
            onClick={() => {
              stopCamera();
              onClose();
            }}
          >
            <X size={14} /> Close
          </GlassButton>
        </div>

        <GlassBadge tone={cameraActive ? 'emerald' : 'amber'}>{statusMsg}</GlassBadge>

        {cameraActive && (
          <div style={{ position: 'relative', borderRadius: 14, overflow: 'hidden', background: '#0f172a' }}>
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              onLoadedMetadata={() => void videoRef.current?.play().catch(() => undefined)}
              style={{ width: '100%', maxHeight: 240, objectFit: 'cover', display: 'block' }}
            />
            <div
              aria-hidden="true"
              style={{
                position: 'absolute',
                inset: '22% 12%',
                border: '2px solid rgba(56, 189, 248, 0.85)',
                borderRadius: 12,
                pointerEvents: 'none',
              }}
            />
          </div>
        )}

        {cameraActive && (
          <GlassButton
            type="button"
            variant="secondary"
            disabled={analyzingFrame}
            onClick={() => void capturePhotoAndRead()}
          >
            <Camera size={15} /> {analyzingFrame ? 'Reading Barcode & Label...' : 'Capture & Read Barcode'}
          </GlassButton>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualCode.trim()) return;
            stopCamera();
            onBarcodeDetected(manualCode.trim(), undefined, null);
          }}
          style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}
        >
          <input
            className="lg-input"
            style={{ flex: '1 1 180px' }}
            placeholder="Scan or type barcode (e.g. 8901058001122)"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
          />
          <GlassButton type="submit" size="sm" variant="primary" disabled={!manualCode.trim()}>
            <CheckCircle2 size={14} /> Use Code
          </GlassButton>
        </form>
      </GlassPanel>
    </div>
  );
};
