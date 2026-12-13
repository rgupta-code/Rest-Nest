import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Camera,
  CheckCircle2,
  X,
} from 'lucide-react';
import { EFT_STEPS, EFTStep } from '../types';
import EFTInstructorStage from './EFTInstructorStage';

const PACE_OPTIONS = [
  { id: 'slow', label: 'Slow', bpm: 78 },
  { id: 'steady', label: 'Steady', bpm: 98 },
  { id: 'brisk', label: 'Brisk', bpm: 118 },
] as const;

function pickSereneVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const preferredNames = [
    'Google US English',
    'Samantha',
    'Karen',
    'Moira',
    'Serena',
    'Ava',
    'Allison',
    'Microsoft Aria',
    'Microsoft Jenny',
    'Microsoft Zira',
  ];

  for (const preferred of preferredNames) {
    const match = voices.find((v) => v.name.includes(preferred));
    if (match) return match;
  }

  return (
    voices.find((v) => v.lang.toLowerCase().startsWith('en') && v.localService) ||
    voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
    voices[0]
  );
}

const getMotionScore = (
  prevFrame: Uint8ClampedArray,
  currFrame: Uint8ClampedArray,
  width: number,
  height: number,
  zone: { x: number; y: number; w: number; h: number }
) => {
  let score = 0;
  const startX = Math.floor(zone.x);
  const startY = Math.floor(zone.y);
  const endX = Math.min(width, startX + zone.w);
  const endY = Math.min(height, startY + zone.h);

  for (let y = startY; y < endY; y += 4) {
    for (let x = startX; x < endX; x += 4) {
      const i = (y * width + x) * 4;
      const diff =
        Math.abs(prevFrame[i] - currFrame[i]) +
        Math.abs(prevFrame[i + 1] - currFrame[i + 1]) +
        Math.abs(prevFrame[i + 2] - currFrame[i + 2]);
      if (diff > 50) score++;
    }
  }
  return score;
};

const EFTTapping: React.FC = () => {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [isMuted, setIsMuted] = useState(false);
  const [paceId, setPaceId] = useState<(typeof PACE_OPTIONS)[number]['id']>('steady');
  const [tapCount, setTapCount] = useState(0);
  const [completedSteps, setCompletedSteps] = useState<Set<string>>(new Set());
  const [roundComplete, setRoundComplete] = useState(false);

  // Voice playback state (instant, zero-quota live browser speech synthesis)
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechLevel, setSpeechLevel] = useState(0);
  const [voiceFinishedForStep, setVoiceFinishedForStep] = useState(false);

  // Optional practice camera mirror
  const [showCamera, setShowCamera] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraMotionDetected, setCameraMotionDetected] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  const speakRequestIdRef = useRef(0);
  const cadenceTimerRef = useRef<number | null>(null);
  const safetyEndTimerRef = useRef<number | null>(null);
  const syllablePulseRef = useRef(0);

  const currentStep: EFTStep = EFT_STEPS[currentStepIndex];
  const currentPace = PACE_OPTIONS.find((p) => p.id === paceId) ?? PACE_OPTIONS[1];

  const stopVoicePlayback = useCallback(() => {
    speakRequestIdRef.current += 1;

    if (cadenceTimerRef.current !== null) {
      window.clearInterval(cadenceTimerRef.current);
      cadenceTimerRef.current = null;
    }
    if (safetyEndTimerRef.current !== null) {
      window.clearTimeout(safetyEndTimerRef.current);
      safetyEndTimerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setSpeechLevel(0);
  }, []);

  const speakStep = useCallback(
    (step: EFTStep) => {
      stopVoicePlayback();
      if (isMuted) {
        setVoiceFinishedForStep(true);
        return;
      }

      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setVoiceFinishedForStep(true);
        return;
      }

      const requestId = speakRequestIdRef.current;
      setVoiceFinishedForStep(false);

      const utterance = new SpeechSynthesisUtterance(step.spokenGuidance);
      const sereneVoice = pickSereneVoice();
      if (sereneVoice) {
        utterance.voice = sereneVoice;
      }
      utterance.rate = 0.88;
      utterance.pitch = 0.98;
      utterance.volume = 1;

      const startCadence = () => {
        if (cadenceTimerRef.current !== null) return;
        let phase = 0;
        cadenceTimerRef.current = window.setInterval(() => {
          if (speakRequestIdRef.current !== requestId) return;
          phase += 0.55;
          const base = 0.34 + Math.abs(Math.sin(phase)) * 0.38;
          const boosted = Math.min(1, base + syllablePulseRef.current * 0.35);
          syllablePulseRef.current *= 0.6;
          setSpeechLevel(boosted);
        }, 75);
      };

      const finish = () => {
        if (cadenceTimerRef.current !== null) {
          window.clearInterval(cadenceTimerRef.current);
          cadenceTimerRef.current = null;
        }
        if (safetyEndTimerRef.current !== null) {
          window.clearTimeout(safetyEndTimerRef.current);
          safetyEndTimerRef.current = null;
        }
        if (speakRequestIdRef.current !== requestId) return;
        setIsSpeaking(false);
        setSpeechLevel(0);
        setVoiceFinishedForStep(true);
      };

      utterance.onstart = () => {
        if (speakRequestIdRef.current !== requestId) return;
        setIsSpeaking(true);
        startCadence();
      };

      utterance.onboundary = () => {
        syllablePulseRef.current = 1;
      };

      utterance.onend = finish;
      utterance.onerror = finish;

      // Safety fallback timer in case a browser speech engine drops onend
      const estimatedMs = Math.max(6000, step.spokenGuidance.split(/\s+/).length * 520 + 2500);
      safetyEndTimerRef.current = window.setTimeout(finish, estimatedMs);

      window.speechSynthesis.speak(utterance);
    },
    [isMuted, stopVoicePlayback]
  );

  // Preload browser voices list on mount
  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
    }
  }, []);

  // Stop voice immediately when muted
  useEffect(() => {
    if (isMuted) {
      stopVoicePlayback();
      setVoiceFinishedForStep(true);
    }
  }, [isMuted, stopVoicePlayback]);

  // Speak step whenever playing & step changes
  useEffect(() => {
    if (!isPlaying) return;

    setTapCount(0);
    setVoiceFinishedForStep(isMuted);

    if (!isMuted) {
      speakStep(currentStep);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStepIndex, isPlaying]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      stopVoicePlayback();
    };
  }, [stopVoicePlayback]);

  // Auto-advance once BOTH spoken guidance finished AND recommended taps are reached
  useEffect(() => {
    if (!isPlaying || !autoAdvance) return;
    const minimumTapsReached = tapCount >= currentStep.recommendedTaps;
    const readyToAdvance = minimumTapsReached && (voiceFinishedForStep || isMuted);

    if (!readyToAdvance) return;

    setCompletedSteps((prev) => new Set(prev).add(currentStep.id));

    const timer = window.setTimeout(() => {
      if (currentStepIndex < EFT_STEPS.length - 1) {
        setCurrentStepIndex((prev) => prev + 1);
      } else {
        setIsPlaying(false);
        setRoundComplete(true);
      }
    }, 900);

    return () => window.clearTimeout(timer);
  }, [autoAdvance, currentStep, currentStepIndex, isMuted, isPlaying, tapCount, voiceFinishedForStep]);

  // Optional Mirror Camera setup & cleanup
  useEffect(() => {
    if (!showCamera) {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
      }
      setCameraError(null);
      setCameraMotionDetected(false);
      return;
    }

    let cancelled = false;
    const startCamera = async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { width: 480, height: 360, facingMode: 'user' },
        });
        if (cancelled) {
          s.getTracks().forEach((t) => t.stop());
          return;
        }
        cameraStreamRef.current = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
        }
        setCameraError(null);
      } catch {
        if (!cancelled) {
          setCameraError('Camera access was not granted. You can keep practicing with the animated instructor.');
        }
      }
    };

    startCamera();
    return () => {
      cancelled = true;
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
      }
    };
  }, [showCamera]);

  // Optional Mirror Camera motion tracking loop
  useEffect(() => {
    if (!showCamera || cameraError || !videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let rafId: number;
    let prevFrameData: Uint8ClampedArray | null = null;
    let consecutiveHits = 0;

    const processFrame = () => {
      if (video.readyState === video.HAVE_ENOUGH_DATA && ctx) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;

        ctx.save();
        ctx.scale(-1, 1);
        ctx.translate(-canvas.width, 0);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        ctx.restore();

        const currentFrameData = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        if (prevFrameData) {
          const zoneW = (currentStep.targetZone.width / 100) * canvas.width;
          const zoneH = (currentStep.targetZone.height / 100) * canvas.height;
          const safeX = Math.max(0, ((100 - currentStep.targetZone.x - currentStep.targetZone.width / 2) / 100) * canvas.width);
          const safeY = Math.max(0, ((currentStep.targetZone.y - currentStep.targetZone.height / 2) / 100) * canvas.height);

          const motion = getMotionScore(prevFrameData, currentFrameData, canvas.width, canvas.height, {
            x: safeX,
            y: safeY,
            w: zoneW,
            h: zoneH,
          });

          if (motion > 160) {
            consecutiveHits++;
          } else {
            consecutiveHits = Math.max(0, consecutiveHits - 1);
          }

          setCameraMotionDetected(consecutiveHits > 4);
        }
        prevFrameData = currentFrameData;
      }
      rafId = requestAnimationFrame(processFrame);
    };

    rafId = requestAnimationFrame(processFrame);
    return () => cancelAnimationFrame(rafId);
  }, [cameraError, currentStep, showCamera]);

  const handleTogglePlay = () => {
    if (isPlaying) {
      setIsPlaying(false);
      stopVoicePlayback();
    } else {
      if (roundComplete) {
        setCurrentStepIndex(0);
        setCompletedSteps(new Set());
        setRoundComplete(false);
      }
      setIsPlaying(true);
    }
  };

  const handleSelectStep = (index: number) => {
    setRoundComplete(false);
    setTapCount(0);
    setCurrentStepIndex(index);
    if (!isPlaying && !isMuted) {
      speakStep(EFT_STEPS[index]);
    }
  };

  const handlePrev = () => {
    if (currentStepIndex > 0) {
      handleSelectStep(currentStepIndex - 1);
    }
  };

  const handleNext = () => {
    setCompletedSteps((prev) => new Set(prev).add(currentStep.id));
    if (currentStepIndex < EFT_STEPS.length - 1) {
      handleSelectStep(currentStepIndex + 1);
    } else {
      setIsPlaying(false);
      stopVoicePlayback();
      setRoundComplete(true);
    }
  };

  const handleRestartRound = () => {
    setRoundComplete(false);
    setCompletedSteps(new Set());
    setTapCount(0);
    setCurrentStepIndex(0);
    setIsPlaying(true);
  };

  const handleTapBeat = useCallback(() => {
    setTapCount((prev) => prev + 1);
  }, []);

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-brand-600 mb-1">Guided Meridian Release</p>
          <h2 className="font-display text-3xl sm:text-4xl font-medium text-serene-ink tracking-tight text-balance">
            EFT Tapping Studio
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Pace Segmented Control */}
          <div className="inline-flex items-center p-1 rounded-xl bg-serene-mist border border-serene-border">
            {PACE_OPTIONS.map((option) => (
              <button
                key={option.id}
                onClick={() => setPaceId(option.id)}
                className={`px-3 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                  paceId === option.id
                    ? 'bg-white text-brand-700 shadow-sm'
                    : 'text-serene-muted hover:text-serene-ink'
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <button
            onClick={() => setShowCamera((prev) => !prev)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
              showCamera
                ? 'bg-brand-600 text-white border-brand-600'
                : 'bg-white text-serene-ink border-serene-border hover:bg-serene-mist'
            }`}
          >
            <Camera size={17} />
            {showCamera ? 'Hide Mirror' : 'Practice Mirror'}
          </button>
        </div>
      </div>

      {/* Main Two-Zone Interactive Stage + Guided Deck */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        {/* Left Zone: Live Animated Instructor Stage */}
        <div className="lg:col-span-7 flex flex-col gap-4">
          <EFTInstructorStage
            currentStep={currentStep}
            stepIndex={currentStepIndex}
            isPlaying={isPlaying}
            isSpeaking={isSpeaking}
            isLoadingVoice={false}
            isMuted={isMuted}
            speechLevel={speechLevel}
            tapBpm={currentPace.bpm}
            tapCount={tapCount}
            onTapBeat={handleTapBeat}
            onSelectStep={handleSelectStep}
          />

          {/* Optional Practice Camera Mirror Drawer */}
          {showCamera && (
            <div className="bg-white rounded-2xl border border-serene-border p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="text-sm font-semibold text-serene-ink">
                  Practice Mirror
                  <span className="mx-2 text-serene-border" aria-hidden="true">·</span>
                  <span className="font-normal text-serene-muted">
                    {cameraError
                      ? 'Unavailable'
                      : cameraMotionDetected
                        ? 'Tapping detected'
                        : 'Align with highlighted zone'}
                  </span>
                </div>
                <button
                  onClick={() => setShowCamera(false)}
                  aria-label="Close practice mirror"
                  className="p-2 rounded-lg text-serene-muted hover:text-serene-ink hover:bg-serene-mist transition-colors"
                >
                  <X size={16} />
                </button>
              </div>

              {cameraError ? (
                <p className="text-sm text-serene-muted py-3">{cameraError}</p>
              ) : (
                <div className="relative aspect-video rounded-xl overflow-hidden bg-brand-900">
                  <video ref={videoRef} autoPlay playsInline muted className="hidden" />
                  <canvas ref={canvasRef} className="w-full h-full object-cover" />
                  <div
                    className={`absolute rounded-full border-2 transition-transform duration-200 ${
                      cameraMotionDetected
                        ? 'border-sky-300 scale-110 bg-sky-400/20'
                        : 'border-white/75 scale-100'
                    }`}
                    style={{
                      left: `${currentStep.targetZone.x}%`,
                      top: `${currentStep.targetZone.y}%`,
                      width: '68px',
                      height: '68px',
                      transform: 'translate(-50%, -50%)',
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right Zone: Controls, Spoken Affirmation & Meridian Sequence */}
        <div className="lg:col-span-5 bg-white rounded-3xl border border-serene-border p-6 flex flex-col justify-between gap-6">
          <div className="space-y-5">
            {/* Step Metadata & Title */}
            <div>
              <div className="flex items-center justify-between text-xs text-serene-muted mb-2">
                <span className="tabular-nums">
                  Step {currentStepIndex + 1} of {EFT_STEPS.length} · {currentStep.recommendedTaps} taps
                </span>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoAdvance}
                    onChange={(e) => setAutoAdvance(e.target.checked)}
                    className="rounded border-serene-border text-brand-600 focus:ring-brand-500"
                  />
                  <span>Auto-advance</span>
                </label>
              </div>
              <h3 className="font-display text-2xl font-medium text-serene-ink">
                {currentStep.name}
              </h3>
              <p className="text-sm text-serene-muted leading-relaxed mt-2">
                {currentStep.instruction}
              </p>
            </div>

            {/* Spoken Affirmation Card */}
            <div className="p-4 rounded-2xl bg-brand-50/80 border border-brand-100 space-y-1.5">
              <p className="text-xs font-semibold text-brand-700">Say aloud with the instructor</p>
              <p className="font-display text-lg text-brand-900 leading-snug">
                “{currentStep.affirmation}”
              </p>
            </div>

            {/* Round Complete Banner */}
            {roundComplete && (
              <div className="p-4 rounded-2xl bg-brand-900 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <CheckCircle2 size={22} className="text-sky-300 shrink-0" />
                  <div>
                    <p className="text-sm font-semibold">Full round complete</p>
                    <p className="text-xs text-brand-200">Take a slow deep breath in and exhale.</p>
                  </div>
                </div>
                <button
                  onClick={handleRestartRound}
                  className="px-3 py-2 text-xs font-semibold bg-white text-brand-900 rounded-lg hover:bg-brand-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Repeat Round
                </button>
              </div>
            )}

            {/* Primary Playback Controls */}
            <div className="space-y-3">
              <button
                onClick={handleTogglePlay}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 shadow-sm whitespace-nowrap"
              >
                {isPlaying ? (
                  <>
                    <Pause size={18} />
                    Pause Guided Session
                  </>
                ) : (
                  <>
                    <Play size={18} />
                    {roundComplete ? 'Start Another Round' : 'Start Guided Session'}
                  </>
                )}
              </button>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  onClick={() => speakStep(currentStep)}
                  disabled={isMuted}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-serene-mist hover:bg-brand-100/70 text-brand-800 text-sm font-medium transition-colors flex items-center justify-center gap-2 disabled:opacity-45 whitespace-nowrap"
                >
                  <RotateCcw size={16} />
                  Repeat Voice
                </button>
                <button
                  onClick={() => setIsMuted((prev) => !prev)}
                  className="min-h-[44px] px-4 py-2.5 rounded-xl bg-serene-mist hover:bg-brand-100/70 text-brand-800 text-sm font-medium transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  {isMuted ? <VolumeX size={16} /> : <Volume2 size={16} />}
                  {isMuted ? 'Unmute Voice' : 'Mute Voice'}
                </button>
              </div>
            </div>

            {/* Interactive 8-Point Meridian Sequence */}
            <div className="pt-4 border-t border-serene-border">
              <p className="text-xs font-semibold text-serene-muted mb-2.5">Meridian sequence</p>
              <div className="grid grid-cols-2 gap-1.5">
                {EFT_STEPS.map((step, idx) => {
                  const isActive = idx === currentStepIndex;
                  const isDone = completedSteps.has(step.id);
                  return (
                    <button
                      key={step.id}
                      onClick={() => handleSelectStep(idx)}
                      className={`text-left px-3 py-2.5 rounded-xl text-xs font-medium transition-colors flex items-center justify-between gap-2 min-h-[40px] ${
                        isActive
                          ? 'bg-brand-600 text-white'
                          : isDone
                            ? 'bg-brand-50 text-brand-800 hover:bg-brand-100/80'
                            : 'bg-serene-canvas text-serene-muted hover:bg-serene-mist hover:text-serene-ink'
                      }`}
                    >
                      <span className="truncate">
                        <span className="tabular-nums opacity-75 mr-1.5">{idx + 1}.</span>
                        {step.shortName}
                      </span>
                      {isDone && !isActive && (
                        <CheckCircle2 size={14} className="text-brand-600 shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Step Navigation Footer */}
          <div className="flex gap-3 pt-4 border-t border-serene-border">
            <button
              onClick={handlePrev}
              disabled={currentStepIndex === 0}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-serene-border text-serene-ink hover:bg-serene-mist disabled:opacity-40 font-medium text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <ChevronLeft size={17} />
              Previous
            </button>
            <button
              onClick={handleNext}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-brand-900 hover:bg-brand-800 text-white font-medium text-sm transition-colors flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              {currentStepIndex === EFT_STEPS.length - 1 ? 'Complete Round' : 'Next Point'}
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EFTTapping;
