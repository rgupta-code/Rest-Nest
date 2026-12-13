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
  recommendedTaps: number;
  targetZone: {
    x: number; // percentage 0-100 for optional camera mirror
    y: number;
    width: number;
    height: number;
  };
  instructorPoint: {
    x: number; // SVG coordinate in 440x520 stage
    y: number;
    side: 'right' | 'center' | 'hand';
  };
}

export const EFT_STEPS: EFTStep[] = [
  {
    id: 'karate-chop',
    name: 'Karate Chop Point',
    shortName: 'Karate Chop',
    instruction: 'Gently tap the fleshy outer edge of your opposite hand with two or three fingertips.',
    affirmation: 'Even though I feel tension right now, I deeply and completely accept myself.',
    spokenGuidance:
      'Begin at the karate chop point on the fleshy outer edge of your hand. Tap steadily and breathe with me: Even though I feel tension right now, I deeply and completely accept myself.',
    recommendedTaps: 9,
    targetZone: { x: 50, y: 80, width: 40, height: 20 },
    instructorPoint: { x: 196, y: 406, side: 'hand' }
  },
  {
    id: 'eyebrow',
    name: 'Inner Eyebrow',
    shortName: 'Eyebrow',
    instruction: 'Tap softly where your eyebrow begins, just above the bridge of your nose.',
    affirmation: 'I release this weight and welcome a quiet mind.',
    spokenGuidance:
      'Now move to the inner edge of your eyebrow, right above the bridge of your nose. Keep a gentle rhythm as you breathe out: I release this weight and welcome a quiet mind.',
    recommendedTaps: 7,
    targetZone: { x: 50, y: 25, width: 30, height: 15 },
    instructorPoint: { x: 243, y: 173, side: 'right' }
  },
  {
    id: 'side-eye',
    name: 'Side of Eye',
    shortName: 'Side of Eye',
    instruction: 'Tap lightly on the temple bone right beside the outer corner of your eye.',
    affirmation: 'I let go of rushing and soften into this moment.',
    spokenGuidance:
      'Shift your fingertips to the bone along the outer corner of your eye. Relax your jaw and soften your shoulders: I let go of rushing and soften into this moment.',
    recommendedTaps: 7,
    targetZone: { x: 75, y: 35, width: 22, height: 18 },
    instructorPoint: { x: 280, y: 192, side: 'right' }
  },
  {
    id: 'under-eye',
    name: 'Under Eye',
    shortName: 'Under Eye',
    instruction: 'Tap gently on the top of your cheekbone, directly beneath the center of your eye.',
    affirmation: 'My nervous system is safe to settle and unwind.',
    spokenGuidance:
      'Move smoothly to the cheekbone just beneath your eye. Tap softly like raindrops: My nervous system is safe to settle and unwind.',
    recommendedTaps: 7,
    targetZone: { x: 55, y: 45, width: 36, height: 15 },
    instructorPoint: { x: 256, y: 215, side: 'right' }
  },
  {
    id: 'under-nose',
    name: 'Under Nose',
    shortName: 'Under Nose',
    instruction: 'Tap lightly in the small space between the bottom of your nose and your upper lip.',
    affirmation: 'Every exhale carries away leftover worry.',
    spokenGuidance:
      'Bring two fingertips just beneath your nose, above your upper lip. Take an easy breath in and out: Every exhale carries away leftover worry.',
    recommendedTaps: 7,
    targetZone: { x: 50, y: 58, width: 20, height: 12 },
    instructorPoint: { x: 220, y: 237, side: 'center' }
  },
  {
    id: 'chin',
    name: 'Chin Point',
    shortName: 'Chin',
    instruction: 'Tap softly in the natural crease midway between your lower lip and the tip of your chin.',
    affirmation: 'I allow calm and clarity to fill my body.',
    spokenGuidance:
      'Slide down to the crease beneath your lower lip, right at the center of your chin. Tap gently and feel your breath deepen: I allow calm and clarity to fill my body.',
    recommendedTaps: 7,
    targetZone: { x: 50, y: 72, width: 22, height: 12 },
    instructorPoint: { x: 220, y: 266, side: 'center' }
  },
  {
    id: 'collarbone',
    name: 'Collarbone',
    shortName: 'Collarbone',
    instruction: 'Tap firmly yet gently just below the inner edge of your collarbone beside your sternum.',
    affirmation: 'I am grounded, steady, and at ease right here.',
    spokenGuidance:
      'Rest your fingers just below the inner point of your collarbone. Feel the steady warmth in your chest as you tap: I am grounded, steady, and at ease right here.',
    recommendedTaps: 7,
    targetZone: { x: 50, y: 88, width: 55, height: 12 },
    instructorPoint: { x: 252, y: 344, side: 'right' }
  },
  {
    id: 'top-head',
    name: 'Top of Head',
    shortName: 'Top of Head',
    instruction: 'Tap gently across the very crown of your head with relaxed fingertips.',
    affirmation: 'Peace flows through my thoughts from head to toe.',
    spokenGuidance:
      'Finish at the crown of your head. Tap lightly across the top, take one full deep breath in, and let it go slowly: Peace flows through my thoughts from head to toe.',
    recommendedTaps: 7,
    targetZone: { x: 50, y: 12, width: 32, height: 18 },
    instructorPoint: { x: 220, y: 100, side: 'center' }
  }
];
