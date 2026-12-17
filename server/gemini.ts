import { GoogleGenAI } from '@google/genai';

export interface ChatHistoryItem {
  role: 'user' | 'model';
  text: string;
}

export type ImageSize = '1K' | '2K' | '4K';

// Free-tier fast Gemini models
const TEXT_MODEL = 'gemini-3.5-flash-lite';
const TTS_MODEL = 'gemini-3.8-flash-lite-tts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated v1beta client for TTS (speechMetadata and speechConfig require v1beta)
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

export interface ApiErrorDetails {
  status: number;
  message: string;
}

export function extractApiError(error: unknown): ApiErrorDetails {
  const err = error as { status?: number; code?: number; message?: string };
  const rawStatus = typeof err?.status === 'number'
    ? err.status
    : typeof err?.code === 'number'
      ? err.code
      : 500;
  const rawMessage = typeof err?.message === 'string' ? err.message : 'Unexpected Gemini API error.';

  if (rawStatus === 403 || rawMessage.includes('PERMISSION_DENIED') || rawMessage.includes('API_KEY_INVALID')) {
    return {
      status: rawStatus === 400 ? 400 : 403,
      message: 'Gemini API key is missing or invalid. Please check your key in Settings > Secrets.',
    };
  }
  if (rawStatus === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Free-tier Gemini quota limit reached. Please try again later, or select a billing-enabled API key in Settings > Secrets for higher quota.',
    };
  }
  if (rawStatus === 404 || rawMessage.includes('NOT_FOUND')) {
    return {
      status: 404,
      message: 'Requested Gemini model is currently unavailable.',
    };
  }
  if (rawStatus >= 400 && rawStatus < 500) {
    return {
      status: rawStatus,
      message: 'The AI service could not process this request. Please check your input and try again.',
    };
  }
  return {
    status: 502,
    message: 'Unable to reach the Gemini service right now. Please try again.',
  };
}

function isRetryableError(error: unknown): boolean {
  const err = error as { status?: number; code?: number; message?: string };
  const status = err?.status ?? err?.code;
  const message = typeof err?.message === 'string' ? err.message : '';
  if (status === 429 || message.includes('RESOURCE_EXHAUSTED')) {
    return false;
  }
  if (typeof status === 'number') {
    return status >= 500;
  }
  return true;
}

async function withRetry<T>(operation: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      if (attempt === maxAttempts || !isRetryableError(error)) {
        throw error;
      }
      const delayMs = 300 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw lastError;
}

type SceneType = 'ocean' | 'mountain' | 'forest' | 'cosmos' | 'meadow' | 'aurora';
type CelestialType = 'moon' | 'sun' | 'orb' | 'none';

interface VisualSceneSpec {
  scene: SceneType;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  glowColor: string;
  layerBack: string;
  layerMid: string;
  layerFront: string;
  accentColor: string;
  celestial: CelestialType;
  celestialX: number;
  celestialY: number;
  showStars: boolean;
  showWater: boolean;
  showLightRays: boolean;
}

const VALID_SCENES = new Set<SceneType>(['ocean', 'mountain', 'forest', 'cosmos', 'meadow', 'aurora']);
const VALID_CELESTIALS = new Set<CelestialType>(['moon', 'sun', 'orb', 'none']);

function safeHex(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
      return trimmed;
    }
    if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
      const r = trimmed[1];
      const g = trimmed[2];
      const b = trimmed[3];
      return `#${r}${r}${g}${g}${b}${b}`;
    }
  }
  return fallback;
}

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}

function renderSereneBackdropSvg(raw: Partial<VisualSceneSpec>, size: ImageSize): string {
  const dims: Record<ImageSize, { width: number; height: number }> = {
    '1K': { width: 1280, height: 720 },
    '2K': { width: 1920, height: 1080 },
    '4K': { width: 2560, height: 1440 },
  };
  const { width, height } = dims[size];

  const scene: SceneType = VALID_SCENES.has(raw.scene as SceneType) ? (raw.scene as SceneType) : 'ocean';
  const celestial: CelestialType = VALID_CELESTIALS.has(raw.celestial as CelestialType)
    ? (raw.celestial as CelestialType)
    : 'moon';

  const skyTop = safeHex(raw.skyTop, '#0a1f3d');
  const skyMid = safeHex(raw.skyMid, '#18447a');
  const skyHorizon = safeHex(raw.skyHorizon, '#5fa3d9');
  const glowColor = safeHex(raw.glowColor, '#cfe9ff');
  const layerBack = safeHex(raw.layerBack, '#1d4b82');
  const layerMid = safeHex(raw.layerMid, '#133663');
  const layerFront = safeHex(raw.layerFront, '#0b2242');
  const accentColor = safeHex(raw.accentColor, '#9fd5ff');

  const cx = Math.round((clamp(raw.celestialX, 18, 82, 68) / 100) * 1280);
  const cy = Math.round((clamp(raw.celestialY, 16, 46, 28) / 100) * 720);
  const showStars = Boolean(raw.showStars);
  const showWater = Boolean(raw.showWater) || scene === 'ocean' || scene === 'aurora';
  const showLightRays = Boolean(raw.showLightRays);

  // Deterministic delicate starfield
  const starsMarkup = showStars
    ? Array.from({ length: 42 }, (_, i) => {
        const sx = ((i * 197 + 63) % 1220) + 30;
        const sy = ((i * 89 + 29) % 340) + 18;
        const r = (i % 4 === 0 ? 2.1 : i % 2 === 0 ? 1.4 : 0.95).toFixed(1);
        const op = (0.35 + ((i * 23) % 55) / 100).toFixed(2);
        return `<circle cx="${sx}" cy="${sy}" r="${r}" fill="#ffffff" opacity="${op}" />`;
      }).join('')
    : '';

  // Optional soft aurora ribbons
  const auroraMarkup =
    scene === 'aurora'
      ? `<g filter="url(#softBlurLg)" opacity="0.58">
          <path d="M -40 240 C 220 90 480 290 780 150 C 980 60 1140 170 1320 110 L 1320 270 C 1100 320 940 220 740 290 C 460 390 210 210 -40 340 Z" fill="url(#auroraGrad)" />
          <path d="M 80 180 C 360 50 620 230 920 120 C 1090 55 1210 140 1320 95 L 1320 185 C 1180 230 1020 165 880 215 C 580 315 320 145 80 260 Z" fill="${accentColor}" opacity="0.45" />
        </g>`
      : '';

  // Optional soft light rays radiating from celestial body
  const lightRaysMarkup = showLightRays
    ? `<g opacity="0.18" filter="url(#softBlurSm)">
        <polygon points="${cx},${cy} ${cx - 340},720 ${cx - 120},720" fill="${glowColor}" />
        <polygon points="${cx},${cy} ${cx - 60},720 ${cx + 140},720" fill="${glowColor}" />
        <polygon points="${cx},${cy} ${cx + 210},720 ${cx + 420},720" fill="${glowColor}" />
      </g>`
    : '';

  // Celestial body (sun, moon, or meditative luminous orb)
  const celestialMarkup =
    celestial === 'none'
      ? ''
      : `<g>
          <circle cx="${cx}" cy="${cy}" r="185" fill="url(#celestialAura)" />
          <circle cx="${cx}" cy="${cy}" r="${celestial === 'sun' ? 56 : 44}" fill="${glowColor}" opacity="0.92" filter="url(#softBlurXs)" />
          <circle cx="${cx}" cy="${cy}" r="${celestial === 'sun' ? 48 : 38}" fill="#ffffff" opacity="${celestial === 'sun' ? '0.88' : '0.82'}" />
          ${
            celestial === 'moon'
              ? `<circle cx="${cx + 15}" cy="${cy - 8}" r="34" fill="${skyMid}" opacity="0.34" />`
              : ''
          }
        </g>`;

  // Scene-specific layered organic silhouettes
  let landscapeMarkup = '';
  if (scene === 'ocean') {
    landscapeMarkup = `
      <path d="M 0 448 Q 220 398 440 434 T 900 426 T 1280 442 L 1280 480 L 0 480 Z" fill="${layerBack}" opacity="0.72" />
      <path d="M 0 462 Q 310 436 620 462 T 1280 456 L 1280 490 L 0 490 Z" fill="${layerMid}" opacity="0.82" />
    `;
  } else if (scene === 'mountain' || scene === 'aurora') {
    landscapeMarkup = `
      <path d="M 0 500 L 180 350 L 360 442 L 560 310 L 760 432 L 990 326 L 1180 416 L 1280 388 L 1280 540 L 0 540 Z" fill="${layerBack}" opacity="0.86" />
      <ellipse cx="640" cy="465" rx="760" ry="62" fill="${glowColor}" opacity="0.16" filter="url(#softBlurLg)" />
      <path d="M 0 530 L 140 422 L 310 492 L 480 402 L 690 486 L 910 392 L 1120 478 L 1280 432 L 1280 570 L 0 570 Z" fill="${layerMid}" opacity="0.92" />
      ${
        !showWater
          ? `<path d="M 0 600 Q 320 520 640 578 T 1280 554 L 1280 720 L 0 720 Z" fill="${layerFront}" />`
          : ''
      }
    `;
  } else if (scene === 'forest') {
    const pines = Array.from({ length: 19 }, (_, i) => {
      const tx = i * 72 + ((i * 19) % 24) - 10;
      const th = 70 + ((i * 37) % 68);
      const baseY = 560 + ((i * 13) % 26);
      const halfW = Math.round(th * 0.24);
      return `<polygon points="${tx},${baseY - th} ${tx - halfW},${baseY} ${tx + halfW},${baseY}" fill="${layerFront}" opacity="0.95" />`;
    }).join('');
    landscapeMarkup = `
      <path d="M 0 470 Q 320 405 640 450 T 1280 430 L 1280 720 L 0 720 Z" fill="${layerBack}" opacity="0.82" />
      <ellipse cx="640" cy="490" rx="760" ry="70" fill="${glowColor}" opacity="0.18" filter="url(#softBlurLg)" />
      <path d="M 0 528 Q 340 488 680 522 T 1280 508 L 1280 720 L 0 720 Z" fill="${layerMid}" opacity="0.9" />
      <g>${pines}</g>
      <path d="M 0 562 Q 360 544 720 564 T 1280 550 L 1280 720 L 0 720 Z" fill="${layerFront}" />
    `;
  } else if (scene === 'cosmos') {
    landscapeMarkup = `
      <g opacity="0.28" filter="url(#softBlurLg)">
        <ellipse cx="380" cy="270" rx="280" ry="130" fill="${glowColor}" transform="rotate(-14 380 270)" />
        <ellipse cx="920" cy="310" rx="300" ry="140" fill="${accentColor}" transform="rotate(12 920 310)" />
      </g>
      <g fill="none" stroke="${accentColor}" stroke-opacity="0.18">
        <circle cx="${cx}" cy="${cy}" r="145" stroke-width="1.2" />
        <circle cx="${cx}" cy="${cy}" r="245" stroke-width="1" />
        <circle cx="${cx}" cy="${cy}" r="360" stroke-width="0.8" />
      </g>
      <path d="M 0 595 Q 320 538 640 578 T 1280 560 L 1280 720 L 0 720 Z" fill="${layerFront}" opacity="0.92" />
    `;
  } else {
    // meadow
    landscapeMarkup = `
      <path d="M 0 476 C 280 416 520 456 800 426 C 1020 404 1160 442 1280 434 L 1280 720 L 0 720 Z" fill="${layerBack}" opacity="0.85" />
      <ellipse cx="640" cy="510" rx="740" ry="58" fill="${glowColor}" opacity="0.2" filter="url(#softBlurLg)" />
      <path d="M 0 536 C 320 492 640 546 960 502 C 1120 482 1220 510 1280 504 L 1280 720 L 0 720 Z" fill="${layerMid}" opacity="0.92" />
      <path d="M 0 598 C 360 562 720 612 1040 578 C 1170 564 1240 582 1280 578 L 1280 720 L 0 720 Z" fill="${layerFront}" />
    `;
  }

  // Calm water reflection plane & ripples
  const waterMarkup = showWater
    ? `<g>
        <rect x="0" y="468" width="1280" height="252" fill="url(#waterGrad)" />
        <ellipse cx="${cx}" cy="490" rx="150" ry="18" fill="${glowColor}" opacity="0.32" filter="url(#softBlurSm)" />
        <path d="M ${cx - 88} 508 H ${cx + 88} M ${cx - 64} 532 H ${cx + 64} M ${cx - 102} 558 H ${cx + 102} M ${cx - 48} 586 H ${cx + 48} M ${cx - 72} 618 H ${cx + 72}"
          stroke="${glowColor}" stroke-width="3.2" stroke-linecap="round" opacity="0.42" filter="url(#softBlurXs)" />
        <path d="M 0 515 Q 320 504 640 516 T 1280 512" fill="none" stroke="${accentColor}" stroke-width="1.6" opacity="0.24" />
        <path d="M 0 572 Q 360 560 720 574 T 1280 566" fill="none" stroke="${accentColor}" stroke-width="1.5" opacity="0.2" />
        <path d="M 0 638 Q 300 626 640 640 T 1280 632" fill="none" stroke="${accentColor}" stroke-width="1.4" opacity="0.16" />
      </g>`
    : '';

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="${width}" height="${height}" preserveAspectRatio="xMidYMid slice">
  <defs>
    <linearGradient id="skyGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${skyTop}" />
      <stop offset="56%" stop-color="${skyMid}" />
      <stop offset="100%" stop-color="${skyHorizon}" />
    </linearGradient>
    <radialGradient id="celestialAura" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${glowColor}" stop-opacity="0.7" />
      <stop offset="45%" stop-color="${accentColor}" stop-opacity="0.24" />
      <stop offset="100%" stop-color="${skyMid}" stop-opacity="0" />
    </radialGradient>
    <linearGradient id="waterGrad" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${skyHorizon}" stop-opacity="0.55" />
      <stop offset="35%" stop-color="${layerMid}" stop-opacity="0.92" />
      <stop offset="100%" stop-color="${layerFront}" stop-opacity="1" />
    </linearGradient>
    <linearGradient id="auroraGrad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${accentColor}" stop-opacity="0.15" />
      <stop offset="50%" stop-color="${glowColor}" stop-opacity="0.8" />
      <stop offset="100%" stop-color="${accentColor}" stop-opacity="0.2" />
    </linearGradient>
    <linearGradient id="mistHorizon" x1="0%" y1="0%" x2="0%" y2="100%">
      <stop offset="0%" stop-color="${glowColor}" stop-opacity="0" />
      <stop offset="55%" stop-color="${glowColor}" stop-opacity="0.22" />
      <stop offset="100%" stop-color="${glowColor}" stop-opacity="0" />
    </linearGradient>
    <filter id="softBlurXs" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="2.5" />
    </filter>
    <filter id="softBlurSm" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="8" />
    </filter>
    <filter id="softBlurLg" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="24" />
    </filter>
  </defs>
  <rect width="1280" height="720" fill="url(#skyGrad)" />
  ${starsMarkup}
  ${auroraMarkup}
  ${lightRaysMarkup}
  ${celestialMarkup}
  <rect x="0" y="360" width="1280" height="170" fill="url(#mistHorizon)" />
  ${landscapeMarkup}
  ${waterMarkup}
</svg>`;
}

export async function generateMeditationScriptServer(topic: string, duration: number): Promise<string> {
  const prompt = `Write a guided meditation script for "${topic}". The meditation should be approximately ${duration} minutes long.
Structure it with clear pauses and gentle guidance. Do not include introductory filler, start directly with the meditation instructions.`;

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: TEXT_MODEL,
      input: prompt,
      generation_config: { thinking_level: 'low' },
      store: false,
    })
  );

  return interaction.output_text?.trim() || 'Close your eyes and breathe...';
}

export async function getYouTubeMeditationGuideServer(videoDescription: string): Promise<string> {
  const prompt = `I am about to watch a meditation video about: "${videoDescription}".
Provide a brief set of preparatory instructions to help me get the most out of this specific session.
Keep it concise and encouraging.`;

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: TEXT_MODEL,
      input: prompt,
      generation_config: { thinking_level: 'low' },
      store: false,
    })
  );

  return interaction.output_text?.trim() || 'Find a comfortable seat and relax.';
}

export async function generateMeditationImageServer(topic: string, size: ImageSize): Promise<string | null> {
  const prompt = `Design a serene, harmonious 16:9 meditation backdrop scene and 6-digit hex color palette inspired by: "${topic}".
Choose colors that evoke calm, atmosphere, and depth (avoid harsh neon colors). Position the celestial body nicely in the upper sky (celestialX between 22 and 78, celestialY between 18 and 42).`;

  const interaction = await withRetry(() =>
    ai.interactions.create({
      model: TEXT_MODEL,
      input: prompt,
      generation_config: { thinking_level: 'minimal' },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            scene: { type: 'string', enum: ['ocean', 'mountain', 'forest', 'cosmos', 'meadow', 'aurora'] },
            skyTop: { type: 'string' },
            skyMid: { type: 'string' },
            skyHorizon: { type: 'string' },
            glowColor: { type: 'string' },
            layerBack: { type: 'string' },
            layerMid: { type: 'string' },
            layerFront: { type: 'string' },
            accentColor: { type: 'string' },
            celestial: { type: 'string', enum: ['moon', 'sun', 'orb', 'none'] },
            celestialX: { type: 'number' },
            celestialY: { type: 'number' },
            showStars: { type: 'boolean' },
            showWater: { type: 'boolean' },
            showLightRays: { type: 'boolean' },
          },
          required: [
            'scene',
            'skyTop',
            'skyMid',
            'skyHorizon',
            'glowColor',
            'layerBack',
            'layerMid',
            'layerFront',
            'accentColor',
            'celestial',
            'celestialX',
            'celestialY',
            'showStars',
            'showWater',
            'showLightRays',
          ],
        },
      },
    })
  );

  const rawJson = interaction.output_text?.trim();
  if (!rawJson) {
    return null;
  }

  let parsed: Partial<VisualSceneSpec>;
  try {
    parsed = JSON.parse(rawJson) as Partial<VisualSceneSpec>;
  } catch {
    return null;
  }

  const svg = renderSereneBackdropSvg(parsed, size);
  const base64Svg = Buffer.from(svg, 'utf-8').toString('base64');
  return `data:image/svg+xml;base64,${base64Svg}`;
}

const ALLOWED_VOICES = new Set(['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr']);
const MAX_TTS_CACHE_ENTRIES = 30;
const ttsCache = new Map<string, Buffer>();

export async function generateSpeechServer(
  text: string,
  options?: { voiceName?: string; voiceStyle?: string }
): Promise<Buffer | null> {
  const voiceName = options?.voiceName && ALLOWED_VOICES.has(options.voiceName)
    ? options.voiceName
    : 'Fenrir';
  const style = options?.voiceStyle?.trim() || 'Deep, calm, soothing meditation guide with gentle unhurried pacing';

  const cacheKey = `${voiceName}|${style}|${text}`;
  const cached = ttsCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const response = await withRetry(() =>
    ttsAi.models.generateContent({
      model: TTS_MODEL,
      contents: [
        {
          role: 'user',
          parts: [
            {
              text,
              speechMetadata: {
                style,
              },
            },
          ],
        },
      ],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName },
          },
        },
      },
    })
  );

  const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
  if (!base64Audio) {
    return null;
  }

  const wavBuffer = Buffer.from(base64Audio, 'base64');
  if (ttsCache.size >= MAX_TTS_CACHE_ENTRIES) {
    const oldestKey = ttsCache.keys().next().value;
    if (oldestKey) ttsCache.delete(oldestKey);
  }
  ttsCache.set(cacheKey, wavBuffer);
  return wavBuffer;
}

export async function streamChatResponseServer(message: string, history: ChatHistoryItem[]) {
  const input =
    history.length === 0
      ? message
      : [
          ...history.map((item) =>
            item.role === 'user'
              ? {
                  type: 'user_input' as const,
                  content: [{ type: 'text' as const, text: item.text }],
                }
              : {
                  type: 'model_output' as const,
                  content: [{ type: 'text' as const, text: item.text }],
                }
          ),
          {
            type: 'user_input' as const,
            content: [{ type: 'text' as const, text: message }],
          },
        ];

  return ai.interactions.create({
    model: TEXT_MODEL,
    input,
    system_instruction: 'You are a wise, calming, and empathetic meditation teacher.',
    generation_config: { thinking_level: 'low' },
    stream: true,
    store: false,
  });
}
