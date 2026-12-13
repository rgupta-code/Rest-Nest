import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export interface ChatHistoryItem {
  role: 'user' | 'model';
  text: string;
}

export type ImageSize = '1K' | '2K' | '4K';

const TEXT_MODEL = 'gemini-4-hydrogen';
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

function sanitizeSvg(rawText: string): string | null {
  const stripped = rawText
    .replace(/^```(?:svg|xml)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  const match = stripped.match(/<svg[\s\S]*<\/svg>/i);
  if (!match) {
    return null;
  }

  let svg = match[0];

  // Remove dangerous elements completely
  svg = svg
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?\/?>/gi, '')
    .replace(/<use\b[^>]*>/gi, '')
    .replace(/<image\b[^>]*>/gi, '');

  // Remove inline event handlers and unsafe URI schemes
  svg = svg
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:xlink:)?href\s*=\s*(?:"[^"]*"|'[^']*')/gi, (attr) => {
      // Allow only internal fragment references like href="#grad1"
      return /=\s*["']#[a-zA-Z0-9_-]+["']/.test(attr) ? attr : '';
    })
    .replace(/javascript\s*:/gi, '')
    .replace(/vbscript\s*:/gi, '');

  // Ensure XML namespace is present for standalone SVG rendering inside <img>
  if (!/\bxmlns\s*=/.test(svg)) {
    svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
  }

  return svg;
}

export async function generateMeditationScriptServer(topic: string, duration: number): Promise<string> {
  const prompt = `Write a guided meditation script for "${topic}". The meditation should be approximately ${duration} minutes long.
Structure it with clear pauses and gentle guidance. Do not include introductory filler, start directly with the meditation instructions.`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: TEXT_MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  return response.text?.trim() || 'Close your eyes and breathe...';
}

export async function getYouTubeMeditationGuideServer(videoDescription: string): Promise<string> {
  const prompt = `I am about to watch a meditation video about: "${videoDescription}".
Provide a brief set of preparatory instructions to help me get the most out of this specific session.
Keep it concise and encouraging.`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: TEXT_MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  return response.text?.trim() || 'Find a comfortable seat and relax.';
}

export async function generateMeditationImageServer(topic: string, size: ImageSize): Promise<string | null> {
  const dimensions: Record<ImageSize, { width: number; height: number; detail: string }> = {
    '1K': { width: 1280, height: 720, detail: 'clean layered atmospheric composition' },
    '2K': { width: 1920, height: 1080, detail: 'rich layered atmospheric composition with fine lighting accents' },
    '4K': { width: 2560, height: 1440, detail: 'intricate, deeply layered atmospheric artwork with delicate light rays and reflections' },
  };
  const { width, height, detail } = dimensions[size];

  const prompt = `Create a serene, calming, artistic 16:9 SVG illustration suitable as a meditation backdrop for: "${topic}".
Requirements:
- Return ONLY raw valid SVG markup starting with <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}"> and ending with </svg>.
- Do not include markdown fences, text labels, scripts, external links, or foreignObject tags.
- Use a ${detail} with rich multi-stop <linearGradient> and <radialGradient> definitions, soft Gaussian blur glow <filter>s, tranquil nature or abstract organic silhouettes (such as distant hills, gentle ripples, mist, celestial glow, botanical silhouettes, or soft light beams), and a harmonious peaceful palette inspired by "${topic}".`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: TEXT_MODEL,
      contents: prompt,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  const svg = response.text ? sanitizeSvg(response.text) : null;
  if (!svg) {
    return null;
  }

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
  const formattedHistory = history.map((item) => ({
    role: item.role,
    parts: [{ text: item.text }],
  }));

  const chat = ai.chats.create({
    model: TEXT_MODEL,
    history: formattedHistory,
    config: {
      systemInstruction: 'You are a wise, calming, and empathetic meditation teacher.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    },
  });

  return chat.sendMessageStream({ message });
}
