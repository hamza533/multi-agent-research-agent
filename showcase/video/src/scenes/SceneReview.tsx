// "A reviewer agent fact-checks every claim, and sends weak spots back for another pass."
// spotlight-hero-card (demos/opening/spotlight-hero-card/SpotlightHeroCard.tsx, as adapted in the
// invoice film) on the real claim the reviewer would not fully accept: "Partially supported",
// with its note on what the sources do and don't say. Kept from the card: roving spotlight
// (waypoints, pool 620->420->360, lock pulse +6 %), a 16 f push to a LEFT-side view (rotY 34,
// rotX 8, rotZ 2, persp 1200), rise with overshoot bezier(0.2,1.25,0.3,1), sin bob, two beam laps
// (here amber = the app's "partial" colour), vacated slot outline, reseat with a 0.997 press.
// Story beat added: the camera then settles on the run's "Reviewer loop 1 / 2 — Revised after
// reviewer" card and a pen traces it (draw-svg-trace grammar, 22 f, one pass).
import React from 'react';
import { AbsoluteFill, Easing, Img, staticFile, useCurrentFrame } from 'remotion';
import { PageCam, type CamKey } from '../lib/PageCam';
import { ip } from '../lib/motion';
import layout from '../layout.json';
import { C } from '../theme';

const L = layout.claimsPartial;
const CARD = L.claims[0];
const MCX = CARD.x + CARD.w / 2;
const MCY = CARD.y + CARD.h / 2;
// "Reviewer loop" stat card, measured on the capture (same page, top row)
const LOOP = { x: 1403, y: 226, w: 305, h: 108 };
const RADIUS = 12;
const LOCK = 24;
const RISE = LOCK + 16;
export const REVIEW_CUES = { rise: RISE, reseat: 112, land: 130, settle: 164, trace: 168 } as const;

const PUSH_EASE = Easing.bezier(0.35, 0, 0.2, 1);
const POP_EASE = Easing.bezier(0.2, 1.25, 0.3, 1);
const RESEAT_EASE = Easing.bezier(0.4, 0, 0.3, 1.05);

const START = { cx: 1300, cy: 620, zoom: 1.2 };
const LX = ((960 + (MCX - START.cx) * START.zoom) / 1920) * 100;
const LY = ((540 + (MCY - START.cy) * START.zoom) / 1080) * 100;

export const SceneReview: React.FC = () => {
  const frame = useCurrentFrame();
  const { reseat: RESEAT, land: LAND, settle: SETTLE, trace: TRACE } = REVIEW_CUES;
  const side = { cx: MCX - 24, cy: MCY, zoom: 2.3, rotX: 8, rotY: 34, rotZ: 2, persp: 1200 };
  const flat = { rotX: 0, rotY: 0, rotZ: 0, persp: 1200 };
  const cam: CamKey[] = [
    { frame: 0, ...START, ...flat },
    { frame: LOCK, ...START, ...flat },
    { frame: RISE, ...side },
    { frame: LAND + 6, ...side },
    { frame: SETTLE, cx: 1330, cy: 430, zoom: 1.5, ...flat },
    { frame: SETTLE + 200, cx: 1340, cy: 430, zoom: 1.55, ...flat },
  ];

  const spotEase = Easing.bezier(0.4, 0, 0.3, 1);
  const wp = [2, 8, 16, LOCK - 4, RISE];
  const spotX = ip(frame, wp, [30, 30, 46, LX, 50], spotEase);
  const spotY = ip(frame, wp, [40, 40, 66, LY, 50], spotEase);
  const spotOn = ip(frame, [0, 6], [0, 1]) * ip(frame, [LAND, LAND + 14], [1, 0]);
  const poolBase = ip(frame, [LOCK - 10, LOCK, RISE], [620, 420, 360], spotEase);
  const poolPulse = ip(frame, [LOCK, LOCK + 4, LOCK + 9], [0, 0.06, 0]);
  const poolRx = poolBase * (1 + poolPulse);
  const poolRy = poolBase * 0.8 * (1 + poolPulse);
  const vignette = ip(frame, [LOCK - 10, LOCK, RISE], [0.06, 0.14, 0.18]);

  const rise = ip(frame, [RISE, RISE + 10], [0, 1], POP_EASE);
  const reseat = ip(frame, [RESEAT, LAND], [0, 1], RESEAT_EASE);
  const lift = rise * (1 - reseat);
  const bob = Math.sin(((frame - RISE - 10) / 40) * Math.PI * 2) * 4 * lift;
  const z = 110 * lift + bob;
  const landed = frame >= LAND;
  const press = ip(frame, [LAND - 4, LAND - 1, LAND], [1, 0.997, 1]);
  const shadow = `0 ${8 * lift}px ${10 + 12 * lift}px rgba(15,23,42,${0.18 * lift}), 0 ${46 * lift}px ${90 * lift}px rgba(15,23,42,${0.22 * lift})`;
  const slotVis = Math.min(1, rise * 2) * (1 - reseat);
  const landPulse = ip(frame, [LAND - 4, LAND, LAND + 4], [0, 1, 0]);
  const slotEdge = Math.min(1, 0.4 * (1 - reseat)) + landPulse * 0.6;

  const b1 = RISE + 12;
  const b2 = RISE + 32;
  const beam1Prog = ip(frame, [b1, b1 + 14], [0, 1]);
  const beam1On = frame >= b1 - 1 && frame <= b1 + 15;
  const beam2Prog = ip(frame, [b2, b2 + 20], [0, 1], Easing.bezier(0.4, 0, 0.4, 1));
  const beam2On = frame >= b2 - 1 && frame <= b2 + 21;
  const beamTrail = ip(frame, [b2 + 20, b2 + 32], [0.35, 0]);
  const bw = CARD.w + 6;
  const bh = CARD.h + 6;

  const trace = ip(frame, [TRACE, TRACE + 22], [0, 1], Easing.bezier(0.45, 0, 0.25, 1));
  const tw = LOOP.w + 16;
  const th = LOOP.h + 16;

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      <PageCam src="textures/claims-partial.png" pageH={L.pageH} keys={cam} ease={PUSH_EASE}>
        <div style={{ transformStyle: 'preserve-3d' }}>
          {rise > 0.02 && !landed ? (
            <div
              style={{
                position: 'absolute',
                left: CARD.x - 4,
                top: CARD.y - 4,
                width: CARD.w + 8,
                height: CARD.h + 8,
                background: '#fff',
                borderRadius: RADIUS + 4,
                opacity: Math.min(1, rise * 2),
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  inset: 4,
                  borderRadius: RADIUS,
                  border: `1.5px dashed ${C.partialLine}`,
                  opacity: slotVis > 0.02 ? slotEdge : 0,
                }}
              />
            </div>
          ) : null}
          <div
            style={{
              position: 'absolute',
              left: CARD.x,
              top: CARD.y,
              width: CARD.w,
              height: CARD.h,
              transform: `translateZ(${z}px) scale(${press})`,
              transformOrigin: 'center center',
              transformStyle: 'preserve-3d',
              opacity: rise > 0.001 && !landed ? 1 : 0,
            }}
          >
            <div style={{ position: 'absolute', inset: 0, borderRadius: RADIUS, overflow: 'hidden', background: '#fff', boxShadow: landed ? 'none' : shadow }}>
              <Img src={staticFile('textures/claim-partial-4x.png')} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', display: 'block' }} />
              <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(160deg, rgba(255,255,255,0.4), transparent 40%)', opacity: lift }} />
            </div>
            {(beam1On || beam2On) && lift > 0.4 ? (
              <svg
                width={bw}
                height={bh}
                viewBox={`0 0 ${bw} ${bh}`}
                style={{
                  position: 'absolute',
                  left: -3,
                  top: -3,
                  overflow: 'visible',
                  opacity: beam1On ? 1 : 0.62,
                  filter: `drop-shadow(0 0 5px ${C.partialLine}) drop-shadow(0 0 14px rgba(253,230,138,0.6))`,
                }}
              >
                <rect x={2} y={2} width={bw - 4} height={bh - 4} rx={RADIUS} fill="none" stroke={C.partialLine}
                  strokeWidth={beam1On ? 5 : 3.5} strokeLinecap="round" pathLength={1} strokeDasharray="0.14 1"
                  strokeDashoffset={-(beam1On ? beam1Prog : beam2Prog)} />
                <rect x={2} y={2} width={bw - 4} height={bh - 4} rx={RADIUS} fill="none" stroke="rgba(255,251,235,0.98)"
                  strokeWidth={beam1On ? 2.5 : 1.75} strokeLinecap="round" pathLength={1} strokeDasharray="0.14 1"
                  strokeDashoffset={-(beam1On ? beam1Prog : beam2Prog)} />
              </svg>
            ) : null}
            {beamTrail > 0.01 ? (
              <div style={{ position: 'absolute', inset: -3, borderRadius: RADIUS + 3, border: `1.5px solid ${C.partialLine}`, opacity: beamTrail }} />
            ) : null}
          </div>
        </div>
        {trace > 0 ? (
          <svg width={tw} height={th} viewBox={`0 0 ${tw} ${th}`} style={{ position: 'absolute', left: LOOP.x - 8, top: LOOP.y - 8, overflow: 'visible' }}>
            <rect x={1.5} y={1.5} width={tw - 3} height={th - 3} rx={16} fill="none" stroke={C.secondary} strokeWidth={3}
              strokeLinecap="round" pathLength={1} strokeDasharray={`${trace} 1`} />
          </svg>
        ) : null}
      </PageCam>
      <AbsoluteFill
        style={{
          background: `radial-gradient(${poolRx}px ${poolRy}px at ${spotX}% ${spotY}%, rgba(255,255,255,0.22), rgba(255,255,255,0.05) 45%, rgba(15,23,42,${vignette * spotOn}) 100%)`,
          opacity: spotOn,
          pointerEvents: 'none',
        }}
      />
    </AbsoluteFill>
  );
};
