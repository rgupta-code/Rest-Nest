import { EFTStep } from './types';

/**
 * EFT instructor avatar registry & customization primitives.
 *
 * Every avatar is data-driven: a set of videos (one per tapping point) plus
 * presentation, audio-sync, and studio-lighting metadata. To add a new
 * hyper-realistic talking instructor:
 *
 *   1. Create scripts/avatars/<id>/avatar.json (copy maya/avatar.json and edit
 *      persona and render size. Trace poses.json at the render size).
 *   2. Place frames/base.png + frames/<step-id>/contact.jpg in scripts/avatars/<id>/.
 *   3. Run:
 *        python scripts/avatars/build_talking_avatar.py <id> --ditto-dir <ditto> --cache <work-dir>
 *      -> outputs public/avatars/<id>/videos/*.mp4 (14.4s talking + tapping),
 *         posters/*.jpg. Supply thumbnail.jpg separately.
 *   4. Register it in EFT_AVATARS below via definePhotorealAvatar({...}).
 */

export type AvatarStyle = 'photoreal' | 'illustrated';

export interface StudioMood {
  id: string;
  label: string;
  swatch: string;
  backdrop: string;
  tintOverlay: string;
}

export const STUDIO_MOODS: StudioMood[] = [
  {
    id: 'navy',
    label: 'Deep Navy',
    swatch: '#10253f',
    backdrop: 'linear-gradient(180deg, #0d1d2a 0%, #0f2130 35%, #0a1c2a 68%, #07121b 100%)',
    tintOverlay: 'transparent',
  },
  {
    id: 'warm',
    label: 'Warm Dusk',
    swatch: '#4a3028',
    backdrop: 'linear-gradient(180deg, #1b171b 0%, #241b1e 38%, #16151c 72%, #0c0e15 100%)',
    tintOverlay: 'radial-gradient(circle at 50% 35%, rgba(251, 191, 136, 0.14), rgba(15, 23, 42, 0.25) 75%)',
  },
  {
    id: 'forest',
    label: 'Forest Calm',
    swatch: '#163532',
    backdrop: 'linear-gradient(180deg, #0b1f20 0%, #0f2928 38%, #091d1e 72%, #061214 100%)',
    tintOverlay: 'radial-gradient(circle at 50% 35%, rgba(110, 231, 183, 0.10), rgba(6, 20, 22, 0.22) 75%)',
  },
  {
    id: 'slate',
    label: 'Midnight',
    swatch: '#1e2433',
    backdrop: 'linear-gradient(180deg, #10141f 0%, #151b29 38%, #0e131e 72%, #080b12 100%)',
    tintOverlay: 'radial-gradient(circle at 50% 35%, rgba(165, 180, 252, 0.09), rgba(8, 11, 18, 0.24) 75%)',
  },
];

export interface AvatarCustomization {
  avatarId: string;
  moodId: string;
  showGuideRing: boolean;
}

export interface AvatarStepMedia {
  videoUrl: string;
  posterUrl?: string;
  /** Tapping point location in the video frame, in % (0-100). Used for the beat ring. */
  focus?: { x: number; y: number };
  /** Approximate spoken duration in seconds (for speaking badge when synced audio is embedded). */
  speechDurationSec?: number;
}

export interface EFTAvatar {
  id: string;
  name: string;
  tagline: string;
  style: AvatarStyle;
  /** True when videos contain embedded lip-synced spoken audio. */
  hasSyncedAudio: boolean;
  thumbnailUrl?: string;
  backdrop: string;
  aspectRatio: number;
  loop: { durationSec: number; tapsPerLoop: number };
  media: Partial<Record<string, AvatarStepMedia>>;
}

const STEP_IDS = [
  'karate-chop',
  'eyebrow',
  'side-eye',
  'under-eye',
  'under-nose',
  'chin',
  'collarbone',
  'top-head',
] as const;

type StepId = (typeof STEP_IDS)[number];

interface PhotorealAvatarInput {
  id: string;
  name: string;
  tagline: string;
  backdrop: string;
  aspectRatio: number;
  hasSyncedAudio?: boolean;
  loop?: { durationSec: number; tapsPerLoop: number };
  focus?: Partial<Record<StepId, { x: number; y: number }>>;
  revision?: string;
  speechDurations?: Partial<Record<StepId, number>>;
}

export function definePhotorealAvatar(input: PhotorealAvatarInput): EFTAvatar {
  const base = `/avatars/${input.id}`;
  const revision = input.revision ? `?v=${encodeURIComponent(input.revision)}` : '';
  const media: EFTAvatar['media'] = {};
  for (const stepId of STEP_IDS) {
    media[stepId] = {
      videoUrl: `${base}/videos/${stepId}.mp4${revision}`,
      posterUrl: `${base}/posters/${stepId}.jpg${revision}`,
      focus: input.focus?.[stepId],
      speechDurationSec: input.speechDurations?.[stepId] ?? 10.0,
    };
  }
  return {
    id: input.id,
    name: input.name,
    tagline: input.tagline,
    style: 'photoreal',
    hasSyncedAudio: input.hasSyncedAudio ?? true,
    thumbnailUrl: `${base}/thumbnail.jpg`,
    backdrop: input.backdrop,
    aspectRatio: input.aspectRatio,
    loop: input.loop ?? { durationSec: 14.4, tapsPerLoop: 18 },
    media,
  };
}

export const EFT_AVATARS: EFTAvatar[] = [
  definePhotorealAvatar({
    id: 'maya',
    name: 'Maya',
    revision: '3',
    tagline: 'Hyper-realistic talking instructor',
    backdrop: STUDIO_MOODS[0].backdrop,
    aspectRatio: 3 / 4,
    hasSyncedAudio: true,
    loop: { durationSec: 14.4, tapsPerLoop: 18 },
    focus: {
      'karate-chop': { x: 66, y: 75 },
      eyebrow: { x: 39, y: 28 },
      'side-eye': { x: 37, y: 31 },
      'under-eye': { x: 40, y: 35 },
      'under-nose': { x: 49, y: 39 },
      chin: { x: 51, y: 45 },
      collarbone: { x: 45, y: 63 },
      'top-head': { x: 51, y: 14 },
    },
    speechDurations: {
      'karate-chop': 11.6,
      eyebrow: 6.4,
      'side-eye': 7.0,
      'under-eye': 8.2,
      'under-nose': 9.5,
      chin: 7.7,
      collarbone: 9.4,
      'top-head': 8.8,
    },
  }),
  {
    id: 'classic',
    name: 'Classic',
    tagline: 'Illustrated guide',
    style: 'illustrated',
    hasSyncedAudio: false,
    backdrop: '#0b203d',
    aspectRatio: 660 / 736,
    loop: { durationSec: 2.4, tapsPerLoop: 3 },
    media: {},
  },
];

/** Playback level shared by every instructor so the voice never jumps in volume. */
export const INSTRUCTOR_VOICE_VOLUME = 0.92;

export const DEFAULT_AVATAR_ID = 'maya';
export const AVATAR_STORAGE_KEY = 'restnest.eft.avatar';
export const AVATAR_PREFS_STORAGE_KEY = 'restnest.eft.avatarPrefs';

export function getAvatar(id: string | null | undefined): EFTAvatar {
  return (
    EFT_AVATARS.find((a) => a.id === id) ??
    EFT_AVATARS.find((a) => a.id === DEFAULT_AVATAR_ID) ??
    EFT_AVATARS[0]
  );
}

export function getStudioMood(id: string | null | undefined): StudioMood {
  return STUDIO_MOODS.find((m) => m.id === id) ?? STUDIO_MOODS[0];
}

export function resolveStepMedia(avatar: EFTAvatar, step: EFTStep): AvatarStepMedia {
  return avatar.media[step.id] ?? { videoUrl: step.videoUrl };
}
