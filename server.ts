import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  extractApiError,
  generateMeditationImageServer,
  generateMeditationScriptServer,
  generateSpeechServer,
  getYouTubeMeditationGuideServer,
  streamChatResponseServer,
} from './server/gemini.ts';
import type { ChatHistoryItem, ImageSize } from './server/gemini.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_IMAGE_SIZES = new Set<ImageSize>(['1K', '2K', '4K']);

function validateNonEmptyString(value: unknown, maxLength: number): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLength) return null;
  return trimmed;
}

function validateChatHistory(rawHistory: unknown): ChatHistoryItem[] | null {
  if (rawHistory === undefined) return [];
  if (!Array.isArray(rawHistory) || rawHistory.length > 50) return null;

  const validated: ChatHistoryItem[] = [];
  for (const item of rawHistory) {
    if (!item || typeof item !== 'object') return null;
    const { role, text } = item as { role?: unknown; text?: unknown };
    if (role !== 'user' && role !== 'model') return null;
    if (typeof text !== 'string' || text.length > 8000) return null;
    if (text.trim().length === 0) continue;
    validated.push({ role, text });
  }
  return validated;
}

function getCliArg(flag: string): string | undefined {
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && args[i + 1]) {
      return args[i + 1];
    }
    if (args[i].startsWith(`${flag}=`)) {
      return args[i].slice(flag.length + 1);
    }
  }
  return undefined;
}

function resolvePort(): number {
  const cliPort = Number(getCliArg('--port'));
  if (Number.isInteger(cliPort) && cliPort > 0 && cliPort < 65536) {
    return cliPort;
  }

  const isProd = process.env.NODE_ENV === 'production';
  const envPort = Number(process.env.PORT);
  const nginxPort = Number(process.env.NGINX_PORT);

  if (isProd && Number.isInteger(envPort) && envPort > 0 && envPort < 65536) {
    return envPort;
  }

  // In development inside a reverse-proxied container, avoid colliding with NGINX_PORT (e.g. 8080)
  if (!isProd && Number.isInteger(envPort) && envPort > 0 && envPort < 65536 && envPort !== nginxPort) {
    return envPort;
  }

  const defaultAppPort = Number(process.env.DEFAULT_APP_PORT);
  if (Number.isInteger(defaultAppPort) && defaultAppPort > 0 && defaultAppPort < 65536) {
    return defaultAppPort;
  }

  return 3000;
}

async function startServer() {
  const app = express();
  const port = resolvePort();
  const host = getCliArg('--host') || '0.0.0.0';

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.post('/api/gemini/meditation-script', async (req: Request, res: Response) => {
    const topic = validateNonEmptyString(req.body?.topic, 500);
    const duration = Number(req.body?.duration);

    if (!topic) {
      res.status(400).json({ error: 'Please provide a valid meditation topic.' });
      return;
    }
    if (!Number.isFinite(duration) || duration < 1 || duration > 60) {
      res.status(400).json({ error: 'Duration must be between 1 and 60 minutes.' });
      return;
    }

    try {
      const script = await generateMeditationScriptServer(topic, duration);
      res.json({ script });
    } catch (error) {
      console.error('Meditation script generation error:', error);
      const { status, message } = extractApiError(error);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/gemini/youtube-guide', async (req: Request, res: Response) => {
    const videoDescription = validateNonEmptyString(req.body?.videoDescription, 1000);
    if (!videoDescription) {
      res.status(400).json({ error: 'Please provide a valid video description.' });
      return;
    }

    try {
      const guide = await getYouTubeMeditationGuideServer(videoDescription);
      res.json({ guide });
    } catch (error) {
      console.error('YouTube guide generation error:', error);
      const { status, message } = extractApiError(error);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/gemini/meditation-image', async (req: Request, res: Response) => {
    const topic = validateNonEmptyString(req.body?.topic, 500);
    const size = req.body?.size as ImageSize;

    if (!topic) {
      res.status(400).json({ error: 'Please provide a valid meditation topic.' });
      return;
    }
    if (!ALLOWED_IMAGE_SIZES.has(size)) {
      res.status(400).json({ error: 'Image size must be 1K, 2K, or 4K.' });
      return;
    }

    try {
      const imageUrl = await generateMeditationImageServer(topic, size);
      res.json({ imageUrl });
    } catch (error) {
      console.error('Meditation visual generation error:', error);
      const { status, message } = extractApiError(error);
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/gemini/speech', async (req: Request, res: Response) => {
    const text = validateNonEmptyString(req.body?.text, 15000);
    if (!text) {
      res.status(400).json({ error: 'Please provide valid text to synthesize.' });
      return;
    }

    const voiceName = typeof req.body?.voiceName === 'string' ? req.body.voiceName.trim() : undefined;
    const voiceStyle = typeof req.body?.voiceStyle === 'string' && req.body.voiceStyle.trim().length <= 240
      ? req.body.voiceStyle.trim()
      : undefined;

    try {
      const wavBuffer = await generateSpeechServer(text, { voiceName, voiceStyle });
      if (!wavBuffer) {
        res.status(502).json({ error: 'Audio synthesis did not return audio data.' });
        return;
      }
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'no-store');
      res.send(wavBuffer);
    } catch (error) {
      const { status, message } = extractApiError(error);
      if (status === 429) {
        console.warn('Speech generation quota reached (429).');
      } else {
        console.error('Speech generation error:', error);
      }
      res.status(status).json({ error: message });
    }
  });

  app.post('/api/gemini/chat/stream', async (req: Request, res: Response) => {
    const message = validateNonEmptyString(req.body?.message, 4000);
    const history = validateChatHistory(req.body?.history);

    if (!message) {
      res.status(400).json({ error: 'Please enter a message.' });
      return;
    }
    if (history === null) {
      res.status(400).json({ error: 'Invalid chat history format.' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    let clientDisconnected = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientDisconnected = true;
      }
    });

    try {
      const stream = await streamChatResponseServer(message, history);
      for await (const event of stream) {
        if (clientDisconnected) break;
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          res.write(`data: ${JSON.stringify({ text: event.delta.text })}\n\n`);
        }
      }
      if (!clientDisconnected) {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
        res.end();
      }
    } catch (error) {
      console.error('Chat stream error:', error);
      const { message: errorMessage } = extractApiError(error);
      if (!clientDisconnected) {
        res.write(`data: ${JSON.stringify({ error: errorMessage })}\n\n`);
        res.end();
      }
    }
  });

  // Catch unmatched /api routes as JSON 404
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  let viteServer: { close: () => Promise<void> } | null = null;

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    viteServer = vite;
    app.use(vite.middlewares);
  }

  const httpServer = app.listen(port, host, () => {
    console.log(`Server listening on http://${host}:${port}`);
  });

  const shutdown = () => {
    httpServer.close(() => {
      if (viteServer) {
        viteServer.close().finally(() => process.exit(0));
      } else {
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

startServer().catch((error) => {
  console.error('Failed to start server:', error);
  process.exit(1);
});
