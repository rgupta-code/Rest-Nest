export interface Message {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: number;
}

export interface MeditationSession {
  topic: string;
  duration: number; // in minutes
  script: string;
  imageUrl?: string;
  audioBuffer?: AudioBuffer;
}

export type ImageSize = '1K' | '2K' | '4K';

export interface EFTStep {
  id: string;
  name: string;
  shortName: string;
  instruction: string;
  affirmation: string;
  spokenGuidance: string;
  tapsPerRound: number;
  recommendedRounds: number;
  videoUrl: string;
  audioUrl: string;
  targetZone: {
    x: number; // percentage 0-100 for optional camera mirror
    y: number;
    width: number;
    height: number;
  };
}

export const EFT_STEPS: EFTStep[] = [
  {
    id: 'karate-chop',
    name: 'Karate Chop Point',
    shortName: 'Karate Chop',
    instruction: 'Tap the fleshy outer edge of your hand.',
    affirmation: 'Even though I feel tension right now, I deeply and kindly accept myself.',
    spokenGuidance:
      'Gently tap the fleshy outer edge of your hand. Even though I feel tension right now, I deeply and kindly accept myself.',
    tapsPerRound: 6,
    recommendedRounds: 3,
    videoUrl: '/videos/eft/karate-chop.mp4',
    audioUrl: '/audio/eft/karate-chop.mp3',
    targetZone: { x: 50, y: 80, width: 40, height: 20 },
  },
  {
    id: 'eyebrow',
    name: 'Inner Eyebrow',
    shortName: 'Eyebrow',
    instruction: 'Tap softly where your eyebrow begins.',
    affirmation: 'I release this weight and welcome calm.',
    spokenGuidance:
      'Softly tap the inner edge of your eyebrow. I release this weight and welcome calm.',
    tapsPerRound: 6,
    recommendedRounds: 3,
    videoUrl: '/videos/eft/eyebrow.mp4',
    audioUrl: '/audio/eft/eyebrow.mp3',
    targetZone: { x: 50, y: 25, width: 30, height: 15 },
  },
  {
    id: 'side-eye',
    name: 'Side of Eye',
    shortName: 'Side of Eye',
    instruction: 'Tap lightly beside the outer corner of your eye.',
    affirmation: 'I soften my shoulders and gently let go.',
    spokenGuidance:
      'Lightly tap beside the outer corner of your eye. I soften my shoulders and gently let go.',
    tapsPerRound: 6,
    recommendedRounds: 3,
    videoUrl: '/videos/eft/side-eye.mp4',
    audioUrl: '/audio/eft/side-eye.mp3',
    targetZone: { x: 75, y: 35, width: 22, height: 18 },
  },
  {
    id: 'under-eye',
    name: 'Under Eye',
    shortName: 'Under Eye',
    instruction: 'Tap gently on the bone beneath your eye.',
    affirmation: 'It is safe to settle and unwind.',
    spokenGuidance:
      'Tap gently on the bone beneath your eye. It is safe to settle and unwind.',
    tapsPerRound: 6,
    recommendedRounds: 3,
    videoUrl: '/videos/eft/under-eye.mp4',
    audioUrl: '/audio/eft/under-eye.mp3',
    targetZone: { x: 55, y: 45, width: 36, height: 15 },
  },
  {
    id: 'under-nose',
    name: 'Under Nose',
    shortName: 'Under Nose',
    instruction: 'Tap lightly just beneath your nose.',
    affirmation: 'Each quiet exhale carries worry away.',
    spokenGuidance:
      'Rest two fingers lightly beneath your nose. Each quiet exhale carries worry away.',
    tapsPerRound: 6,
    recommendedRounds: 3,
    videoUrl: '/videos/eft/under-nose.mp4',
    audioUrl: '/audio/eft/under-nose.mp3',
    targetZone: { x: 50, y: 58, width: 20, height: 12 },
  },
  {
    id: 'chin',
    name: 'Chin Point',
    shortName: 'Chin',
    instruction: 'Tap softly in the crease below your lower lip.',
    affirmation: 'Calm and clarity fill my body.',
    spokenGuidance:
      'Tap softly in the crease of your chin. Calm and clarity fill my body.',
    tapsPerRound: 6,
    recommendedRounds: 3,
    videoUrl: '/videos/eft/chin.mp4',
    audioUrl: '/audio/eft/chin.mp3',
    targetZone: { x: 50, y: 72, width: 22, height: 12 },
  },
  {
    id: 'collarbone',
    name: 'Collarbone',
    shortName: 'Collarbone',
    instruction: 'Tap gently just below your inner collarbone.',
    affirmation: 'I am steady, grounded, and at ease.',
    spokenGuidance:
      'Tap gently just below your collarbone. I am steady, grounded, and at ease.',
    tapsPerRound: 6,
    recommendedRounds: 3,
    videoUrl: '/videos/eft/collarbone.mp4',
    audioUrl: '/audio/eft/collarbone.mp3',
    targetZone: { x: 50, y: 88, width: 55, height: 12 },
  },
  {
    id: 'top-head',
    name: 'Top of Head',
    shortName: 'Top of Head',
    instruction: 'Tap lightly across the crown of your head.',
    affirmation: 'Peace flows gently from head to toe.',
    spokenGuidance:
      'Tap lightly across the crown of your head. Peace flows gently from head to toe.',
    tapsPerRound: 6,
    recommendedRounds: 3,
    videoUrl: '/videos/eft/top-head.mp4',
    audioUrl: '/audio/eft/top-head.mp3',
    targetZone: { x: 50, y: 12, width: 32, height: 18 },
  },
];
