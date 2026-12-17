import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { EFT_STEPS, EFTStep } from '../types';

interface EFTInstructorStageProps {
  currentStep: EFTStep;
  stepIndex: number;
  isPlaying: boolean;
  isSpeaking: boolean;
  isMuted: boolean;
  speechLevel: number;
  playbackRate: number;
  tapCount: number;
  onTapBeat?: () => void;
}

const EFTInstructorStage: React.FC<EFTInstructorStageProps> = ({
  currentStep,
  stepIndex,
  isPlaying,
  isSpeaking,
  isMuted,
  speechLevel,
  playbackRate,
  tapCount,
  onTapBeat,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const onTapBeatRef = useRef(onTapBeat);
  onTapBeatRef.current = onTapBeat;

  const [beatPulse, setBeatPulse] = useState(0);

  const syncRef = useRef({
    lastTime: 0,
    loops: 0,
    emittedTaps: 0,
    lastBeatAt: 0,
  });

  // Reset sync & jump to poised peak frame when switching meridian point
  useEffect(() => {
    const video = videoRef.current;
    syncRef.current = { lastTime: 0, loops: 0, emittedTaps: 0, lastBeatAt: 0 };
    setBeatPulse(0);

    if (!video) return;

    const prepareVideo = () => {
      video.playbackRate = playbackRate;
      if (isPlaying) {
        video.currentTime = 0;
        syncRef.current.lastTime = 0;
        void video.play().catch(() => {});
      } else {
        video.pause();
        // Show the first tap-contact frame when paused so the exact target pose is clear
        video.currentTime = 0.4;
      }
    };

    if (video.readyState >= 1) {
      prepareVideo();
    } else {
      video.addEventListener('loadedmetadata', prepareVideo, { once: true });
      return () => video.removeEventListener('loadedmetadata', prepareVideo);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep.id]);

  // Update playback rate smoothly when pace changes
  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const tapCountRef = useRef(tapCount);
  tapCountRef.current = tapCount;

  // Play / pause video & synchronize tap beats directly to video.currentTime
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    video.playbackRate = playbackRate;

    if (!isPlaying) {
      video.pause();
      setBeatPulse(0);
      return;
    }

    // Start from the beginning of the tap cycle if resuming from idle
    if (tapCountRef.current === 0 && video.paused) {
      video.currentTime = 0;
      syncRef.current = { lastTime: 0, loops: 0, emittedTaps: 0, lastBeatAt: 0 };
    }
    void video.play().catch(() => {});

    let rafId = 0;
    const VIDEO_TAPS_PER_LOOP = 3;

    const trackVideoSync = (now: number) => {
      if (video.readyState >= 2 && !video.paused) {
        const duration = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 2.4;
        const tapSlotDur = duration / VIDEO_TAPS_PER_LOOP;
        const curr = video.currentTime;
        const sync = syncRef.current;

        // Detect seamless video loop wrap-around
        if (curr + 0.6 < sync.lastTime) {
          sync.loops += 1;
        }
        sync.lastTime = curr;

        const unwrapped = sync.loops * duration + curr;
        // Contact peaks occur cleanly at 0.5, 1.5, 2.5 of each tap slot (0.40s, 1.20s, 2.00s)
        const targetTaps = Math.floor((unwrapped + tapSlotDur * 0.5) / tapSlotDur);

        while (sync.emittedTaps < targetTaps) {
          sync.emittedTaps += 1;
          sync.lastBeatAt = now;
          onTapBeatRef.current?.();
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
    return () => cancelAnimationFrame(rafId);
  }, [currentStep.id, isPlaying, playbackRate]);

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
    <div className="relative rounded-3xl overflow-hidden bg-[#0e2647] border border-brand-800/30 shadow-xl flex flex-col justify-between min-h-[500px] lg:min-h-[580px]">
      {/* Minimal Top Bar */}
      <div className="relative z-10 flex items-center justify-between px-6 pt-5 pb-2 text-brand-100/90">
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

      {/* Silent Pre-Recorded Instructor Video Stage */}
      <div className="relative flex-1 flex items-center justify-center px-2 bg-[#0b203d]">
        <video
          ref={videoRef}
          key={currentStep.id}
          src={currentStep.videoUrl}
          muted
          playsInline
          loop
          preload="auto"
          aria-label={`Silent guided video demonstrating ${currentStep.name}`}
          className="w-full h-full max-w-[440px] max-h-[480px] object-contain select-none pointer-events-none"
        />
      </div>

      {/* Quiet Scrim Footer with Synced Tap Circles */}
      <div className="relative z-10 bg-gradient-to-t from-[#08172e] via-[#0a1d3a]/90 to-transparent px-6 pt-5 pb-5">
        <div className="flex items-center justify-between gap-4">
          <h3 className="font-display text-2xl font-medium text-white tracking-tight">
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
                    className={`h-3.5 w-3.5 rounded-full border transition-colors duration-100 ${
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
