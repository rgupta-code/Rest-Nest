export interface ChatStreamChunk {
  text: string;
}

export interface ChatSession {
  sendMessageStream: (params: { message: string }) => Promise<AsyncGenerator<ChatStreamChunk>>;
}

interface ChatHistoryItem {
  role: 'user' | 'model';
  text: string;
}

async function parseErrorMessage(response: Response, fallback: string): Promise<string> {
  try {
    const data = await response.json();
    if (typeof data?.error === 'string' && data.error.trim()) {
      return data.error;
    }
  } catch {
    // Ignore non-JSON error responses
  }
  return fallback;
}

// --- Text Generation ---

export const generateMeditationScript = async (topic: string, duration: number): Promise<string> => {
  const response = await fetch('/api/gemini/meditation-script', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ topic, duration }),
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to generate meditation script.'));
  }

  const data = await response.json();
  return data.script || 'Close your eyes and breathe...';
};

export const getYouTubeMeditationGuide = async (videoDescription: string): Promise<string> => {
  const response = await fetch('/api/gemini/youtube-guide', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ videoDescription }),
  });

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response, 'Failed to generate meditation guide.'));
  }

  const data = await response.json();
  return data.guide || 'Find a comfortable seat and relax.';
};

// --- Image Generation ---

export const generateMeditationImage = async (
  topic: string,
  size: '1K' | '2K' | '4K'
): Promise<string | null> => {
  try {
    const response = await fetch('/api/gemini/meditation-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, size }),
    });

    if (!response.ok) {
      const errorMsg = await parseErrorMessage(response, `Request failed (HTTP ${response.status}).`);
      console.warn('Meditation visual generation failed:', errorMsg);
      return null;
    }

    const data = await response.json();
    return typeof data?.imageUrl === 'string' ? data.imageUrl : null;
  } catch (e) {
    console.error('Image generation failed', e);
    return null;
  }
};

// --- Audio Generation ---

export interface SpeechGenerationResult {
  audioBuffer: ArrayBuffer | null;
  error?: string;
}

export const generateSpeechWithResult = async (
  text: string,
  options?: { voiceName?: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr'; voiceStyle?: string }
): Promise<SpeechGenerationResult> => {
  try {
    const response = await fetch('/api/gemini/speech', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text,
        voiceName: options?.voiceName,
        voiceStyle: options?.voiceStyle,
      }),
    });

    if (!response.ok) {
      const errorMsg = await parseErrorMessage(response, 'Speech generation failed.');
      return { audioBuffer: null, error: errorMsg };
    }

    return { audioBuffer: await response.arrayBuffer() };
  } catch {
    return { audioBuffer: null, error: 'Unable to reach the voice service right now.' };
  }
};

export const generateSpeech = async (
  text: string,
  options?: { voiceName?: 'Puck' | 'Charon' | 'Kore' | 'Fenrir' | 'Zephyr'; voiceStyle?: string }
): Promise<ArrayBuffer | null> => {
  const result = await generateSpeechWithResult(text, options);
  return result.audioBuffer;
};

// --- Chat (SSE Streaming) ---

export const createChatSession = (): ChatSession => {
  const history: ChatHistoryItem[] = [];

  return {
    sendMessageStream: async ({ message }: { message: string }) => {
      const response = await fetch('/api/gemini/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, history }),
      });

      if (!response.ok) {
        throw new Error(await parseErrorMessage(response, 'Failed to connect to Zen Guide.'));
      }

      if (!response.body) {
        throw new Error('Streaming response body is unavailable.');
      }

      const reader = response.body.getReader();

      async function* streamGenerator(): AsyncGenerator<ChatStreamChunk> {
        const decoder = new TextDecoder();
        let buffer = '';
        let fullModelText = '';

        try {
          while (true) {
            const { value, done } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split('\n');
            buffer = lines.pop() ?? '';

            for (const line of lines) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data:')) continue;

              const payloadStr = trimmed.slice(5).trim();
              if (!payloadStr) continue;

              const payload = JSON.parse(payloadStr) as {
                text?: string;
                done?: boolean;
                error?: string;
              };

              if (payload.error) {
                throw new Error(payload.error);
              }
              if (payload.done) {
                break;
              }
              if (typeof payload.text === 'string' && payload.text.length > 0) {
                fullModelText += payload.text;
                yield { text: payload.text };
              }
            }
          }

          if (fullModelText) {
            history.push({ role: 'user', text: message });
            history.push({ role: 'model', text: fullModelText });
          }
        } finally {
          reader.releaseLock();
        }
      }

      return streamGenerator();
    },
  };
};
