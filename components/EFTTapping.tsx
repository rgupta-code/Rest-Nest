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
  Sparkles,
  SlidersHorizontal,
} from 'lucide-react';
import { EFT_STEPS, EFTStep } from '../types';
import EFTFilmedDemo from './EFTFilmedDemo';
import EFTInstructorStage from './EFTInstructorStage';
import {
  AVATAR_PREFS_STORAGE_KEY,
  AVATAR_STORAGE_KEY,
  EFT_AVATARS,
  STUDIO_MOODS,
  getAvatar,
  getStudioMood,
} from '../avatars';

function readStoredAvatarId(): string | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage.getItem(AVATAR_STORAGE_KEY) : null;
  } catch {
    return null;
  }
}

function readStoredPrefs(): { moodId: string; showGuideRing: boolean } {
  try {
    if (typeof window === 'undefined') return { moodId: 'navy', showGuideRing: true };
    const raw = window.localStorage.getItem(AVATAR_PREFS_STORAGE_KEY);
    if (!raw) return { moodId: 'navy', showGuideRing: true };
    const parsed = JSON.parse(raw);
    return {
      moodId: typeof parsed.moodId === 'string' ? parsed.moodId : 'navy',
      showGuideRing: typeof parsed.showGuideRing === 'boolean' ? parsed.showGuideRing : true,
    };
  } catch {
    return { moodId: 'navy', showGuideRing: true };
  }
}

const PACE_OPTIONS = [
  { id: 'slow', label: 'Slow', playbackRate: 0.9 },
  { id: 'steady', label: 'Steady', playbackRate: 1 },
  { id: 'brisk', label: 'Brisk', playbackRate: 1.2 },
] as const;

function pickSereneFallbackVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return null;
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;

  const preferredPatterns = [
    'Microsoft Ava Online (Natural)',
    'Microsoft Aria Online (Natural)',
    'Microsoft Jenny Online (Natural)',
    'Google UK English Female',
    'Google US English',
    'Samantha',
    'Serena',
    'Ava',
    'Moira',
    'Karen',
  ];

  for (const pattern of preferredPatterns) {
    const match = voices.find((v) => v.name.includes(pattern));
    if (match) return match;
  }

  return voices.find((v) => v.lang.toLowerCase().startsWith('en')) || voices[0];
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
  const [tapProgress, setTapProgress] = useState<{ stepId: string; count: number }>({
    stepId: EFT_STEPS[0].id,
    count: 0,
  });
  const [completedSteps, setCompletedSteps] = useState<Set<string>>(new Set());
  const [roundComplete, setRoundComplete] = useState(false);
  const [avatarId, setAvatarId] = useState<string>(() => getAvatar(readStoredAvatarId()).id);
  const [moodId, setMoodId] = useState<string>(() => readStoredPrefs().moodId);
  const [showGuideRing, setShowGuideRing] = useState<boolean>(() => readStoredPrefs().showGuideRing);
  const [showDemo, setShowDemo] = useState(false);
  const [showCustomize, setShowCustomize] = useState(false);
  const [restartSignal, setRestartSignal] = useState(0);
  const avatar = getAvatar(avatarId);
  const studioMood = getStudioMood(moodId);

  useEffect(() => {
    try {
      window.localStorage.setItem(AVATAR_STORAGE_KEY, avatarId);
    } catch {
      // Storage may be unavailable (private mode); preference just won't persist
    }
  }, [avatarId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        AVATAR_PREFS_STORAGE_KEY,
        JSON.stringify({ moodId, showGuideRing })
      );
    } catch {
      // Ignore storage errors
    }
  }, [moodId, showGuideRing]);

  // Warm the browser cache with the selected avatar's posters so step switches are instant
  useEffect(() => {
    Object.values(avatar.media).forEach((m) => {
      if (m?.posterUrl) {
        const img = new Image();
        img.src = m.posterUrl;
      }
    });
  }, [avatar]);
  // Kind studio-recorded AI voice playback state
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speechLevel, setSpeechLevel] = useState(0);
  const [voiceCompletion, setVoiceCompletion] = useState<{ stepId: string; finished: boolean }>({
    stepId: EFT_STEPS[0].id,
    finished: false,
  });

  // Optional practice camera mirror
  const [showCamera, setShowCamera] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraMotionDetected, setCameraMotionDetected] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  // Persistent Web Audio API context & decoded buffer cache so auto-advance steps never hit browser autoplay blocks
  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeSourceRef = useRef<AudioBufferSourceNode | null>(null);
  const rawAudioCacheRef = useRef<Map<string, ArrayBuffer>>(new Map());
  const decodedAudioCacheRef = useRef<Map<string, AudioBuffer>>(new Map());
  const fallbackAudioRef = useRef<HTMLAudioElement | null>(null);

  const speakRequestIdRef = useRef(0);
  const cadenceTimerRef = useRef<number | null>(null);
  const safetyEndTimerRef = useRef<number | null>(null);

  const currentStep: EFTStep = EFT_STEPS[currentStepIndex];
  const currentPace = PACE_OPTIONS.find((p) => p.id === paceId) ?? PACE_OPTIONS[1];
  const tapCount = tapProgress.stepId === currentStep.id ? tapProgress.count : 0;
  const voiceFinishedForStep =
    voiceCompletion.stepId === currentStep.id ? voiceCompletion.finished : false;

  const ensureUnlockedAudioContext = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;

    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    // Play a 1-sample silent buffer inside user interactions to permanently unlock iOS/Safari audio
    try {
      const silent = ctx.createBuffer(1, 1, 22050);
      const node = ctx.createBufferSource();
      node.buffer = silent;
      node.connect(ctx.destination);
      node.start(0);
    } catch {
      // Ignore if context is not yet ready
    }

    return ctx;
  }, []);

  const loadDecodedStepAudio = useCallback(
    async (step: EFTStep, ctx: AudioContext): Promise<AudioBuffer | null> => {
      const existing = decodedAudioCacheRef.current.get(step.id);
      if (existing) return existing;

      let raw = rawAudioCacheRef.current.get(step.id);
      if (!raw) {
        const res = await fetch(step.audioUrl);
        if (!res.ok) return null;
        raw = await res.arrayBuffer();
        rawAudioCacheRef.current.set(step.id, raw);
      }

      // Copy buffer before decodeAudioData because decoding detaches the input ArrayBuffer
      const decoded = await ctx.decodeAudioData(raw.slice(0));
      decodedAudioCacheRef.current.set(step.id, decoded);
      return decoded;
    },
    []
  );

  // Preload all 8 voice clips silently in the background so transitions are instantaneous
  useEffect(() => {
    let cancelled = false;
    const preloadAll = async () => {
      for (const step of EFT_STEPS) {
        if (cancelled) return;
        if (rawAudioCacheRef.current.has(step.id)) continue;
        try {
          const res = await fetch(step.audioUrl);
          if (res.ok) {
            const buf = await res.arrayBuffer();
            if (!cancelled) {
              rawAudioCacheRef.current.set(step.id, buf);
            }
          }
        } catch {
          // Ignore prefetch errors; step loader will retry if needed
        }
      }
    };
    void preloadAll();
    return () => {
      cancelled = true;
    };
  }, []);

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

    if (activeSourceRef.current) {
      const source = activeSourceRef.current;
      activeSourceRef.current = null;
      source.onended = null;
      try {
        source.stop();
      } catch {
        // Ignore if already stopped
      }
      try {
        source.disconnect();
      } catch {
        // Ignore disconnect errors
      }
    }

    if (fallbackAudioRef.current) {
      fallbackAudioRef.current.pause();
      fallbackAudioRef.current.currentTime = 0;
      fallbackAudioRef.current.onended = null;
      fallbackAudioRef.current.onerror = null;
      fallbackAudioRef.current.onplaying = null;
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }

    setIsSpeaking(false);
    setSpeechLevel(0);
  }, []);

  const speakStep = useCallback(
    async (step: EFTStep) => {
      stopVoicePlayback();
      if (isMuted) {
        setVoiceCompletion({ stepId: step.id, finished: true });
        return;
      }

      const requestId = speakRequestIdRef.current;
      setVoiceCompletion({ stepId: step.id, finished: false });

      const startCadence = () => {
        if (cadenceTimerRef.current !== null) return;
        let phase = 0;
        cadenceTimerRef.current = window.setInterval(() => {
          if (speakRequestIdRef.current !== requestId) return;
          phase += 0.48;
          const level = 0.28 + Math.abs(Math.sin(phase)) * 0.56;
          setSpeechLevel(level);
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
        if (activeSourceRef.current) {
          activeSourceRef.current.onended = null;
          activeSourceRef.current = null;
        }
        if (speakRequestIdRef.current !== requestId) return;
        setIsSpeaking(false);
        setSpeechLevel(0);
        setVoiceCompletion({ stepId: step.id, finished: true });
      };

      const fallbackSpeak = () => {
        if (speakRequestIdRef.current !== requestId) return;

        // Try HTMLAudioElement first, then Web Speech API
        const el = fallbackAudioRef.current;
        if (el) {
          el.src = step.audioUrl;
          el.volume = 0.92;
          el.onplaying = () => {
            if (speakRequestIdRef.current !== requestId) return;
            setIsSpeaking(true);
            startCadence();
          };
          el.onended = finish;
          el.onerror = () => {
            if (speakRequestIdRef.current !== requestId) return;
            runSpeechSynthFallback();
          };
          safetyEndTimerRef.current = window.setTimeout(finish, 15000);
          void el.play().catch(() => {
            if (speakRequestIdRef.current !== requestId) return;
            runSpeechSynthFallback();
          });
          return;
        }

        runSpeechSynthFallback();
      };

      const runSpeechSynthFallback = () => {
        if (speakRequestIdRef.current !== requestId) return;
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
          finish();
          return;
        }
        const utterance = new SpeechSynthesisUtterance(step.spokenGuidance);
        const voice = pickSereneFallbackVoice();
        if (voice) utterance.voice = voice;
        utterance.rate = 0.85;
        utterance.pitch = 0.96;
        utterance.volume = 0.88;
        utterance.onstart = () => {
          if (speakRequestIdRef.current !== requestId) return;
          setIsSpeaking(true);
          startCadence();
        };
        utterance.onend = finish;
        utterance.onerror = finish;
        safetyEndTimerRef.current = window.setTimeout(finish, 14000);
        window.speechSynthesis.speak(utterance);
      };

      try {
        const ctx = ensureUnlockedAudioContext();
        if (!ctx) {
          fallbackSpeak();
          return;
        }

        if (ctx.state === 'suspended') {
          await ctx.resume();
        }
        if (speakRequestIdRef.current !== requestId) return;

        const audioBuffer = await loadDecodedStepAudio(step, ctx);
        if (speakRequestIdRef.current !== requestId) return;

        if (!audioBuffer) {
          fallbackSpeak();
          return;
        }

        const source = ctx.createBufferSource();
        source.buffer = audioBuffer;

        const gainNode = ctx.createGain();
        gainNode.gain.value = 0.92;
        source.connect(gainNode);
        gainNode.connect(ctx.destination);

        activeSourceRef.current = source;
        source.onended = finish;

        const durationMs = Math.ceil((audioBuffer.duration + 1.5) * 1000);
        safetyEndTimerRef.current = window.setTimeout(finish, durationMs);

        setIsSpeaking(true);
        startCadence();
        source.start(0);
      } catch {
        if (speakRequestIdRef.current === requestId) {
          fallbackSpeak();
        }
      }
    },
    [ensureUnlockedAudioContext, isMuted, loadDecodedStepAudio, stopVoicePlayback]
  );

  // Stop voice immediately when muted
  useEffect(() => {
    if (isMuted) {
      stopVoicePlayback();
      setVoiceCompletion({ stepId: currentStep.id, finished: true });
    }
  }, [currentStep.id, isMuted, stopVoicePlayback]);

  useEffect(() => {
    setTapProgress({ stepId: currentStep.id, count: 0 });
    setVoiceCompletion({ stepId: currentStep.id, finished: false });
  }, [currentStep.id, avatar.id, restartSignal]);

  // Speak step whenever playing & step changes (only for avatars without embedded lip-synced audio)
  useEffect(() => {
    if (!isPlaying) return;


    if (avatar.hasSyncedAudio) {
      stopVoicePlayback();
      return;
    }

    if (!isMuted) {
      void speakStep(currentStep);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStepIndex, isPlaying, avatar.id, restartSignal]);

  // Animate waveform bars smoothly when a synced-audio avatar is speaking
  useEffect(() => {
    if (!avatar.hasSyncedAudio || !isSpeaking) return;
    let phase = 0;
    const id = window.setInterval(() => {
      phase += 0.48;
      setSpeechLevel(0.28 + Math.abs(Math.sin(phase)) * 0.56);
    }, 75);
    return () => window.clearInterval(id);
  }, [avatar.hasSyncedAudio, isSpeaking]);

  // Clean up audio context and timers on unmount
  useEffect(() => {
    return () => {
      stopVoicePlayback();
      if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
        void audioCtxRef.current.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, [stopVoicePlayback]);

  const advanceTimerRef = useRef<number | null>(null);

  // Clear pending auto-advance timer when playback stops, auto-advance disables, or step changes
  useEffect(() => {
    return () => {
      if (advanceTimerRef.current !== null) {
        window.clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
    };
  }, [currentStepIndex, isPlaying, autoAdvance, restartSignal, avatar.id]);

  // Auto-advance after 3 rounds of 6 taps (and spoken guidance has finished)
  useEffect(() => {
    if (!isPlaying || !autoAdvance) return;
    const requiredTaps = currentStep.tapsPerRound * currentStep.recommendedRounds;
    const roundsCompleted = tapCount >= requiredTaps;
    const readyToAdvance = roundsCompleted && (voiceFinishedForStep || isMuted);

    if (!readyToAdvance || advanceTimerRef.current !== null) return;

    setCompletedSteps((prev) => new Set(prev).add(currentStep.id));

    advanceTimerRef.current = window.setTimeout(() => {
      advanceTimerRef.current = null;
      if (currentStepIndex < EFT_STEPS.length - 1) {
        setCurrentStepIndex((prev) => prev + 1);
      } else {
        setIsPlaying(false);
        setRoundComplete(true);
      }
    }, 250);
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
          setCameraError('Camera unavailable. Follow the guided video above.');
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
    ensureUnlockedAudioContext();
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
    ensureUnlockedAudioContext();
    const targetStep = EFT_STEPS[index];
    setRoundComplete(false);
    setTapProgress({ stepId: targetStep.id, count: 0 });
    if (index === currentStepIndex) setRestartSignal(n => n + 1);
    setCurrentStepIndex(index);
    if (!isPlaying && !isMuted && !avatar.hasSyncedAudio) {
      void speakStep(targetStep);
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
    ensureUnlockedAudioContext();
    setRoundComplete(false);
    setCompletedSteps(new Set());
    setTapProgress({ stepId: EFT_STEPS[0].id, count: 0 });
    setCurrentStepIndex(0);
    setRestartSignal(n => n + 1);
    setIsPlaying(true);
  };

  const handleSyncedSpeechChange = useCallback(
    (speaking: boolean, finished: boolean) => {
      setIsSpeaking(speaking);
      if (!speaking) setSpeechLevel(0);
      setVoiceCompletion({ stepId: currentStep.id, finished });
    },
    [currentStep.id]
  );

  const handleTapBeat = useCallback(() => {
    setTapProgress((prev) =>
      prev.stepId === currentStep.id
        ? { stepId: currentStep.id, count: prev.count + 1 }
        : { stepId: currentStep.id, count: 1 }
    );
  }, [currentStep.id]);

  return (
    <div className="max-w-[1000px] mx-auto space-y-5">
      {/* Fallback Audio Element */}
      <audio ref={fallbackAudioRef} preload="auto" className="hidden" />

      {showDemo && <EFTFilmedDemo onClose={() => setShowDemo(false)} />}

      {/* Compact Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-start sm:gap-0 shrink-0">
          <h2 className="font-display text-3xl font-medium text-serene-ink tracking-tight">
            EFT Tapping
          </h2>
          <button
            onClick={() => {
              setIsPlaying(false);
              stopVoicePlayback();
              setShowCustomize(false);
              setShowDemo(true);
            }}
            className="flex items-center gap-1.5 py-1.5 text-xs font-semibold text-brand-700 hover:underline"
          >
            <Play size={14} fill="currentColor" /> Filmed demo
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Instructor Avatar Picker */}
          <div
            role="radiogroup"
            aria-label="Choose instructor"
            className="inline-flex items-center p-1 rounded-xl bg-serene-mist border border-serene-border"
          >
            {EFT_AVATARS.map((option) => {
              const selected = option.id === avatar.id;
              return (
                <button
                  key={option.id}
                  role="radio"
                  aria-checked={selected}
                  data-testid={`avatar-option-${option.id}`}
                  title={`${option.name} · ${option.tagline}`}
                  onClick={() => setAvatarId(option.id)}
                  className={`inline-flex items-center gap-2 pl-1 pr-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                    selected
                      ? 'bg-white text-brand-700 shadow-sm'
                      : 'text-serene-muted hover:text-serene-ink'
                  }`}
                >
                  {option.thumbnailUrl ? (
                    <img
                      src={option.thumbnailUrl}
                      alt=""
                      className="w-7 h-7 rounded-md object-cover object-top"
                    />
                  ) : (
                    <span className="w-7 h-7 rounded-md bg-brand-100 text-brand-700 flex items-center justify-center">
                      <Sparkles size={14} />
                    </span>
                  )}
                  {option.name}
                </button>
              );
            })}
          </div>
          {/* Customize Avatar Popover Trigger */}
          <div className="relative">
            <button
              onClick={() => setShowCustomize((prev) => !prev)}
              data-testid="avatar-customize-btn"
              aria-expanded={showCustomize}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
                showCustomize
                  ? 'bg-brand-600 text-white border-brand-600'
                  : 'bg-white text-serene-ink border-serene-border hover:bg-serene-mist'
              }`}
            >
              <SlidersHorizontal size={15} />
              Customize
            </button>

            {showCustomize && (
              <div
                data-testid="avatar-customize-panel"
                className="absolute right-0 mt-2 w-72 rounded-2xl bg-white border border-serene-border shadow-xl p-4 z-30 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-serene-muted">
                    Avatar Studio
                  </span>
                  <button
                    onClick={() => setShowCustomize(false)}
                    aria-label="Close customization panel"
                    className="p-1 rounded-lg text-serene-muted hover:text-serene-ink hover:bg-serene-mist"
                  >
                    <X size={14} />
                  </button>
                </div>

                {avatar.style === 'photoreal' && (
                  <div className="space-y-2">
                    <span className="text-xs font-medium text-serene-ink block">
                      Studio Lighting
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {STUDIO_MOODS.map((m) => (
                        <button
                          key={m.id}
                          data-testid={`mood-option-${m.id}`}
                          onClick={() => setMoodId(m.id)}
                          className={`flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs font-medium border transition-colors ${
                            moodId === m.id
                              ? 'border-brand-600 bg-brand-50 text-brand-800'
                              : 'border-serene-border text-serene-muted hover:text-serene-ink hover:bg-serene-mist'
                          }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/15"
                            style={{ backgroundColor: m.swatch }}
                          />
                          <span className="truncate">{m.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <label className="flex items-center justify-between gap-3 cursor-pointer select-none pt-1">
                  <div>
                    <span className="text-xs font-medium text-serene-ink block">
                      Meridian Beat Pulse
                    </span>
                    <span className="text-[11px] text-serene-muted">
                      Subtle ring on each tap
                    </span>
                  </div>
                  <input
                    type="checkbox"
                    checked={showGuideRing}
                    onChange={(e) => setShowGuideRing(e.target.checked)}
                    className="rounded border-serene-border text-brand-600 focus:ring-brand-500"
                  />
                </label>

                <div className="pt-2 border-t border-serene-border text-[11px] text-serene-muted leading-relaxed">
                  Add custom instructors anytime via <code className="text-serene-ink">avatars.ts</code> &amp; the talking-avatar builder pipeline.
                </div>
              </div>
            )}
          </div>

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
            {showCamera ? 'Hide Mirror' : 'Mirror'}
          </button>
        </div>
      </div>

      {/* Main Two-Zone Interactive Stage + Guided Deck */}
      <div className="grid lg:grid-cols-[minmax(0,450px)_minmax(0,1fr)] gap-6 items-start">
        {/* Instructor and optional camera mirror */}
        <div className="w-full max-w-[450px] mx-auto min-w-0 flex flex-col gap-4">
          <EFTInstructorStage
            avatar={avatar}
            studioMood={studioMood}
            showGuideRing={showGuideRing}
            restartSignal={restartSignal}
            currentStep={currentStep}
            stepIndex={currentStepIndex}
            isPlaying={isPlaying}
            isSpeaking={isSpeaking}
            isMuted={isMuted}
            speechLevel={speechLevel}
            playbackRate={currentPace.playbackRate}
            tapCount={tapCount}
            onTapBeat={handleTapBeat}
            onSyncedSpeechChange={handleSyncedSpeechChange}
          />

          {/* Optional Practice Camera Mirror Drawer */}
          {showCamera && (
            <div className="bg-white rounded-2xl border border-serene-border p-4">
              <div className="flex items-center justify-between mb-3">
                <div className="text-sm font-semibold text-serene-ink">
                  Mirror
                  <span className="mx-2 text-serene-border" aria-hidden="true">·</span>
                  <span className="font-normal text-serene-muted">
                    {cameraError
                      ? 'Unavailable'
                      : cameraMotionDetected
                        ? 'Tapping detected'
                        : 'Align with circle'}
                  </span>
                </div>
                <button
                  onClick={() => setShowCamera(false)}
                  aria-label="Close mirror"
                  className="p-2 rounded-lg text-serene-muted hover:text-serene-ink hover:bg-serene-mist transition-colors"
                >
                  <X size={16} />
                </button>
              </div>

              {cameraError ? (
                <p className="text-sm text-serene-muted py-2">{cameraError}</p>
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

        {/* Right Zone: Concise Guided Controls & Affirmation */}
        <div className="w-full min-w-0 bg-white rounded-3xl border border-serene-border p-6 flex flex-col justify-between gap-5">
          <div className="space-y-5">
            {/* Step Metadata & Concise Cue */}
            <div>
              <div className="flex items-center justify-between text-xs text-serene-muted mb-2">
                <span className="tabular-nums">
                  {currentStepIndex + 1} / {EFT_STEPS.length} · {currentStep.recommendedRounds} rounds × {currentStep.tapsPerRound} taps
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
              <p className="text-sm text-serene-muted mt-1.5">
                {currentStep.instruction}
              </p>
            </div>

            {/* Spoken Affirmation Card */}
            <div className="p-4 rounded-2xl bg-brand-50/80 border border-brand-100">
              <p className="font-display text-lg text-brand-900 leading-snug">
                “{currentStep.affirmation}”
              </p>
            </div>

            {/* Round Complete Banner */}
            {roundComplete && (
              <div className="p-4 rounded-2xl bg-brand-900 text-white flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <CheckCircle2 size={20} className="text-sky-300 shrink-0" />
                  <p className="text-sm font-semibold">Session complete</p>
                </div>
                <button
                  onClick={handleRestartRound}
                  className="px-3 py-2 text-xs font-semibold bg-white text-brand-900 rounded-lg hover:bg-brand-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Repeat
                </button>
              </div>
            )}

            {/* Primary Playback Controls — Single Compact Row */}
            <div className="flex items-center gap-2">
              <button
                onClick={handleTogglePlay}
                className="flex-1 min-w-0 min-h-[46px] px-4 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm transition-colors flex items-center justify-center gap-2 shadow-sm whitespace-nowrap"
              >
                {isPlaying ? (
                  <>
                    <Pause size={17} className="shrink-0" />
                    <span className="truncate">Pause</span>
                  </>
                ) : (
                  <>
                    <Play size={17} className="shrink-0" />
                    <span className="truncate">
                      {roundComplete ? 'Restart' : 'Start'}
                    </span>
                  </>
                )}
              </button>

              <button
                onClick={() => {
                  ensureUnlockedAudioContext();
                  if (avatar.hasSyncedAudio) {
                    setTapProgress({ stepId: currentStep.id, count: 0 });
                    setRestartSignal((n) => n + 1);
                    setIsPlaying(true);
                  } else {
                    void speakStep(currentStep);
                  }
                }}
                disabled={isMuted}
                title="Repeat voice guidance"
                aria-label="Repeat voice guidance"
                className="w-[46px] h-[46px] rounded-xl bg-serene-mist hover:bg-brand-100/70 text-brand-800 transition-colors flex items-center justify-center disabled:opacity-45 shrink-0"
              >
                <RotateCcw size={18} />
              </button>

              <button
                onClick={() => {
                  ensureUnlockedAudioContext();
                  setIsMuted((prev) => !prev);
                }}
                title={isMuted ? 'Unmute voice' : 'Mute voice'}
                aria-label={isMuted ? 'Unmute voice' : 'Mute voice'}
                className={`w-[46px] h-[46px] rounded-xl transition-colors flex items-center justify-center shrink-0 ${
                  isMuted
                    ? 'bg-brand-100 text-brand-900 hover:bg-brand-200/70'
                    : 'bg-serene-mist hover:bg-brand-100/70 text-brand-800'
                }`}
              >
                {isMuted ? <VolumeX size={18} /> : <Volume2 size={18} />}
              </button>
            </div>

            {/* Interactive 8-Point Grid */}
            <div className="pt-4 border-t border-serene-border">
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
              {currentStepIndex === EFT_STEPS.length - 1 ? 'Finish' : 'Next'}
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default EFTTapping;
