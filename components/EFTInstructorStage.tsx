import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, Loader2 } from 'lucide-react';
import { EFT_STEPS, EFTStep } from '../types';

interface EFTInstructorStageProps {
  currentStep: EFTStep;
  stepIndex: number;
  isPlaying: boolean;
  isSpeaking: boolean;
  isLoadingVoice: boolean;
  isMuted: boolean;
  speechLevel: number; // 0..1 live voice amplitude
  tapBpm: number;
  tapCount: number;
  onTapBeat?: () => void;
  onSelectStep: (index: number) => void;
}

interface HandPoseSpec {
  // Exact fingertip contact point in 440x490 SVG coordinates
  x: number;
  y: number;
  // Angle (deg) from fingertips -> wrist (0 = hand points straight left, +deg = wrist below-right of tips)
  handAngle: number;
  // Direction of gentle tap rebound (mostly wrist hinge + tiny cushioned lift)
  flexSign: number;
  // Upper arm and forearm lengths tuned for natural 2D perspective foreshortening
  upperArmLen: number;
  forearmLen: number;
  // Gentle outward arc when gliding between steps
  arcOutX: number;
}

const HAND_LENGTH = 44;

const STEP_HAND_POSES: Record<string, HandPoseSpec> = {
  'karate-chop': {
    x: 204,
    y: 406,
    handAngle: 6,
    flexSign: -1,
    upperArmLen: 92,
    forearmLen: 108,
    arcOutX: 18,
  },
  eyebrow: {
    x: 243,
    y: 174,
    handAngle: 48,
    flexSign: -1,
    upperArmLen: 82,
    forearmLen: 178,
    arcOutX: 28,
  },
  'side-eye': {
    x: 274,
    y: 193,
    handAngle: 52,
    flexSign: -1,
    upperArmLen: 82,
    forearmLen: 162,
    arcOutX: 24,
  },
  'under-eye': {
    x: 254,
    y: 214,
    handAngle: 44,
    flexSign: -1,
    upperArmLen: 82,
    forearmLen: 152,
    arcOutX: 26,
  },
  'under-nose': {
    x: 222,
    y: 237,
    handAngle: 34,
    flexSign: -1,
    upperArmLen: 86,
    forearmLen: 144,
    arcOutX: 30,
  },
  chin: {
    x: 222,
    y: 265,
    handAngle: 28,
    flexSign: -1,
    upperArmLen: 88,
    forearmLen: 132,
    arcOutX: 26,
  },
  collarbone: {
    x: 248,
    y: 344,
    handAngle: 34,
    flexSign: -1,
    upperArmLen: 94,
    forearmLen: 86,
    arcOutX: 22,
  },
  'top-head': {
    x: 226,
    y: 102,
    handAngle: 26,
    flexSign: 1,
    upperArmLen: 150,
    forearmLen: 148,
    arcOutX: 44,
  },
};

function solveTwoBoneIK(
  sx: number,
  sy: number,
  wx: number,
  wy: number,
  l1: number,
  l2: number,
  preferOuterSide: 'right' | 'left'
): { ex: number; ey: number } {
  const dx = wx - sx;
  const dy = wy - sy;
  const rawDist = Math.hypot(dx, dy);
  const minDist = Math.abs(l1 - l2) + 6;
  const maxDist = l1 + l2 - 3;
  const dist = Math.max(minDist, Math.min(maxDist, rawDist || 1));

  const cosAngle = (l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist);
  const clampedCos = Math.max(-1, Math.min(1, cosAngle));
  const angleFromBase = Math.acos(clampedCos);
  const baseAngle = Math.atan2(dy, dx);

  const a1 = baseAngle + angleFromBase;
  const a2 = baseAngle - angleFromBase;

  const c1 = { ex: sx + Math.cos(a1) * l1, ey: sy + Math.sin(a1) * l1 };
  const c2 = { ex: sx + Math.cos(a2) * l1, ey: sy + Math.sin(a2) * l1 };

  if (preferOuterSide === 'right') {
    return c1.ex >= c2.ex ? c1 : c2;
  }
  return c1.ex <= c2.ex ? c1 : c2;
}

// Smooth, guaranteed-convex tapered limb quad (always paired with rounded end-joint circles so no seam or cutout can ever occur)
function buildLimbBodyPath(
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number
): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;

  const p1x = x1 + nx * r1;
  const p1y = y1 + ny * r1;
  const p2x = x2 + nx * r2;
  const p2y = y2 + ny * r2;
  const p3x = x2 - nx * r2;
  const p3y = y2 - ny * r2;
  const p4x = x1 - nx * r1;
  const p4y = y1 - ny * r1;

  const mx = (x1 + x2) * 0.5;
  const my = (y1 + y2) * 0.5;
  const rMid = (r1 + r2) * 0.515;

  return [
    `M ${p1x.toFixed(1)} ${p1y.toFixed(1)}`,
    `Q ${(mx + nx * rMid).toFixed(1)} ${(my + ny * rMid).toFixed(1)} ${p2x.toFixed(1)} ${p2y.toFixed(1)}`,
    `L ${p3x.toFixed(1)} ${p3y.toFixed(1)}`,
    `Q ${(mx - nx * rMid).toFixed(1)} ${(my - ny * rMid).toFixed(1)} ${p4x.toFixed(1)} ${p4y.toFixed(1)}`,
    'Z',
  ].join(' ');
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

const EFTInstructorStage: React.FC<EFTInstructorStageProps> = ({
  currentStep,
  stepIndex,
  isPlaying,
  isSpeaking,
  isLoadingVoice,
  isMuted,
  speechLevel,
  tapBpm,
  tapCount,
  onTapBeat,
  onSelectStep,
}) => {
  const initialPose = STEP_HAND_POSES[currentStep.id] ?? STEP_HAND_POSES['karate-chop'];

  const [animState, setAnimState] = useState({
    x: initialPose.x,
    y: initialPose.y,
    handAngle: initialPose.handAngle,
    flexSign: initialPose.flexSign,
    upperArmLen: initialPose.upperArmLen,
    forearmLen: initialPose.forearmLen,
    tapContact: 1, // 1 = gently resting/tapping on point, 0 = softly lifted
    ripple: 0,
    breath: 0,
    headTilt: 0,
    leftHandRaised: currentStep.id === 'karate-chop' ? 1 : 0,
  });
  const [isBlinking, setIsBlinking] = useState(false);

  const transitionRef = useRef<{
    from: HandPoseSpec;
    to: HandPoseSpec;
    startTime: number;
    durationMs: number;
    leftFrom: number;
    leftTo: number;
  }>({
    from: initialPose,
    to: initialPose,
    startTime: performance.now(),
    durationMs: 1,
    leftFrom: currentStep.id === 'karate-chop' ? 1 : 0,
    leftTo: currentStep.id === 'karate-chop' ? 1 : 0,
  });

  const livePoseRef = useRef({
    pose: initialPose,
    leftHandRaised: currentStep.id === 'karate-chop' ? 1 : 0,
  });

  const onTapBeatRef = useRef(onTapBeat);
  onTapBeatRef.current = onTapBeat;

  // Smooth curved human transition when active meridian point changes
  useEffect(() => {
    const nextPose = STEP_HAND_POSES[currentStep.id] ?? STEP_HAND_POSES['karate-chop'];
    const now = performance.now();
    transitionRef.current = {
      from: { ...livePoseRef.current.pose },
      to: nextPose,
      startTime: now,
      durationMs: 560,
      leftFrom: livePoseRef.current.leftHandRaised,
      leftTo: currentStep.id === 'karate-chop' ? 1 : 0,
    };
  }, [currentStep.id]);

  // Natural calm blinking
  useEffect(() => {
    let blinkTimeout: number;
    const scheduleBlink = () => {
      const delay = 3400 + Math.random() * 2800;
      blinkTimeout = window.setTimeout(() => {
        setIsBlinking(true);
        window.setTimeout(() => {
          setIsBlinking(false);
          scheduleBlink();
        }, 145);
      }, delay);
    };
    scheduleBlink();
    return () => window.clearTimeout(blinkTimeout);
  }, []);

  // 60fps natural animation loop
  useEffect(() => {
    let rafId: number;
    let lastTime = performance.now();
    let cycleAccum = 0;
    let prevCycleFloor = -1;

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      const tr = transitionRef.current;
      const rawT = Math.min(1, (now - tr.startTime) / tr.durationMs);
      const t = easeInOutCubic(rawT);
      const isTransitioning = rawT < 0.92;

      const arcBump = Math.sin(t * Math.PI) * Math.max(tr.from.arcOutX, tr.to.arcOutX);
      const x = tr.from.x + (tr.to.x - tr.from.x) * t + arcBump;
      const y = tr.from.y + (tr.to.y - tr.from.y) * t - Math.sin(t * Math.PI) * 8;
      const handAngle = tr.from.handAngle + (tr.to.handAngle - tr.from.handAngle) * t;
      const upperArmLen = tr.from.upperArmLen + (tr.to.upperArmLen - tr.from.upperArmLen) * t;
      const forearmLen = tr.from.forearmLen + (tr.to.forearmLen - tr.from.forearmLen) * t;
      const leftHandRaised = tr.leftFrom + (tr.leftTo - tr.leftFrom) * t;

      livePoseRef.current = {
        pose: {
          x,
          y,
          handAngle,
          flexSign: tr.to.flexSign,
          upperArmLen,
          forearmLen,
          arcOutX: tr.to.arcOutX,
        },
        leftHandRaised,
      };

      const breath = Math.sin((now / 1000) * ((Math.PI * 2) / 5.4));
      const headTilt = Math.sin((now / 1000) * 0.68) * 1.1;

      let tapContact = 0.85;
      let ripple = 0;

      if (isPlaying && !isTransitioning) {
        const tapsPerSecond = tapBpm / 60;
        cycleAccum += dt * tapsPerSecond;
        const frac = cycleAccum % 1;
        const currentFloor = Math.floor(cycleAccum);

        // Smooth organic rhythmic tapping: soft tap contact peak at frac ~0.22, gentle lift in between
        tapContact = 0.5 + 0.5 * Math.cos((frac - 0.22) * Math.PI * 2);
        tapContact = Math.pow(tapContact, 1.35);
        ripple = frac;

        if (currentFloor > prevCycleFloor && frac >= 0.2) {
          prevCycleFloor = currentFloor;
          onTapBeatRef.current?.();
        }
      } else if (isTransitioning) {
        tapContact = 0.2;
        ripple = 0;
      }

      setAnimState({
        x,
        y,
        handAngle,
        flexSign: tr.to.flexSign,
        upperArmLen,
        forearmLen,
        tapContact,
        ripple,
        breath,
        headTilt,
        leftHandRaised,
      });

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, tapBpm]);

  const isKarateChop = currentStep.id === 'karate-chop';
  const breathY = animState.breath * 2.2;

  // Compute steady wrist anchor behind the target point so the arm stays completely calm & grounded
  const baseRad = (animState.handAngle * Math.PI) / 180;
  const anchorTipX = animState.x;
  const anchorTipY = animState.y + breathY;
  const wristX = anchorTipX + Math.cos(baseRad) * HAND_LENGTH;
  const wristY = anchorTipY + Math.sin(baseRad) * HAND_LENGTH;

  // Natural human tap happens cleanly at the WRIST and KNUCKLES (arm & elbow stay calm and steady!)
  // At tapContact = 1: fingers touch the exact meridian point (flex = 0 deg)
  // At tapContact = 0: wrist lifts softly ~6.5 deg and fingers flex ~5.5 deg away from the skin
  const liftAmount = 1 - animState.tapContact;
  const wristFlexDeg = liftAmount * 6.5 * animState.flexSign;
  const knuckleFlexDeg = liftAmount * 5.5 * animState.flexSign;

  // Right shoulder anchor
  const rightShoulderX = 292;
  const rightShoulderY = 346 + breathY;

  // Solve natural 2-bone IK for right elbow (always selects outer right elbow)
  const { ex: rightElbowX, ey: rightElbowY } = solveTwoBoneIK(
    rightShoulderX,
    rightShoulderY,
    wristX,
    wristY,
    animState.upperArmLen,
    animState.forearmLen,
    'right'
  );

  // Left arm IK: raises smoothly for Karate Chop or rests gently at side
  const leftShoulderX = 148;
  const leftShoulderY = 346 + breathY;
  const leftWristRestX = 114;
  const leftWristRestY = 474 + breathY;
  const leftWristActiveX = 158;
  const leftWristActiveY = 416 + breathY;
  const leftWristX = leftWristRestX + (leftWristActiveX - leftWristRestX) * animState.leftHandRaised;
  const leftWristY = leftWristRestY + (leftWristActiveY - leftWristRestY) * animState.leftHandRaised;

  const { ex: leftElbowX, ey: leftElbowY } = solveTwoBoneIK(
    leftShoulderX,
    leftShoulderY,
    leftWristX,
    leftWristY,
    92,
    92,
    'left'
  );

  // Forearm sleeve split (seamless overlap so bare forearm emerges cleanly out of sleeve cuff)
  const rightCuffX = rightElbowX + (wristX - rightElbowX) * 0.44;
  const rightCuffY = rightElbowY + (wristY - rightElbowY) * 0.44;
  const rightSkinStartX = rightElbowX + (wristX - rightElbowX) * 0.38;
  const rightSkinStartY = rightElbowY + (wristY - rightElbowY) * 0.38;

  const leftCuffX = leftElbowX + (leftWristX - leftElbowX) * 0.46;
  const leftCuffY = leftElbowY + (leftWristY - leftElbowY) * 0.46;
  const leftSkinStartX = leftElbowX + (leftWristX - leftElbowX) * 0.4;
  const leftSkinStartY = leftElbowY + (leftWristY - leftElbowY) * 0.4;

  // Seamless tapered limb shapes
  const rightUpperArmBody = buildLimbBodyPath(rightShoulderX, rightShoulderY, 19, rightElbowX, rightElbowY, 14.5);
  const rightForearmSleeveBody = buildLimbBodyPath(rightElbowX, rightElbowY, 14.5, rightCuffX, rightCuffY, 12.6);
  const rightForearmSkinBody = buildLimbBodyPath(rightSkinStartX, rightSkinStartY, 11.2, wristX, wristY, 8.2);

  const leftUpperArmBody = buildLimbBodyPath(leftShoulderX, leftShoulderY, 19, leftElbowX, leftElbowY, 14.5);
  const leftForearmSleeveBody = buildLimbBodyPath(leftElbowX, leftElbowY, 14.5, leftCuffX, leftCuffY, 12.6);
  const leftForearmSkinBody = buildLimbBodyPath(leftSkinStartX, leftSkinStartY, 11.0, leftWristX, leftWristY, 8.4);

  // Live mouth animation synchronized with real audio amplitude
  const effectiveSpeech = isSpeaking ? Math.max(0.16, Math.min(1, speechLevel)) : 0;
  const mouthOpenRy = 1.1 + effectiveSpeech * 4.8;

  const targetX = currentStep.instructorPoint.x;
  const targetY = currentStep.instructorPoint.y;
  const waveBars = [0.45, 0.82, 1.0, 0.72, 0.5];

  return (
    <div className="relative rounded-3xl overflow-hidden bg-[#0e2647] border border-brand-800/30 shadow-xl flex flex-col justify-between min-h-[540px] lg:min-h-[600px]">
      {/* Top Quiet Metadata Strip */}
      <div className="relative z-10 flex items-center justify-between px-6 pt-5 pb-2 text-brand-100/90">
        <div className="flex items-center gap-2 text-xs font-medium tracking-wide">
          <span>Live Instructor</span>
          <span aria-hidden="true" className="text-brand-300/60">·</span>
          <span className="tabular-nums">Point {stepIndex + 1} of {EFT_STEPS.length}</span>
        </div>

        <div className="flex items-center gap-2 text-xs font-medium text-brand-100">
          {isLoadingVoice ? (
            <span className="inline-flex items-center gap-1.5 text-brand-200">
              <Loader2 size={14} className="animate-spin" />
              Preparing voice
            </span>
          ) : isMuted ? (
            <span className="inline-flex items-center gap-1.5 text-brand-300/80">
              <VolumeX size={14} />
              Voice muted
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
              Voice ready
            </span>
          )}
        </div>
      </div>

      {/* Live Animated Instructor SVG Canvas */}
      <div className="relative flex-1 flex items-center justify-center px-2">
        <svg
          viewBox="0 0 440 490"
          className="w-full h-full max-w-[460px] max-h-[480px] select-none"
          role="img"
          aria-label={`Animated EFT tapping instructor demonstrating ${currentStep.name}`}
        >
          <defs>
            {/* Soft luminous serene white glow behind the instructor */}
            <radialGradient id="sereneWhiteAura" cx="50%" cy="44%" r="52%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.34" />
              <stop offset="32%" stopColor="#e8f4ff" stopOpacity="0.22" />
              <stop offset="64%" stopColor="#60a5fa" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#0e2647" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="crownWhiteHalo" cx="50%" cy="40%" r="32%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.4" />
              <stop offset="55%" stopColor="#dbeafe" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#0e2647" stopOpacity="0" />
            </radialGradient>
            <linearGradient id="bgBackdrop" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#12305a" />
              <stop offset="60%" stopColor="#0f284b" />
              <stop offset="100%" stopColor="#0a1c36" />
            </linearGradient>
            <linearGradient id="skinTone" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#f4d2ba" />
              <stop offset="100%" stopColor="#e2b494" />
            </linearGradient>
            <linearGradient id="skinHand" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#f5d5bf" />
              <stop offset="100%" stopColor="#e2b494" />
            </linearGradient>
            <linearGradient id="skinShadow" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#d9a585" />
              <stop offset="100%" stopColor="#c88f6d" />
            </linearGradient>
            <linearGradient id="hairGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#2c3b52" />
              <stop offset="100%" stopColor="#172336" />
            </linearGradient>
            <linearGradient id="tunicGrad" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#2a5ea8" />
              <stop offset="100%" stopColor="#193b6e" />
            </linearGradient>
            <linearGradient id="sleeveGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#26579c" />
              <stop offset="100%" stopColor="#173869" />
            </linearGradient>
            <radialGradient id="pointGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#ffffff" stopOpacity="0.95" />
              <stop offset="45%" stopColor="#7dd3fc" stopOpacity="0.55" />
              <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
            </radialGradient>
            {/* Delicate outer white rim glow wrapping the instructor silhouette */}
            <filter id="instructorWhiteGlow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="0" dy="0" stdDeviation="11" floodColor="#ffffff" floodOpacity="0.28" />
              <feDropShadow dx="0" dy="0" stdDeviation="3.5" floodColor="#e0f2fe" floodOpacity="0.24" />
            </filter>
            <filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
            <filter id="handSoftShadow" x="-20%" y="-20%" width="140%" height="140%">
              <feDropShadow dx="-1.5" dy="2.5" stdDeviation="2.5" floodColor="#071529" floodOpacity="0.22" />
            </filter>
          </defs>

          {/* Serene Blue Sanctuary Backdrop + Luminous Soft White Halo */}
          <rect x="0" y="0" width="440" height="490" fill="url(#bgBackdrop)" />
          <circle cx="220" cy="230" r={195 + animState.breath * 8} fill="url(#sereneWhiteAura)" />
          <circle cx="220" cy="196" r={126 + animState.breath * 6} fill="url(#crownWhiteHalo)" />
          <circle
            cx="220"
            cy="215"
            r={146 + animState.breath * 5}
            fill="none"
            stroke="#ffffff"
            strokeOpacity="0.14"
            strokeWidth="1.2"
          />
          <circle
            cx="220"
            cy="215"
            r={192 - animState.breath * 4}
            fill="none"
            stroke="#e0f2fe"
            strokeOpacity="0.09"
            strokeWidth="1"
          />

          {/* Speaking Soundwave Arcs beside face when instructor talks */}
          {isSpeaking && (
            <g opacity={0.35 + effectiveSpeech * 0.55}>
              <path
                d={`M 134 228 Q ${120 - effectiveSpeech * 8} 244 134 260`}
                fill="none"
                stroke="#e0f2fe"
                strokeWidth="2.2"
                strokeLinecap="round"
              />
              <path
                d={`M 121 218 Q ${102 - effectiveSpeech * 12} 244 121 270`}
                fill="none"
                stroke="#bae6fd"
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity="0.7"
              />
            </g>
          )}

          {/* Instructor Silhouette wrapped in gentle serene white outer glow */}
          <g filter="url(#instructorWhiteGlow)">
            {/* Torso, Neck & Head */}
            <g transform={`translate(0, ${breathY.toFixed(2)})`}>
              {/* Shoulders & Serene Blue Studio Tunic */}
              <path
                d="M 104 490 C 106 412 122 356 154 338 L 194 322 L 246 322 L 286 338 C 318 356 334 412 336 490 Z"
                fill="url(#tunicGrad)"
              />
              <path
                d="M 184 322 Q 220 364 256 322"
                fill="none"
                stroke="#93c5fd"
                strokeOpacity="0.35"
                strokeWidth="2"
              />
              <path
                d="M 186 320 Q 220 358 254 320 L 246 306 L 194 306 Z"
                fill="url(#skinTone)"
              />
              {/* Subtle collarbone contour lines */}
              <path
                d="M 186 340 Q 204 345 214 341 M 254 340 Q 236 345 226 341"
                fill="none"
                stroke="#c68e6c"
                strokeWidth="1.6"
                strokeLinecap="round"
                opacity="0.52"
              />

              {/* Neck */}
              <path d="M 200 272 L 200 326 Q 220 338 240 326 L 240 272 Z" fill="url(#skinTone)" />
              <path
                d="M 201 274 Q 220 294 239 274 L 239 290 Q 220 302 201 290 Z"
                fill="url(#skinShadow)"
                opacity="0.4"
              />

              {/* Head Group (subtle living micro-sway around neck pivot) */}
              <g transform={`rotate(${animState.headTilt.toFixed(2)}, 220, 290)`}>
                {/* Back Hair Silhouette */}
                <path
                  d="M 150 172 C 145 120 172 86 220 86 C 268 86 295 120 290 172 C 294 218 286 258 274 282 L 166 282 C 154 258 146 218 150 172 Z"
                  fill="url(#hairGrad)"
                />

                {/* Ears */}
                <ellipse cx="159" cy="204" rx="10" ry="17" fill="#e5b99b" />
                <ellipse cx="281" cy="204" rx="10" ry="17" fill="#e5b99b" />

                {/* Head & Face */}
                <path
                  d="M 162 178 C 162 126 186 102 220 102 C 254 102 278 126 278 178 C 278 232 254 278 220 282 C 186 278 162 232 162 178 Z"
                  fill="url(#skinTone)"
                />

                {/* Soft Hair Framing Forehead */}
                <path
                  d="M 157 178 C 156 122 182 92 220 92 C 258 92 284 122 283 178 C 277 148 262 132 238 126 C 212 120 182 132 165 162 Z"
                  fill="url(#hairGrad)"
                />

                {/* Soft Cheek Warmth */}
                <ellipse cx="187" cy="218" rx="14" ry="8" fill="#df9b86" opacity="0.22" />
                <ellipse cx="253" cy="218" rx="14" ry="8" fill="#df9b86" opacity="0.22" />

                {/* Eyebrows */}
                <path
                  d="M 180 176 Q 194 170 207 175"
                  fill="none"
                  stroke="#2a3647"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <path
                  d="M 233 175 Q 246 170 260 176"
                  fill="none"
                  stroke="#2a3647"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />

                {/* Calm Eyes */}
                {isBlinking ? (
                  <g stroke="#2a3647" strokeWidth="2.3" strokeLinecap="round" fill="none">
                    <path d="M 183 196 Q 194 202 205 196" />
                    <path d="M 235 196 Q 246 202 257 196" />
                  </g>
                ) : (
                  <g>
                    <ellipse cx="194" cy="195" rx="10" ry="6.2" fill="#ffffff" />
                    <circle cx="194" cy="195" r="4.3" fill="#233754" />
                    <circle cx="195.8" cy="193.5" r="1.4" fill="#ffffff" />
                    <path
                      d="M 183 194 Q 194 187 205 194"
                      fill="none"
                      stroke="#2a3647"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                    />

                    <ellipse cx="246" cy="195" rx="10" ry="6.2" fill="#ffffff" />
                    <circle cx="246" cy="195" r="4.3" fill="#233754" />
                    <circle cx="247.8" cy="193.5" r="1.4" fill="#ffffff" />
                    <path
                      d="M 235 194 Q 246 187 257 194"
                      fill="none"
                      stroke="#2a3647"
                      strokeWidth="2.1"
                      strokeLinecap="round"
                    />
                  </g>
                )}

                {/* Gentle Nose */}
                <path
                  d="M 220 194 Q 217 216 214 224 Q 220 228 226 224"
                  fill="none"
                  stroke="#c99374"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />

                {/* Speaking Mouth */}
                {isSpeaking ? (
                  <g>
                    <ellipse
                      cx="220"
                      cy="249"
                      rx={11.5 - effectiveSpeech * 1.4}
                      ry={mouthOpenRy}
                      fill="#8c484c"
                    />
                    <path
                      d={`M 207 248 Q 220 ${243 - effectiveSpeech * 1.4} 233 248`}
                      fill="none"
                      stroke="#b56c6d"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <path
                      d={`M 209 250 Q 220 ${252 + mouthOpenRy} 231 250`}
                      fill="none"
                      stroke="#b56c6d"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </g>
                ) : (
                  <path
                    d="M 206 247 Q 220 256 234 247"
                    fill="none"
                    stroke="#b0696b"
                    strokeWidth="2.5"
                    strokeLinecap="round"
                  />
                )}
              </g>
            </g>

            {/* Left Arm & Seamless Receiving Hand (for Karate Chop) */}
            <g>
              {/* Seamless convex forearm skin emerging from sleeve */}
              <path d={leftForearmSkinBody} fill="url(#skinTone)" />
              <circle cx={leftWristX} cy={leftWristY} r="8.4" fill="url(#skinTone)" />

              {/* Seamless sleeve upper arm + elbow + upper forearm */}
              <circle cx={leftShoulderX} cy={leftShoulderY} r="19" fill="url(#sleeveGrad)" />
              <path d={leftUpperArmBody} fill="url(#sleeveGrad)" />
              <circle cx={leftElbowX} cy={leftElbowY} r="14.5" fill="url(#sleeveGrad)" />
              <path d={leftForearmSleeveBody} fill="url(#sleeveGrad)" />
              <circle cx={leftCuffX} cy={leftCuffY} r="12.5" fill="url(#sleeveGrad)" />

              {/* Left Hand anchored smoothly at exact wrist (0, 0) */}
              <g
                transform={`translate(${leftWristX.toFixed(1)}, ${leftWristY.toFixed(1)}) rotate(${(-18 + (1 - animState.leftHandRaised) * 34).toFixed(1)})`}
                opacity={0.45 + animState.leftHandRaised * 0.55}
              >
                {/* Continuous wrist-to-palm-to-fingers silhouette */}
                <path
                  d="M -2 -8.2 C 8 -10 16 -13 24 -22 C 27 -25 32 -23 30 -18 C 28 -14 25 -10 27 -9 C 35 -10 47 -9 52 -5.5 C 55 -3.5 53 0 47 0.5 C 52 1.8 53 5.2 48 7 C 44 8.4 39 8.5 34 9.5 C 24 11.8 12 11.5 0 8.2 Z"
                  fill="url(#skinHand)"
                />
                {/* Soft subtle finger contour lines */}
                <path
                  d="M 30 -3.5 Q 41 -3.8 48 -3 M 31 2.2 Q 41 2.2 47 3.2"
                  fill="none"
                  stroke="#cf9a79"
                  strokeWidth="0.9"
                  strokeLinecap="round"
                  opacity="0.65"
                />
                {/* Soft highlight on fleshy outer edge for Karate Chop */}
                {isKarateChop && (
                  <path
                    d="M 14 10.6 Q 28 11.8 42 8.4"
                    fill="none"
                    stroke="#bae6fd"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    opacity="0.85"
                  />
                )}
              </g>
            </g>

            {/* Meridian Guide Points */}
            <g transform={`translate(0, ${breathY.toFixed(2)})`}>
              {EFT_STEPS.map((step, idx) => {
                const isActive = step.id === currentStep.id;
                if (step.id === 'karate-chop' && !isKarateChop) return null;
                return (
                  <g
                    key={step.id}
                    onClick={() => onSelectStep(idx)}
                    className="cursor-pointer"
                  >
                    {isActive && (
                      <>
                        {isPlaying && (
                          <circle
                            cx={step.instructorPoint.x}
                            cy={step.instructorPoint.y}
                            r={7 + animState.ripple * 26}
                            fill="none"
                            stroke="#e0f2fe"
                            strokeWidth={1.8 * (1 - animState.ripple)}
                            opacity={0.85 * (1 - animState.ripple)}
                          />
                        )}
                        <circle
                          cx={step.instructorPoint.x}
                          cy={step.instructorPoint.y}
                          r={11 + animState.tapContact * 3.5}
                          fill="url(#pointGlow)"
                          filter="url(#softGlow)"
                        />
                      </>
                    )}
                    <circle
                      cx={step.instructorPoint.x}
                      cy={step.instructorPoint.y}
                      r={isActive ? 4.8 : 2.8}
                      fill={isActive ? '#ffffff' : '#bae6fd'}
                      fillOpacity={isActive ? 1 : 0.4}
                      stroke={isActive ? '#0284c7' : 'none'}
                      strokeWidth={isActive ? 1.5 : 0}
                    />
                  </g>
                );
              })}
            </g>

            {/* Right Arm & Seamless Human Tapping Hand */}
            <g>
              {/* Bare lower forearm emerging smoothly from inside the sleeve cuff -> exact wrist */}
              <path d={rightForearmSkinBody} fill="url(#skinTone)" />
              <circle cx={wristX} cy={wristY} r="8.2" fill="url(#skinTone)" />

              {/* Seamless sleeve upper arm + elbow + upper forearm (no cutouts or gaps) */}
              <circle cx={rightShoulderX} cy={rightShoulderY} r="19" fill="url(#sleeveGrad)" />
              <path d={rightUpperArmBody} fill="url(#sleeveGrad)" />
              <circle cx={rightElbowX} cy={rightElbowY} r="14.5" fill="url(#sleeveGrad)" />
              <path d={rightForearmSleeveBody} fill="url(#sleeveGrad)" />
              <circle cx={rightCuffX} cy={rightCuffY} r="12.5" fill="url(#sleeveGrad)" />

              {/* Right Hand anchored directly at WRIST (0, 0) so wrist NEVER detaches or floats!
                  Fingertips reach (-44, 0) in local coords = exact meridian point */}
              <g
                transform={`translate(${wristX.toFixed(1)}, ${wristY.toFixed(1)}) rotate(${(animState.handAngle + wristFlexDeg).toFixed(1)})`}
                filter="url(#handSoftShadow)"
              >
                {/* Softly tucked ring & pinky side contour (cohesive inner shadow, no detached blobs) */}
                <path
                  d="M -7 7.5 C -14 11.2 -23 11.5 -26 8.5 C -28 6.5 -24 3.5 -16 3.5 Z"
                  fill="url(#skinShadow)"
                />

                {/* Seamless Wrist + Palm + Relaxed Tucked Thumb */}
                <path
                  d="M 2 -8.1 C -6 -9.4 -13 -11.5 -20 -10.8 C -25 -10.2 -27 -7.4 -22 -6.2 C -18 -5.2 -16 -5.4 -19 -4.8 L -20 7.6 C -13 9.2 -5 9.2 2 8.1 C 5.5 5 5.5 -5 2 -8.1 Z"
                  fill="url(#skinHand)"
                />

                {/* Subtle thumb crease */}
                <path
                  d="M -11 -6.8 Q -16 -7.2 -21 -6.5"
                  fill="none"
                  stroke="#cf9977"
                  strokeWidth="0.9"
                  strokeLinecap="round"
                  opacity="0.65"
                />

                {/* Natural Index & Middle Tapping Fingers pivoting gently at the knuckle (-19, 1) */}
                <g transform={`rotate(${knuckleFlexDeg.toFixed(1)}, -19, 1)`}>
                  {/* Middle finger (slightly longer, graceful soft curve) */}
                  <path
                    d="M -18 0.8 C -27 1 -36 1.8 -42.5 3.2 C -45.2 3.8 -45 6.8 -42 7.2 C -34.5 8 -25.5 7.4 -17.5 6.8 Z"
                    fill="url(#skinHand)"
                  />
                  {/* Index finger (resting gently alongside middle finger) */}
                  <path
                    d="M -18 -4.8 C -26.5 -4.8 -35.5 -3.6 -41.5 -1.8 C -44.2 -1 -44 2 -40.8 2.4 C -33.5 3.1 -25 2.4 -17.5 1.8 Z"
                    fill="url(#skinHand)"
                  />
                  {/* Delicate shadow line separating index and middle fingers */}
                  <path
                    d="M -20 1.4 Q -31 1.6 -40.5 2.4"
                    fill="none"
                    stroke="#cc9574"
                    strokeWidth="0.9"
                    strokeLinecap="round"
                    opacity="0.7"
                  />
                  {/* Subtle soft fingertip glow right at contact peak */}
                  {animState.tapContact > 0.78 && (
                    <circle
                      cx="-43"
                      cy="2"
                      r={3.2 + (animState.tapContact - 0.78) * 10}
                      fill="#ffffff"
                      opacity={(animState.tapContact - 0.78) * 2.6}
                    />
                  )}
                </g>
              </g>
            </g>
          </g>

          {/* Clean Target Point Callout */}
          <g transform={`translate(0, ${breathY.toFixed(2)})`} pointerEvents="none">
            <line
              x1={targetX}
              y1={targetY}
              x2={targetX < 220 ? targetX - 42 : targetX + 46}
              y2={targetY - 18}
              stroke="#e0f2fe"
              strokeWidth="1.2"
              strokeOpacity="0.65"
            />
            <text
              x={targetX < 220 ? targetX - 48 : targetX + 52}
              y={targetY - 14}
              textAnchor={targetX < 220 ? 'end' : 'start'}
              fill="#f0f9ff"
              fontSize="12"
              fontWeight="600"
              fontFamily="Plus Jakarta Sans, sans-serif"
            >
              {currentStep.shortName}
            </text>
          </g>
        </svg>
      </div>

      {/* Measured Scrim Footer Strip */}
      <div className="relative z-10 bg-gradient-to-t from-[#08172e] via-[#0a1d3a]/90 to-transparent px-6 pt-6 pb-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-sky-300/90 mb-1">
              {isPlaying ? 'Follow the instructor rhythm' : 'Press Start Guided Session to begin'}
            </p>
            <h3 className="font-display text-2xl font-medium text-white tracking-tight">
              {currentStep.name}
            </h3>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="text-xs text-brand-200/80">Tap rhythm</p>
              <p className="text-sm font-semibold text-white tabular-nums">
                {Math.min(tapCount, currentStep.recommendedTaps)} / {currentStep.recommendedTaps} taps
              </p>
            </div>
            <div className="flex items-center gap-1.5" aria-hidden="true">
              {Array.from({ length: currentStep.recommendedTaps }).map((_, i) => {
                const filled = i < tapCount;
                const active = i === tapCount - 1 && isPlaying;
                return (
                  <span
                    key={i}
                    className={`h-2 w-2 rounded-full transition-transform duration-150 ${
                      filled ? 'bg-sky-300' : 'bg-brand-700/80'
                    } ${active ? 'scale-125' : 'scale-100'}`}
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
