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
  instruction: string;
  targetZone: {
    x: number; // percentage 0-100
    y: number; // percentage 0-100
    width: number; // percentage
    height: number; // percentage
  };
}

export const EFT_STEPS: EFTStep[] = [
  {
    id: 'karate-chop',
    name: 'Karate Chop Point',
    instruction: 'Tap the fleshy side of your hand.',
    targetZone: { x: 50, y: 80, width: 40, height: 20 }
  },
  {
    id: 'eyebrow',
    name: 'Eyebrow',
    instruction: 'Tap the beginning of the eyebrow, just above the nose.',
    targetZone: { x: 50, y: 25, width: 30, height: 15 }
  },
  {
    id: 'side-eye',
    name: 'Side of Eye',
    instruction: 'Tap the bone bordering the outside corner of the eye.',
    targetZone: { x: 80, y: 35, width: 20, height: 20 }
  },
  {
    id: 'under-eye',
    name: 'Under Eye',
    instruction: 'Tap the bone under an eye about 1 inch below your pupil.',
    targetZone: { x: 50, y: 45, width: 40, height: 15 }
  },
  {
    id: 'under-nose',
    name: 'Under Nose',
    instruction: 'Tap the area between the bottom of your nose and the top of your upper lip.',
    targetZone: { x: 50, y: 60, width: 20, height: 10 }
  },
  {
    id: 'chin',
    name: 'Chin',
    instruction: 'Tap the midway point between your bottom lip and the bottom of your chin.',
    targetZone: { x: 50, y: 75, width: 20, height: 10 }
  },
  {
    id: 'collarbone',
    name: 'Collarbone',
    instruction: 'Tap the junction where the sternum, collarbone and the first rib meet.',
    targetZone: { x: 50, y: 90, width: 60, height: 10 }
  },
  {
    id: 'top-head',
    name: 'Top of Head',
    instruction: 'Tap the crown of your head.',
    targetZone: { x: 50, y: 10, width: 30, height: 20 }
  }
];
