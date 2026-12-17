import { existsSync, mkdirSync, statSync, writeFileSync, unlinkSync } from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { GoogleGenAI } from '@google/genai';

const OUTPUT_DIR = path.resolve('public/audio/eft');
mkdirSync(OUTPUT_DIR, { recursive: true });

const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const STEPS = [
  {
    id: 'karate-chop',
    text: 'Gently tap the fleshy outer edge of your hand. ... Even though I feel tension right now, I deeply and kindly accept myself.',
  },
  {
    id: 'eyebrow',
    text: 'Softly tap the inner edge of your eyebrow. ... I release this weight and welcome calm.',
  },
  {
    id: 'side-eye',
    text: 'Lightly tap beside the outer corner of your eye. ... I soften my shoulders and gently let go.',
  },
  {
    id: 'under-eye',
    text: 'Tap gently on the bone beneath your eye. ... It is safe to settle and unwind.',
  },
  {
    id: 'under-nose',
    text: 'Rest two fingers lightly beneath your nose. ... Each quiet exhale carries worry away.',
  },
  {
    id: 'chin',
    text: 'Tap softly in the crease of your chin. ... Calm and clarity fill my body.',
  },
  {
    id: 'collarbone',
    text: 'Tap gently just below your collarbone. ... I am steady, grounded, and at ease.',
  },
  {
    id: 'top-head',
    text: 'Tap lightly across the crown of your head. ... Peace flows gently from head to toe.',
  },
];

const VOICE_STYLE =
  'Kind, warm, gentle, soothing mindfulness teacher speaking softly with tender reassurance and a calm, unhurried pace';

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function generateClip(step) {
  const mp3Path = path.join(OUTPUT_DIR, `${step.id}.mp3`);
  if (existsSync(mp3Path) && statSync(mp3Path).size > 5000) {
    console.log(`Skipping ${step.id}.mp3 (already exists)`);
    return false;
  }

  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.8-flash-lite-tts',
    input: [
      {
        type: 'text',
        text: step.text,
        annotations: [
          {
            type: 'speech_metadata',
            style: VOICE_STYLE,
          },
        ],
      },
    ],
    response_format: { type: 'audio' },
    generation_config: {
      speech_config: [
        {
          language: 'en-US',
          voice: 'Kore',
        },
      ],
    },
    store: false,
  });

  const base64Audio = interaction.output_audio?.data;
  if (!base64Audio) {
    throw new Error(`No audio data returned for ${step.id}`);
  }

  const wavPath = path.join(OUTPUT_DIR, `${step.id}.wav`);
  writeFileSync(wavPath, Buffer.from(base64Audio, 'base64'));
  execFileSync('ffmpeg', [
    '-y',
    '-i',
    wavPath,
    '-codec:a',
    'libmp3lame',
    '-qscale:a',
    '3',
    mp3Path,
  ], { stdio: 'ignore' });
  unlinkSync(wavPath);
  console.log(`Generated ${step.id}.mp3 (${statSync(mp3Path).size} bytes)`);
  return true;
}

async function main() {
  for (let i = 0; i < STEPS.length; i++) {
    const step = STEPS[i];
    const generated = await generateClip(step);
    if (generated && i < STEPS.length - 1) {
      // Respect free-tier 3 RPM limit safely (wait 22s between TTS API calls)
      await sleep(22000);
    }
  }
  console.log('All 8 EFT voice clips generated successfully.');
}

main().catch((err) => {
  console.error('Failed generating EFT voice clips:', err);
  process.exit(1);
});
