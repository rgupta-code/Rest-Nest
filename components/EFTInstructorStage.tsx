import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { EFT_STEPS, EFTStep } from '../types';
import { EFTAvatar, INSTRUCTOR_VOICE_VOLUME, StudioMood, resolveStepMedia } from '../avatars';

interface EFTInstructorStageProps {
  avatar: EFTAvatar;
  studioMood: StudioMood;
  showGuideRing: boolean;
  restartSignal: number;
  currentStep: EFTStep;
  stepIndex: number;
  isPlaying: boolean;
  isSpeaking: boolean;
  isMuted: boolean;
  speechLevel: number;
  playbackRate: number;
  tapCount: number;
  onTapBeat?: () => void;
  onSyncedSpeechChange?: (speaking: boolean, finished: boolean) => void;
}

const EFTInstructorStage: React.FC<EFTInstructorStageProps> = ({
  avatar,
  studioMood,
  showGuideRing,
  restartSignal,
  currentStep,
  stepIndex,
  isPlaying,
  isSpeaking,
  isMuted,
  speechLevel,
  playbackRate,
  tapCount,
  onTapBeat,
  onSyncedSpeechChange,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const media = resolveStepMedia(avatar, currentStep);
  const isPhotoreal = avatar.style === 'photoreal';
  const hasSyncedAudio = avatar.hasSyncedAudio;
  const videoKey = `${avatar.id}:${currentStep.id}`;
  const onTapBeatRef = useRef(onTapBeat);
  onTapBeatRef.current = onTapBeat;
  const onSyncedSpeechRef = useRef(onSyncedSpeechChange);
  onSyncedSpeechRef.current = onSyncedSpeechChange;

  const [beatPulse, setBeatPulse] = useState(0);

  const syncRef = useRef({
    lastTime: 0,
    loops: 0,
    emittedTaps: 0,
    lastBeatAt: 0,
  });

  // On small screens the playback controls sit below the instructor.
  useEffect(() => {
    if (isPlaying && window.matchMedia('(max-width: 767px)').matches) {
      stageRef.current?.scrollIntoView({ block: 'center' });
    }
  }, [isPlaying, videoKey, restartSignal]);

  // Each clip starts on its poster. Only a point change or explicit
  // restart rewinds the media clock. Pause, pace and mute preserve it.
  useEffect(() => {
    syncRef.current = { lastTime: 0, loops: 0, emittedTaps: 0, lastBeatAt: 0 };
    setBeatPulse(0);
    const video = videoRef.current;
    if (video && video.currentTime !== 0) video.currentTime = 0;
  }, [videoKey, restartSignal]);

  // Play / pause video & synchronize tap beats directly to video.currentTime
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    // Pace changes must not shift the instructor's pitch.
    video.preservesPitch = true;
    video.playbackRate = playbackRate;
    video.volume = INSTRUCTOR_VOICE_VOLUME;
    video.muted = !hasSyncedAudio || isMuted;

    if (!isPlaying) {
      video.pause();
      setBeatPulse(0);
      if (hasSyncedAudio) {
        onSyncedSpeechRef.current?.(false, false);
      }
      return;
    }

    let cancelled = false;
    void video.play().catch((err: DOMException) => {
      if (cancelled || err.name !== 'NotAllowedError') return;
      video.muted = true;
      void video.play().catch(() => {});
    });

    let rafId = 0;
    const VIDEO_TAPS_PER_LOOP = avatar.loop.tapsPerLoop;
    const FALLBACK_DURATION = avatar.loop.durationSec;
    const speechEndSec = media.speechDurationSec ?? 10.0;
    let lastSpeaking: boolean | undefined;
    let lastFinished = false;

    const trackVideoSync = (now: number) => {
      if (video.readyState >= 2 && !video.paused) {
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : FALLBACK_DURATION;
        const tapSlotDur = duration / VIDEO_TAPS_PER_LOOP;
        const curr = video.currentTime;
        const sync = syncRef.current;

        // Detect seamless video loop wrap-around
        if (curr + 0.6 < sync.lastTime) {
          sync.loops += 1;
        }
        sync.lastTime = curr;

        const unwrapped = sync.loops * duration + curr;
        // Contact peaks occur cleanly at 0.5, 1.5, 2.5 of each tap slot (0.40s, 1.20s, 2.00s...)
        const targetTaps = Math.floor((unwrapped + tapSlotDur * 0.5) / tapSlotDur);

        while (sync.emittedTaps < targetTaps) {
          sync.emittedTaps += 1;
          sync.lastBeatAt = now;
          onTapBeatRef.current?.();
        }

        if (hasSyncedAudio) {
          const speakingNow = !video.muted && curr >= 0.2 && curr <= speechEndSec;
          const finishedNow = isMuted || sync.loops > 0 || curr >= speechEndSec;
          if (speakingNow !== lastSpeaking || finishedNow !== lastFinished) {
            lastSpeaking = speakingNow;
            lastFinished = finishedNow;
            onSyncedSpeechRef.current?.(speakingNow, finishedNow);
          }
        }

        const elapsedSinceBeat = now - sync.lastBeatAt;
        if (sync.lastBeatAt > 0 && elapsedSinceBeat < 320) {
          setBeatPulse(1 - elapsedSinceBeat / 320);
        } else {
          setBeatPulse(0);
        }
      }

      rafId = requestAnimationFrame(trackVideoSync);
    };

    rafId = requestAnimationFrame(trackVideoSync);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
    };
  }, [videoKey, restartSignal, isPlaying, playbackRate, isMuted, hasSyncedAudio, avatar.loop.tapsPerLoop, avatar.loop.durationSec, media.speechDurationSec]);

  const tapsPerRound = currentStep.tapsPerRound;
  const maxRounds = currentStep.recommendedRounds;
  const totalRecommendedTaps = tapsPerRound * maxRounds;
  const clampedTapCount = Math.min(tapCount, totalRecommendedTaps);

  const displayRound =
    clampedTapCount === 0
      ? 1
      : Math.min(maxRounds, Math.floor((clampedTapCount - 1) / tapsPerRound) + 1);
  const filledInRound =
    clampedTapCount === 0 ? 0 : ((clampedTapCount - 1) % tapsPerRound) + 1;

  const effectiveSpeech = isSpeaking ? Math.max(0.18, Math.min(1, speechLevel)) : 0;
  const waveBars = [0.45, 0.85, 1.0, 0.72, 0.48];

  return (
    <div
      ref={stageRef}
      data-testid="eft-stage"
      data-avatar={avatar.id}
      className="relative rounded-3xl overflow-hidden bg-[#0e2647] border border-brand-800/30 shadow-xl flex flex-col justify-between min-h-[500px] lg:min-h-[580px]"
    >
      {/* Minimal Top Bar */}
      <div
        className={`z-10 flex items-center justify-between px-6 pt-5 pb-2 text-brand-100/90 ${
          isPhotoreal
            ? 'absolute inset-x-0 top-0 pb-8 bg-gradient-to-b from-[#081a33]/85 via-[#081a33]/40 to-transparent'
            : 'relative'
        }`}
      >
        <span className="text-xs font-medium tracking-wide tabular-nums">
          Point {stepIndex + 1} / {EFT_STEPS.length}
        </span>

        <div className="flex items-center gap-2 text-xs font-medium text-brand-100">
          {isMuted ? (
            <span className="inline-flex items-center gap-1.5 text-brand-300/80">
              <VolumeX size={14} />
              Muted
            </span>
          ) : isSpeaking ? (
            <span className="inline-flex items-center gap-2 text-sky-200">
              <Volume2 size={14} />
              <span>Speaking</span>
              <span className="inline-flex items-end gap-0.5 h-3.5" aria-hidden="true">
                {waveBars.map((weight, i) => (
                  <span
                    key={i}
                    className="w-0.5 rounded-full bg-sky-300 transition-transform duration-75"
                    style={{
                      height: `${Math.max(25, Math.round(weight * effectiveSpeech * 100))}%`,
                    }}
                  />
                ))}
              </span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-brand-200/80">
              <Volume2 size={14} />
              Ready
            </span>
          )}
        </div>
      </div>

      {/* Instructor Video Stage */}
      {isPhotoreal ? (
        <div
          className="relative flex-1 w-full flex items-center justify-center overflow-hidden min-h-[460px] lg:min-h-[580px]"
          style={{ background: studioMood.backdrop }}
        >
          <div
            className="relative w-full max-w-[450px] mx-auto"
            style={{ aspectRatio: String(avatar.aspectRatio) }}
          >
            <video
              ref={videoRef}
              key={videoKey}
              src={media.videoUrl}
              poster={media.posterUrl}
              muted={!hasSyncedAudio || isMuted}
              playsInline
              loop
              preload="auto"
              data-testid="eft-avatar-video"
              aria-label={`${avatar.name} demonstrating the ${currentStep.name} tapping point`}
              className="absolute inset-0 w-full h-full object-cover select-none pointer-events-none"
            />
            {showGuideRing && media.focus && isPlaying && beatPulse > 0 && (
              <span
                aria-hidden="true"
                className="absolute rounded-full border-2 border-sky-200/80 shadow-[0_0_16px_rgba(125,211,252,0.75)] pointer-events-none"
                style={{
                  left: `${media.focus.x}%`,
                  top: `${media.focus.y}%`,
                  width: `${20 + (1 - beatPulse) * 44}px`,
                  height: `${20 + (1 - beatPulse) * 44}px`,
                  opacity: beatPulse * 0.85,
                  transform: 'translate(-50%, -50%)',
                }}
              />
            )}
          </div>
          {studioMood.tintOverlay !== 'transparent' && (
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none mix-blend-soft-light"
              style={{ background: studioMood.tintOverlay }}
            />
          )}
        </div>
      ) : (
        <div className="relative flex-1 flex items-center justify-center px-2 bg-[#0b203d]">
          <video
            ref={videoRef}
            key={videoKey}
            src={media.videoUrl}
            muted
            playsInline
            loop
            preload="auto"
            data-testid="eft-avatar-video"
            aria-label={`Silent guided video demonstrating ${currentStep.name}`}
            className="w-full h-full max-w-[440px] max-h-[480px] object-contain select-none pointer-events-none"
          />
        </div>
      )}

      {/* Quiet Scrim Footer with Synced Tap Circles */}
      <div
        className={`z-10 bg-gradient-to-t from-[#08172e] via-[#0a1d3a]/90 to-transparent px-6 pt-5 pb-5 ${
          isPhotoreal ? 'absolute inset-x-0 bottom-0 pt-14' : 'relative'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h3 className="font-display text-xl sm:text-2xl font-medium text-white tracking-tight">
            {currentStep.name}
          </h3>

          <div className="flex items-center gap-3.5 shrink-0">
            <span className="text-xs font-medium text-brand-200/90 tabular-nums">
              Round {displayRound} / {maxRounds}
            </span>

            <div
              className="flex items-center gap-2"
              role="progressbar"
              aria-label="Round tap progress"
              aria-valuemin={0}
              aria-valuemax={tapsPerRound}
              aria-valuenow={filledInRound}
            >
              {Array.from({ length: tapsPerRound }).map((_, i) => {
                const filled = i < filledInRound;
                const isJustTapped = isPlaying && i === filledInRound - 1 && beatPulse > 0;
                const scale = isJustTapped ? 1 + beatPulse * 0.42 : 1;
                return (
                  <span
                    key={i}
                    className={`h-2.5 w-2.5 sm:h-3.5 sm:w-3.5 rounded-full border transition-colors duration-100 ${
                      filled
                        ? 'bg-sky-300 border-sky-100 shadow-[0_0_10px_rgba(125,211,252,0.8)]'
                        : 'bg-brand-900/50 border-sky-200/45'
                    }`}
                    style={{ transform: `scale(${scale.toFixed(2)})` }}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EFTInstructorStage;
