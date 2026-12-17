import { mkdirSync } from 'fs';
import path from 'path';
import { spawn } from 'child_process';
import { createRequire } from 'module';

const require = createRequire('/usr/local/share/bun-global/node_modules/playwright/package.json');
const { chromium } = require('playwright');

const OUTPUT_DIR = path.resolve('public/videos/eft');
mkdirSync(OUTPUT_DIR, { recursive: true });

const WIDTH = 660;
const HEIGHT = 736;
const FPS = 30;
const TOTAL_FRAMES = 72; // 2.40s seamless loop = 3 taps (0.80s each, contact peak at 0.40s, 1.20s, 2.00s)
const HAND_LENGTH = 44;

const STEPS = [
  {
    id: 'karate-chop',
    shortName: 'Karate Chop',
    point: { x: 185, y: 415 },
    pose: { x: 187, y: 415, handAngle: 12, flexSign: 1, upperArmLen: 94, forearmLen: 88 },
  },
  {
    id: 'eyebrow',
    shortName: 'Eyebrow',
    point: { x: 243, y: 173 },
    pose: { x: 243, y: 174, handAngle: 48, flexSign: -1, upperArmLen: 82, forearmLen: 178 },
  },
  {
    id: 'side-eye',
    shortName: 'Side of Eye',
    point: { x: 280, y: 192 },
    pose: { x: 274, y: 193, handAngle: 52, flexSign: -1, upperArmLen: 82, forearmLen: 162 },
  },
  {
    id: 'under-eye',
    shortName: 'Under Eye',
    point: { x: 256, y: 215 },
    pose: { x: 254, y: 214, handAngle: 44, flexSign: -1, upperArmLen: 82, forearmLen: 152 },
  },
  {
    id: 'under-nose',
    shortName: 'Under Nose',
    point: { x: 220, y: 237 },
    pose: { x: 222, y: 237, handAngle: 34, flexSign: -1, upperArmLen: 86, forearmLen: 144 },
  },
  {
    id: 'chin',
    shortName: 'Chin',
    point: { x: 220, y: 266 },
    pose: { x: 222, y: 265, handAngle: 28, flexSign: -1, upperArmLen: 88, forearmLen: 132 },
  },
  {
    id: 'collarbone',
    shortName: 'Collarbone',
    point: { x: 252, y: 344 },
    pose: { x: 248, y: 344, handAngle: 34, flexSign: -1, upperArmLen: 94, forearmLen: 86 },
  },
  {
    id: 'top-head',
    shortName: 'Top of Head',
    point: { x: 220, y: 100 },
    pose: { x: 226, y: 102, handAngle: 26, flexSign: 1, upperArmLen: 150, forearmLen: 148 },
  },
];

function solveTwoBoneIK(sx, sy, wx, wy, l1, l2, preferOuterSide) {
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

  return preferOuterSide === 'right'
    ? (c1.ex >= c2.ex ? c1 : c2)
    : (c1.ex <= c2.ex ? c1 : c2);
}

function buildLimbBodyPath(x1, y1, r1, x2, y2, r2) {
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

function renderFrameSvg(step, frameIndex) {
  const u = frameIndex / TOTAL_FRAMES; // 0..1 over 2.40s seamless cycle
  const breath = Math.sin(u * Math.PI * 2);
  const breathY = breath * 2.2;
  const headTilt = Math.sin(u * Math.PI * 2) * 0.85;
  const isBlinking = frameIndex >= 33 && frameIndex <= 36;

  // 3 identical taps per 72-frame loop -> peaks at frames 12, 36, 60 (t = 0.4s, 1.2s, 2.0s)
  const tapPhase = (u * 3) % 1;
  const rawContact = 0.5 - 0.5 * Math.cos(tapPhase * Math.PI * 2);
  const tapContact = Math.pow(rawContact, 1.45);
  const hasRipple = tapPhase >= 0.5;
  const ripple = hasRipple ? (tapPhase - 0.5) * 2 : 0;

  const isKarateChop = step.id === 'karate-chop';
  const leftHandRaised = isKarateChop ? 1 : 0;

  const liftAmount = 1 - tapContact;
  const karatePullBack = isKarateChop ? liftAmount * 10 : 0;

  const baseRad = (step.pose.handAngle * Math.PI) / 180;
  const anchorTipX = step.pose.x + Math.cos(baseRad) * karatePullBack;
  const anchorTipY = step.pose.y + breathY + Math.sin(baseRad) * karatePullBack;
  const wristX = anchorTipX + Math.cos(baseRad) * HAND_LENGTH;
  const wristY = anchorTipY + Math.sin(baseRad) * HAND_LENGTH;

  const wristFlexDeg = liftAmount * (isKarateChop ? 6.5 : 9.5) * step.pose.flexSign;
  const knuckleFlexDeg = liftAmount * (isKarateChop ? 5.5 : 7.5) * step.pose.flexSign;

  const rightShoulderX = 292;
  const rightShoulderY = 346 + breathY;
  const { ex: rightElbowX, ey: rightElbowY } = solveTwoBoneIK(
    rightShoulderX,
    rightShoulderY,
    wristX,
    wristY,
    step.pose.upperArmLen,
    step.pose.forearmLen,
    'right'
  );

  const leftShoulderX = 148;
  const leftShoulderY = 346 + breathY;
  const leftWristRestX = 114;
  const leftWristRestY = 474 + breathY;
  const leftWristActiveX = 166;
  const leftWristActiveY = 434 + breathY;
  const leftWristX = leftWristRestX + (leftWristActiveX - leftWristRestX) * leftHandRaised;
  const leftWristY = leftWristRestY + (leftWristActiveY - leftWristRestY) * leftHandRaised;

  const { ex: leftElbowX, ey: leftElbowY } = solveTwoBoneIK(
    leftShoulderX,
    leftShoulderY,
    leftWristX,
    leftWristY,
    92,
    92,
    'left'
  );

  const rightCuffX = rightElbowX + (wristX - rightElbowX) * 0.44;
  const rightCuffY = rightElbowY + (wristY - rightElbowY) * 0.44;
  const rightSkinStartX = rightElbowX + (wristX - rightElbowX) * 0.38;
  const rightSkinStartY = rightElbowY + (wristY - rightElbowY) * 0.38;

  const leftCuffX = leftElbowX + (leftWristX - leftElbowX) * 0.46;
  const leftCuffY = leftElbowY + (leftWristY - leftElbowY) * 0.46;
  const leftSkinStartX = leftElbowX + (leftWristX - leftElbowX) * 0.4;
  const leftSkinStartY = leftElbowY + (leftWristY - leftElbowY) * 0.4;

  const rightUpperArmBody = buildLimbBodyPath(rightShoulderX, rightShoulderY, 19, rightElbowX, rightElbowY, 14.5);
  const rightForearmSleeveBody = buildLimbBodyPath(rightElbowX, rightElbowY, 14.5, rightCuffX, rightCuffY, 12.6);
  const rightForearmSkinBody = buildLimbBodyPath(rightSkinStartX, rightSkinStartY, 11.2, wristX, wristY, 8.2);

  const leftUpperArmBody = buildLimbBodyPath(leftShoulderX, leftShoulderY, 19, leftElbowX, leftElbowY, 14.5);
  const leftForearmSleeveBody = buildLimbBodyPath(leftElbowX, leftElbowY, 14.5, leftCuffX, leftCuffY, 12.6);
  const leftForearmSkinBody = buildLimbBodyPath(leftSkinStartX, leftSkinStartY, 11.0, leftWristX, leftWristY, 8.4);

  const pointsMarkup = STEPS.map((pt) => {
    const isActive = pt.id === step.id;
    if (pt.id === 'karate-chop' && !isKarateChop) return '';
    return `
      <g>
        ${
          isActive && hasRipple
            ? `<circle cx="${pt.point.x}" cy="${pt.point.y}" r="${(6 + ripple * 28).toFixed(1)}" fill="none" stroke="#e0f2fe" stroke-width="${(2 * (1 - ripple)).toFixed(2)}" opacity="${(0.9 * (1 - ripple)).toFixed(2)}" />`
            : ''
        }
        ${
          isActive
            ? `<circle cx="${pt.point.x}" cy="${pt.point.y}" r="${(11 + tapContact * 3.5).toFixed(1)}" fill="url(#pointGlow)" filter="url(#softGlow)" />`
            : ''
        }
        <circle cx="${pt.point.x}" cy="${pt.point.y}" r="${isActive ? 4.8 : 2.6}" fill="${isActive ? '#ffffff' : '#bae6fd'}" fill-opacity="${isActive ? 1 : 0.36}" stroke="${isActive ? '#0284c7' : 'none'}" stroke-width="${isActive ? 1.5 : 0}" />
      </g>
    `;
  }).join('');

  const targetX = step.point.x;
  const targetY = step.point.y;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 490" width="${WIDTH}" height="${HEIGHT}">
    <defs>
      <radialGradient id="sereneWhiteAura" cx="50%" cy="44%" r="52%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.34" />
        <stop offset="32%" stop-color="#e8f4ff" stop-opacity="0.22" />
        <stop offset="64%" stop-color="#60a5fa" stop-opacity="0.1" />
        <stop offset="100%" stop-color="#0e2647" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="crownWhiteHalo" cx="50%" cy="40%" r="32%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.4" />
        <stop offset="55%" stop-color="#dbeafe" stop-opacity="0.12" />
        <stop offset="100%" stop-color="#0e2647" stop-opacity="0" />
      </radialGradient>
      <linearGradient id="bgBackdrop" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#12305a" />
        <stop offset="60%" stop-color="#0f284b" />
        <stop offset="100%" stop-color="#0a1c36" />
      </linearGradient>
      <linearGradient id="skinTone" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#f4d2ba" />
        <stop offset="100%" stop-color="#e2b494" />
      </linearGradient>
      <linearGradient id="skinHand" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#f5d5bf" />
        <stop offset="100%" stop-color="#e2b494" />
      </linearGradient>
      <linearGradient id="skinShadow" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#d9a585" />
        <stop offset="100%" stop-color="#c88f6d" />
      </linearGradient>
      <linearGradient id="hairGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#2c3b52" />
        <stop offset="100%" stop-color="#172336" />
      </linearGradient>
      <linearGradient id="tunicGrad" x1="0%" y1="0%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#2a5ea8" />
        <stop offset="100%" stop-color="#193b6e" />
      </linearGradient>
      <linearGradient id="sleeveGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#26579c" />
        <stop offset="100%" stop-color="#173869" />
      </linearGradient>
      <radialGradient id="pointGlow" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.95" />
        <stop offset="45%" stop-color="#7dd3fc" stop-opacity="0.55" />
        <stop offset="100%" stop-color="#38bdf8" stop-opacity="0" />
      </radialGradient>
      <filter id="instructorWhiteGlow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="0" dy="0" stdDeviation="11" flood-color="#ffffff" flood-opacity="0.28" />
        <feDropShadow dx="0" dy="0" stdDeviation="3.5" flood-color="#e0f2fe" flood-opacity="0.24" />
      </filter>
      <filter id="softGlow" x="-30%" y="-30%" width="160%" height="160%">
        <feGaussianBlur stdDeviation="4" result="blur" />
        <feMerge>
          <feMergeNode in="blur" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
      <filter id="handSoftShadow" x="-20%" y="-20%" width="140%" height="140%">
        <feDropShadow dx="-1.5" dy="2.5" stdDeviation="2.5" flood-color="#071529" flood-opacity="0.22" />
      </filter>
    </defs>

    <rect x="0" y="0" width="440" height="490" fill="url(#bgBackdrop)" />
    <circle cx="220" cy="230" r="${(195 + breath * 8).toFixed(1)}" fill="url(#sereneWhiteAura)" />
    <circle cx="220" cy="196" r="${(126 + breath * 6).toFixed(1)}" fill="url(#crownWhiteHalo)" />
    <circle cx="220" cy="215" r="${(146 + breath * 5).toFixed(1)}" fill="none" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1.2" />
    <circle cx="220" cy="215" r="${(192 - breath * 4).toFixed(1)}" fill="none" stroke="#e0f2fe" stroke-opacity="0.09" stroke-width="1" />

    <g filter="url(#instructorWhiteGlow)">
      <g transform="translate(0, ${breathY.toFixed(2)})">
        <path d="M 104 490 C 106 412 122 356 154 338 L 194 322 L 246 322 L 286 338 C 318 356 334 412 336 490 Z" fill="url(#tunicGrad)" />
        <path d="M 184 322 Q 220 364 256 322" fill="none" stroke="#93c5fd" stroke-opacity="0.35" stroke-width="2" />
        <path d="M 186 320 Q 220 358 254 320 L 246 306 L 194 306 Z" fill="url(#skinTone)" />
        <path d="M 186 340 Q 204 345 214 341 M 254 340 Q 236 345 226 341" fill="none" stroke="#c68e6c" stroke-width="1.6" stroke-linecap="round" opacity="0.52" />

        <path d="M 200 272 L 200 326 Q 220 338 240 326 L 240 272 Z" fill="url(#skinTone)" />
        <path d="M 201 274 Q 220 294 239 274 L 239 290 Q 220 302 201 290 Z" fill="url(#skinShadow)" opacity="0.4" />

        <g transform="rotate(${headTilt.toFixed(2)}, 220, 290)">
          <path d="M 150 172 C 145 120 172 86 220 86 C 268 86 295 120 290 172 C 294 218 286 258 274 282 L 166 282 C 154 258 146 218 150 172 Z" fill="url(#hairGrad)" />
          <ellipse cx="159" cy="204" rx="10" ry="17" fill="#e5b99b" />
          <ellipse cx="281" cy="204" rx="10" ry="17" fill="#e5b99b" />
          <path d="M 162 178 C 162 126 186 102 220 102 C 254 102 278 126 278 178 C 278 232 254 278 220 282 C 186 278 162 232 162 178 Z" fill="url(#skinTone)" />
          <path d="M 157 178 C 156 122 182 92 220 92 C 258 92 284 122 283 178 C 277 148 262 132 238 126 C 212 120 182 132 165 162 Z" fill="url(#hairGrad)" />
          <ellipse cx="187" cy="218" rx="14" ry="8" fill="#df9b86" opacity="0.22" />
          <ellipse cx="253" cy="218" rx="14" ry="8" fill="#df9b86" opacity="0.22" />
          <path d="M 180 176 Q 194 170 207 175" fill="none" stroke="#2a3647" stroke-width="2.8" stroke-linecap="round" />
          <path d="M 233 175 Q 246 170 260 176" fill="none" stroke="#2a3647" stroke-width="2.8" stroke-linecap="round" />

          ${
            isBlinking
              ? `<g stroke="#2a3647" stroke-width="2.3" stroke-linecap="round" fill="none">
                   <path d="M 183 196 Q 194 202 205 196" />
                   <path d="M 235 196 Q 246 202 257 196" />
                 </g>`
              : `<g>
                   <ellipse cx="194" cy="195" rx="10" ry="6.2" fill="#ffffff" />
                   <circle cx="194" cy="195" r="4.3" fill="#233754" />
                   <circle cx="195.8" cy="193.5" r="1.4" fill="#ffffff" />
                   <path d="M 183 194 Q 194 187 205 194" fill="none" stroke="#2a3647" stroke-width="2.1" stroke-linecap="round" />
                   <ellipse cx="246" cy="195" rx="10" ry="6.2" fill="#ffffff" />
                   <circle cx="246" cy="195" r="4.3" fill="#233754" />
                   <circle cx="247.8" cy="193.5" r="1.4" fill="#ffffff" />
                   <path d="M 235 194 Q 246 187 257 194" fill="none" stroke="#2a3647" stroke-width="2.1" stroke-linecap="round" />
                 </g>`
          }

          <path d="M 220 194 Q 217 216 214 224 Q 220 228 226 224" fill="none" stroke="#c99374" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
          <path d="M 206 247 Q 220 256 234 247" fill="none" stroke="#b0696b" stroke-width="2.5" stroke-linecap="round" />
        </g>
      </g>

      <g>
        <path d="${leftForearmSkinBody}" fill="url(#skinTone)" />
        <circle cx="${leftWristX.toFixed(1)}" cy="${leftWristY.toFixed(1)}" r="8.4" fill="url(#skinTone)" />
        <circle cx="${leftShoulderX}" cy="${leftShoulderY.toFixed(1)}" r="19" fill="url(#sleeveGrad)" />
        <path d="${leftUpperArmBody}" fill="url(#sleeveGrad)" />
        <circle cx="${leftElbowX.toFixed(1)}" cy="${leftElbowY.toFixed(1)}" r="14.5" fill="url(#sleeveGrad)" />
        <path d="${leftForearmSleeveBody}" fill="url(#sleeveGrad)" />
        <circle cx="${leftCuffX.toFixed(1)}" cy="${leftCuffY.toFixed(1)}" r="12.5" fill="url(#sleeveGrad)" />

        <g transform="translate(${leftWristX.toFixed(1)}, ${leftWristY.toFixed(1)}) rotate(${(-78 + (1 - leftHandRaised) * 150).toFixed(1)})" opacity="${(0.45 + leftHandRaised * 0.55).toFixed(2)}">
          <path d="M -2 -8.2 C 7 -9.5 14 -13.5 20 -20.5 C 23 -23.5 27.5 -21.5 26 -17 C 24 -12.5 22 -9.5 27 -9.2 L 50 -9.2 C 53.5 -9.2 54 -5.4 50.5 -5 L 55.5 -4.6 C 59 -4.4 59 -0.2 55.2 -0.2 L 52.5 0.4 C 56 0.8 55.8 4.8 52 4.8 L 45.5 5.4 C 48.5 5.8 48.2 9.4 44.5 9.4 L 31.5 10.8 C 25 14.8 14.5 15.2 5 11.2 C 2 9.8 -1 8.8 -2 8.2 Z" fill="url(#skinHand)" />
          <path d="M 29 -5.2 L 49.5 -5.1 M 30 -0.2 L 52.5 -0.1 M 30 4.8 L 46.5 5.0 M 14 -2 Q 21 2 24 8.5" fill="none" stroke="#cf9a79" stroke-width="0.9" stroke-linecap="round" opacity="0.65" />
          <path d="M 8 11.2 C 16 14.2 24 14.2 30.5 10.6" fill="none" stroke="#d9a484" stroke-width="2" stroke-linecap="round" opacity="0.55" />
          ${
            isKarateChop
              ? `<path d="M 9 11.8 C 16.5 15 24 14.8 30.5 11.2" fill="none" stroke="#bae6fd" stroke-width="2.4" stroke-linecap="round" opacity="${(0.6 + tapContact * 0.35).toFixed(2)}" />`
              : ''
          }
        </g>
      </g>

      <g transform="translate(0, ${breathY.toFixed(2)})">
        ${pointsMarkup}
      </g>

      <g>
        <path d="${rightForearmSkinBody}" fill="url(#skinTone)" />
        <circle cx="${wristX.toFixed(1)}" cy="${wristY.toFixed(1)}" r="8.2" fill="url(#skinTone)" />
        <circle cx="${rightShoulderX}" cy="${rightShoulderY.toFixed(1)}" r="19" fill="url(#sleeveGrad)" />
        <path d="${rightUpperArmBody}" fill="url(#sleeveGrad)" />
        <circle cx="${rightElbowX.toFixed(1)}" cy="${rightElbowY.toFixed(1)}" r="14.5" fill="url(#sleeveGrad)" />
        <path d="${rightForearmSleeveBody}" fill="url(#sleeveGrad)" />
        <circle cx="${rightCuffX.toFixed(1)}" cy="${rightCuffY.toFixed(1)}" r="12.5" fill="url(#sleeveGrad)" />

        <g transform="translate(${wristX.toFixed(1)}, ${wristY.toFixed(1)}) rotate(${(step.pose.handAngle + wristFlexDeg).toFixed(1)})" filter="url(#handSoftShadow)">
          <path d="M -7 7.5 C -14 11.2 -23 11.5 -26 8.5 C -28 6.5 -24 3.5 -16 3.5 Z" fill="url(#skinShadow)" />
          <path d="M 2 -8.1 C -6 -9.4 -13 -11.5 -20 -10.8 C -25 -10.2 -27 -7.4 -22 -6.2 C -18 -5.2 -16 -5.4 -19 -4.8 L -20 7.6 C -13 9.2 -5 9.2 2 8.1 C 5.5 5 5.5 -5 2 -8.1 Z" fill="url(#skinHand)" />
          <path d="M -11 -6.8 Q -16 -7.2 -21 -6.5" fill="none" stroke="#cf9977" stroke-width="0.9" stroke-linecap="round" opacity="0.65" />
          <g transform="rotate(${knuckleFlexDeg.toFixed(1)}, -19, 1)">
            <path d="M -18 0.8 C -27 1 -36 1.8 -42.5 3.2 C -45.2 3.8 -45 6.8 -42 7.2 C -34.5 8 -25.5 7.4 -17.5 6.8 Z" fill="url(#skinHand)" />
            <path d="M -18 -4.8 C -26.5 -4.8 -35.5 -3.6 -41.5 -1.8 C -44.2 -1 -44 2 -40.8 2.4 C -33.5 3.1 -25 2.4 -17.5 1.8 Z" fill="url(#skinHand)" />
            <path d="M -20 1.4 Q -31 1.6 -40.5 2.4" fill="none" stroke="#cc9574" stroke-width="0.9" stroke-linecap="round" opacity="0.7" />
            ${
              tapContact > 0.78
                ? `<circle cx="-43" cy="2" r="${(3.2 + (tapContact - 0.78) * 10).toFixed(1)}" fill="#ffffff" opacity="${((tapContact - 0.78) * 2.6).toFixed(2)}" />`
                : ''
            }
          </g>
        </g>
      </g>
    </g>

    <g transform="translate(0, ${breathY.toFixed(2)})">
      <line x1="${targetX}" y1="${targetY}" x2="${targetX < 220 ? targetX - 40 : targetX + 44}" y2="${targetY - 18}" stroke="#e0f2fe" stroke-width="1.2" stroke-opacity="0.65" />
      <text x="${targetX < 220 ? targetX - 46 : targetX + 50}" y="${targetY - 14}" text-anchor="${targetX < 220 ? 'end' : 'start'}" fill="#f0f9ff" font-size="12" font-weight="600" font-family="sans-serif">${step.shortName}</text>
    </g>
  </svg>`;
}

function encodePngPipeToMp4(outPath) {
  return spawn(
    'ffmpeg',
    [
      '-y',
      '-f', 'image2pipe',
      '-vcodec', 'png',
      '-framerate', String(FPS),
      '-i', '-',
      '-an',
      '-c:v', 'libx264',
      '-pix_fmt', 'yuv420p',
      '-profile:v', 'high',
      '-preset', 'medium',
      '-crf', '18',
      '-movflags', '+faststart',
      outPath,
    ],
    { stdio: ['pipe', 'ignore', 'pipe'] }
  );
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: WIDTH, height: HEIGHT },
    deviceScaleFactor: 1,
  });

  await page.setContent(`
    <!doctype html>
    <html>
      <body style="margin:0;padding:0;overflow:hidden;background:#0a1c36;">
        <div id="root" style="width:${WIDTH}px;height:${HEIGHT}px;"></div>
      </body>
    </html>
  `);

  const root = page.locator('#root');
  const sampleFrames = [];

  for (const step of STEPS) {
    const outPath = path.join(OUTPUT_DIR, `${step.id}.mp4`);
    const ff = encodePngPipeToMp4(outPath);
    let ffErr = '';
    ff.stderr.on('data', (d) => { ffErr += d.toString(); });

    const done = new Promise((resolve, reject) => {
      ff.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`ffmpeg exited with ${code} for ${step.id}: ${ffErr}`));
      });
    });

    for (let f = 0; f < TOTAL_FRAMES; f++) {
      const svg = renderFrameSvg(step, f);
      await page.evaluate((markup) => {
        document.getElementById('root').innerHTML = markup;
      }, svg);
      const pngBuffer = await root.screenshot({ type: 'png' });
      if (f === 12) {
        // Save peak-contact frame for contact sheet inspection
        sampleFrames.push({ id: step.id, dataUrl: `data:image/png;base64,${pngBuffer.toString('base64')}` });
      }
      if (!ff.stdin.write(pngBuffer)) {
        await new Promise((r) => ff.stdin.once('drain', r));
      }
    }

    ff.stdin.end();
    await done;
    console.log(`Rendered ${outPath}`);
  }

  // Render a 4x2 contact sheet at peak contact (frame 12) to visually inspect all 8 poses
  await page.setViewportSize({ width: 1320, height: 736 });
  await page.setContent(`
    <!doctype html>
    <html>
      <body style="margin:0;padding:0;background:#08172e;display:grid;grid-template-columns:repeat(4,330px);grid-template-rows:repeat(2,368px);">
        ${sampleFrames.map((s) => `<img src="${s.dataUrl}" style="width:330px;height:368px;display:block;" />`).join('')}
      </body>
    </html>
  `);
  await page.screenshot({ path: '/tmp/eft_contact_sheet.png' });

  await browser.close();
  console.log('All 8 silent EFT videos + /tmp/eft_contact_sheet.png rendered successfully.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
