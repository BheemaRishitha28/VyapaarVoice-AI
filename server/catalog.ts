export interface SupportedLanguage {
  code: string;
  name: string;
  nativeName: string;
  speechMode: 'native_live' | 'reasoning_tts_fallback';
  note: string;
}

export interface GeminiVoiceOption {
  name: string;
  tone: string;
  description: string;
  styleTags: string[];
}

export const INDIAN_LANGUAGES: SupportedLanguage[] = [
  { code: 'en-IN', name: 'English', nativeName: 'English', speechMode: 'native_live', note: 'Native Gemini Live voice' },
  { code: 'te-IN', name: 'Telugu', nativeName: 'తెలుగు', speechMode: 'native_live', note: 'Native Gemini Live voice + Tanglish support' },
  { code: 'hi-IN', name: 'Hindi', nativeName: 'हिन्दी', speechMode: 'native_live', note: 'Native Gemini Live voice + Hinglish support' },
  { code: 'ta-IN', name: 'Tamil', nativeName: 'தமிழ்', speechMode: 'native_live', note: 'Native Gemini Live voice' },
  { code: 'kn', name: 'Kannada', nativeName: 'ಕನ್ನಡ', speechMode: 'native_live', note: 'Gemini speech & reasoning supported' },
  { code: 'ml', name: 'Malayalam', nativeName: 'മലയാളം', speechMode: 'native_live', note: 'Gemini speech & reasoning supported' },
  { code: 'bn-BD', name: 'Bengali', nativeName: 'বাংলা', speechMode: 'native_live', note: 'Native Gemini Live voice' },
  { code: 'mr-IN', name: 'Marathi', nativeName: 'मराठी', speechMode: 'native_live', note: 'Native Gemini Live voice' },
  { code: 'gu', name: 'Gujarati', nativeName: 'ગુજરાતી', speechMode: 'native_live', note: 'Gemini speech & reasoning supported' },
  { code: 'pa', name: 'Punjabi', nativeName: 'ਪੰਜਾਬੀ', speechMode: 'reasoning_tts_fallback', note: 'Reasoning + TTS pipeline fallback' },
  { code: 'or', name: 'Odia', nativeName: 'ଓଡ଼ିଆ', speechMode: 'reasoning_tts_fallback', note: 'Reasoning + TTS pipeline fallback' },
  { code: 'as', name: 'Assamese', nativeName: 'অসমীয়া', speechMode: 'reasoning_tts_fallback', note: 'Reasoning + TTS pipeline fallback' },
  { code: 'ur', name: 'Urdu', nativeName: 'اردو', speechMode: 'reasoning_tts_fallback', note: 'Reasoning + TTS pipeline fallback' },
  { code: 'ks', name: 'Kashmiri', nativeName: 'कश्मीरी', speechMode: 'reasoning_tts_fallback', note: 'Reasoning + TTS pipeline fallback' },
  { code: 'kok', name: 'Konkani', nativeName: 'कोंकणी', speechMode: 'reasoning_tts_fallback', note: 'Reasoning + TTS pipeline fallback' },
];

export const GEMINI_PREBUILT_VOICES: GeminiVoiceOption[] = [
  { name: 'Aoede', tone: 'Warm & Breezy', description: 'Soft, approachable default voice for everyday shop conversations.', styleTags: ['soft', 'warm', 'friendly', 'female', 'default'] },
  { name: 'Zephyr', tone: 'Bright & Clear', description: 'Crisp, upbeat clarity ideal for busy shop counters.', styleTags: ['bright', 'clear', 'soft', 'female'] },
  { name: 'Kore', tone: 'Firm & Crisp', description: 'Confident, structured delivery for stock and order readbacks.', styleTags: ['firm', 'crisp', 'clear', 'female'] },
  { name: 'Leda', tone: 'Youthful & Energetic', description: 'Light, brisk tone for quick inventory updates.', styleTags: ['energetic', 'youthful', 'fast', 'female'] },
  { name: 'Puck', tone: 'Upbeat & Lively', description: 'Friendly conversational pace with lively inflection.', styleTags: ['lively', 'upbeat', 'friendly', 'male'] },
  { name: 'Charon', tone: 'Calm & Informative', description: 'Steady, unhurried delivery suited for detailed summaries.', styleTags: ['calm', 'slow', 'informative', 'male'] },
  { name: 'Orus', tone: 'Steady & Measured', description: 'Balanced, composed tone for order confirmations.', styleTags: ['steady', 'calm', 'firm', 'male'] },
  { name: 'Fenrir', tone: 'Expressive & Dynamic', description: 'Rich, emphatic voice for alerts and active counters.', styleTags: ['expressive', 'dynamic', 'deep', 'male'] },
];

export function resolveLanguageOption(input: string): SupportedLanguage | undefined {
  const q = input.trim().toLowerCase();
  if (!q) return undefined;
  return INDIAN_LANGUAGES.find(
    (l) =>
      l.code.toLowerCase() === q ||
      l.name.toLowerCase() === q ||
      l.name.toLowerCase().includes(q) ||
      (q === 'english' && l.code === 'en-IN') ||
      (q === 'tanglish' && l.code === 'te-IN') ||
      (q === 'telugu' && l.code === 'te-IN') ||
      (q === 'assamese' && l.code === 'as') ||
      (q === 'kashmiri' && l.code === 'ks')
  );
}

export function resolveVoiceOption(input: string, currentVoice = 'Aoede'): GeminiVoiceOption {
  const q = input.trim().toLowerCase();
  if (!q || q.includes('default') || q.includes('reset')) {
    return GEMINI_PREBUILT_VOICES[0];
  }
  const exact = GEMINI_PREBUILT_VOICES.find((v) => v.name.toLowerCase() === q);
  if (exact) return exact;

  if (q.includes('another') || q.includes('different') || q.includes('next')) {
    const idx = GEMINI_PREBUILT_VOICES.findIndex((v) => v.name.toLowerCase() === currentVoice.toLowerCase());
    return GEMINI_PREBUILT_VOICES[(idx + 1) % GEMINI_PREBUILT_VOICES.length];
  }

  const tagged = GEMINI_PREBUILT_VOICES.find((v) =>
    v.styleTags.some((tag) => q.includes(tag))
  );
  return tagged || GEMINI_PREBUILT_VOICES[0];
}
