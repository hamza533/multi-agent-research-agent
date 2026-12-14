// Outro — outro-group-photo-launch (demos/outro/outro-group-photo-launch/OutroGroupPhotoLaunch.tsx,
// as adapted in the invoice film). Kept: one real element per feature flies in from its side
// (cue 4 + 3 f steps, 12 f flights on bezier(0.34,1.4,0.44,1) — real overshoot), rot x2 -> settled,
// scale x1.12 -> 1, ghost trail at 8 % lag, landing glow 6 f; render order = cue order; wordmark
// letterpress (S + i·1.8, 8 f) while the group recedes (−12 % opacity, −8 % saturation); rule
// S+16 -> S+28 with 190 px extension lines; crane (rotateX 4° -> 0, scale 1.06 -> 1 over 40 f, then
// a slow +0.035 push); light sweep, stage light, deterministic dust; background blurs 0 -> 14 px;
// >= 30 f sign-off hold. Re-skinned: indigo rule/glow/dust, Newsreader wordmark with the product
// logo, no closing fade (the film ends on the brand).
import React from 'react';
import { AbsoluteFill, Easing, Img, staticFile, useCurrentFrame } from 'remotion';
import { PageCam } from '../lib/PageCam';
import { ip } from '../lib/motion';
import layout from '../layout.json';
import { C, INTER, LogoMark, SERIF } from '../theme';

const FLY_EASE = Easing.bezier(0.34, 1.4, 0.44, 1);
const CRANE_EASE = Easing.bezier(0.3, 0, 0.2, 1);
const LETTERS = 'Scout Research'.split('');

type Crop = { src: string; pageW?: number; pageH: number; x: number; y: number; w: number; h: number };
type FlyEl = {
  key: string;
  crop?: Crop;
  file?: string;
  w: number;
  h: number;
  cx: number;
  cy: number;
  scale: number;
  rot: number;
  dx: number;
  dy: number;
  radius: number;
  cue: number;
};

const ASK = { src: 'textures/new-filled.png', pageH: layout.newResearch.pageH };
const DONE = layout.live.frames[47]; // the last capture: every researcher "Done · 5 sources"
const LIVE = { src: `textures/live/${DONE.name}.png`, pageH: DONE.pageH };
const REPORT = { src: 'textures/report.png', pageH: layout.report.pageH };
const EXPORT = { src: 'textures/export.png', pageH: layout.export.pageH };
const BANNER = layout.export.banner;
// the approved banner's left part only (check + "Report approved by …"), from the 4x capture
const APPROVED = { src: 'textures/approved-banner-4x.png', pageW: BANNER.w, pageH: BANNER.h, x: 0, y: 0, w: 520, h: BANNER.h };
const TOPIC = { x: layout.newResearch.topic.x, y: layout.newResearch.topic.y, w: 470, h: 58 }; // the typed topic
const R1 = layout.live.researchers[0];
const PARTIAL = layout.claimsPartial.claims[0]; // the claim the reviewer marked "Partially supported"
const VERIFIED = { x: 452, y: 226, w: 305, h: 108 }; // "Verified claims 21 / 22" stat card
const PDF = layout.export.pdf;

// one piece per beat, in story order: ask, research, cite, verify, review, approve, export.
// The lower row stays above the subtitle pill (top ~y 905, element bottoms <= ~885).
const ELS: FlyEl[] = [
  { key: 'ask', crop: { ...ASK, ...TOPIC }, w: TOPIC.w, h: TOPIC.h, cx: 360, cy: 150, scale: 1.3, rot: -1.5, dx: 0, dy: -280, radius: 10, cue: 4 },
  { key: 'researcher', crop: { ...LIVE, ...R1 }, w: R1.w, h: R1.h, cx: 990, cy: 150, scale: 1.5, rot: 2, dx: 0, dy: -300, radius: 12, cue: 7 },
  { key: 'quote', file: 'textures/hovercard-4x.png', w: layout.report.hover.card.w, h: layout.report.hover.card.h, cx: 1600, cy: 205, scale: 1.25, rot: 4, dx: 500, dy: -60, radius: 12, cue: 10 },
  { key: 'verified', crop: { ...REPORT, ...VERIFIED }, w: VERIFIED.w, h: VERIFIED.h, cx: 300, cy: 676, scale: 1.5, rot: 3, dx: -460, dy: 120, radius: 12, cue: 13 },
  { key: 'partial', file: 'textures/claim-partial-4x.png', w: PARTIAL.w, h: PARTIAL.h, cx: 1640, cy: 690, scale: 1.15, rot: -3, dx: 480, dy: 80, radius: 12, cue: 16 },
  { key: 'approved', crop: APPROVED, w: APPROVED.w, h: APPROVED.h, cx: 560, cy: 826, scale: 1.45, rot: 1.5, dx: -200, dy: 300, radius: 12, cue: 19 },
  { key: 'pdf', crop: { ...EXPORT, ...PDF }, w: PDF.w, h: PDF.h, cx: 1170, cy: 812, scale: 1.35, rot: -2, dx: 260, dy: 300, radius: 12, cue: 22 },
];

const DUST = Array.from({ length: 20 }, (_, i) => ({
  x: (i * 439 + 137) % 1920,
  y0: (i * 613 + 271) % 1080,
  rise: 0.3 + (i % 5) * 0.11,
  swayAmp: 9 + (i % 4) * 5,
  swayFreq: 0.022 + (i % 3) * 0.008,
  phase: (i * 0.83) % (Math.PI * 2),
  size: 2.5 + (i % 3) * 0.6,
  opacity: 0.16 + ((i * 7) % 5) * 0.05,
}));

const Texture: React.FC<{ el: FlyEl }> = ({ el }) =>
  el.crop ? (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', backgroundColor: '#fff' }}>
      <Img
        src={staticFile(el.crop.src)}
        style={{ position: 'absolute', left: -el.crop.x, top: -el.crop.y, width: el.crop.pageW ?? 1920, height: el.crop.pageH, maxWidth: 'none' }}
      />
    </div>
  ) : (
    <Img src={staticFile(el.file!)} style={{ position: 'absolute', inset: 0, width: el.w, height: el.h, display: 'block' }} />
  );

export const outroDuration = (stampAt: number, brandLine: number) => stampAt + brandLine + 50;

export const SceneOutro: React.FC<{ stampAt: number; duration: number }> = ({ stampAt: S, duration }) => {
  const frame = useCurrentFrame();
  const blur = ip(frame, [0, 24], [0, 14], Easing.bezier(0.4, 0, 0.4, 1));
  const rule = ip(frame, [S + 16, S + 28], [0, 1], Easing.bezier(0.3, 0, 0.2, 1));
  const tag = ip(frame, [S + 30, S + 44], [0, 1], Easing.bezier(0, 0, 0.2, 1));
  const recede = ip(frame, [S, S + 8], [0, 1]);
  const craneT = ip(frame, [0, 40], [0, 1], CRANE_EASE);
  const pushT = ip(frame, [40, duration], [0, 1]);
  const camScale = 1.06 - 0.06 * craneT + 0.05 * pushT;
  const camTilt = 4 * (1 - craneT);
  const sweepX = ip(frame, [2, 14], [-700, 2020], Easing.bezier(0.4, 0, 0.6, 1));
  const sweepOpacity = ip(frame, [2, 5, 11, 14], [0, 0.35, 0.35, 0]);
  const stageLight = ip(frame, [S, S + 8, S + 16], [0, 0.6, 0.35]);
  const vignette = ip(frame, [S, S + 12], [0, 0.08]);
  const ruleExt = ip(frame, [S + 16, S + 24], [0, 1], Easing.bezier(0.3, 0, 0.2, 1));
  const ruleExtFade = ip(frame, [S + 24, S + 30], [1, 0]);
  const wordSpacing = ip(frame, [S + 20, S + 24], [-0.035, -0.02], Easing.bezier(0.3, 0, 0.2, 1));
  const logoT = ip(frame, [S - 4, S + 4], [0, 1], Easing.bezier(0.2, 0.75, 0.3, 1));

  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      <AbsoluteFill style={{ transform: `perspective(1400px) rotateX(${camTilt}deg) scale(${camScale})`, transformOrigin: '50% 45%' }}>
        <PageCam src={REPORT.src} pageH={REPORT.pageH} keys={[{ frame: 0, cx: 960, cy: 640, zoom: 0.8 }]} blur={blur} />
        <AbsoluteFill
          style={{
            background:
              'radial-gradient(1200px 800px at 50% 48%, rgba(246,246,251,0.92), rgba(246,246,251,0.64) 60%, rgba(246,246,251,0.44))',
          }}
        />
        <AbsoluteFill>
          {ELS.map((el, i) => {
            if (frame < el.cue) return null;
            const t = ip(frame, [el.cue, el.cue + 12], [0, 1], FLY_EASE);
            const opacity = ip(frame, [el.cue, el.cue + 3], [0, 1]);
            // after landing the group keeps drifting outward and bobbing slightly, so the ~5 s before
            // the wordmark isn't a still frame (deterministic: per-element phase from its index)
            const settle = ip(frame, [el.cue + 14, el.cue + 40], [0, 1]);
            const drift = ip(frame, [el.cue + 14, S], [0, 1]);
            const fx = settle * (Math.sign(el.cx - 960) * 26 * drift + Math.sin(frame * 0.045 + i * 1.7) * 5);
            const fy = settle * Math.cos(frame * 0.05 + i * 2.3) * 6; // no vertical drift: the lower row must clear the subtitle pill
            const x = el.dx * (1 - t) + fx;
            const y = el.dy * (1 - t) + fy;
            const rot = el.rot * (2 - t);
            const scale = el.scale * (1.12 - 0.12 * t);
            const air = Math.max(0, 1 - t);
            const shadow =
              air > 0.01
                ? `0 ${10 + 26 * air}px ${24 + 46 * air}px rgba(15,23,42,${0.14 + 0.1 * air}), 0 2px 6px rgba(15,23,42,.08)`
                : '0 12px 28px rgba(15,23,42,.14), 0 2px 6px rgba(15,23,42,.08)';
            const linT = ip(frame, [el.cue, el.cue + 12], [0, 1]);
            const showGhost = linT > 0.05 && linT < 0.95;
            const glow = ip(frame, [el.cue + 12, el.cue + 18], [0.35, 0]);
            const showGlow = frame >= el.cue + 12 && frame < el.cue + 18;
            const glowR = el.w * el.scale * 0.5;
            const box: React.CSSProperties = {
              position: 'absolute',
              left: el.cx - el.w / 2,
              top: el.cy - el.h / 2,
              width: el.w,
              height: el.h,
              transformOrigin: 'center center',
              borderRadius: el.radius / el.scale,
              overflow: 'hidden',
            };
            return (
              <div key={el.key}>
                {showGhost ? (
                  <div style={{ ...box, transform: `translate(${x + el.dx * 0.08}px, ${y + el.dy * 0.08}px) rotate(${rot}deg) scale(${scale})`, opacity: 0.2 * Math.max(0, 1 - linT), filter: 'blur(8px)' }}>
                    <Texture el={el} />
                  </div>
                ) : null}
                <div
                  style={{
                    ...box,
                    transform: `translate(${x}px, ${y}px) rotate(${rot}deg) scale(${scale})`,
                    boxShadow: shadow,
                    border: `1px solid ${C.outline}`,
                    opacity: opacity * (1 - 0.12 * recede),
                    filter: `saturate(${1 - 0.08 * recede})`,
                  }}
                >
                  <Texture el={el} />
                </div>
                {showGlow ? (
                  <div
                    style={{
                      position: 'absolute',
                      left: el.cx - glowR,
                      top: el.cy - glowR,
                      width: glowR * 2,
                      height: glowR * 2,
                      borderRadius: '50%',
                      background: 'radial-gradient(circle, rgba(67,56,202,0.5), rgba(67,56,202,0) 70%)',
                      opacity: glow,
                      mixBlendMode: 'multiply',
                    }}
                  />
                ) : null}
              </div>
            );
          })}
        </AbsoluteFill>
      </AbsoluteFill>

      <AbsoluteFill style={{ pointerEvents: 'none' }}>
        {DUST.map((d, i) => {
          const y = (((d.y0 - frame * d.rise) % 1080) + 1080) % 1080;
          const x = d.x + Math.sin(frame * d.swayFreq + d.phase) * d.swayAmp;
          return <div key={i} style={{ position: 'absolute', left: x, top: y, width: d.size, height: d.size, borderRadius: '50%', background: C.secondary, opacity: d.opacity }} />;
        })}
      </AbsoluteFill>

      {sweepOpacity > 0 ? (
        <AbsoluteFill style={{ pointerEvents: 'none' }}>
          <div style={{ position: 'absolute', top: 0, bottom: 0, left: sweepX - 300, width: 600, background: 'linear-gradient(90deg, rgba(255,255,255,0), rgba(255,255,255,1) 50%, rgba(255,255,255,0))', opacity: sweepOpacity }} />
        </AbsoluteFill>
      ) : null}
      {stageLight > 0 ? (
        <AbsoluteFill style={{ pointerEvents: 'none', background: 'radial-gradient(820px 380px at 960px 490px, rgba(255,255,255,0.98), rgba(255,255,255,0.5) 55%, rgba(255,255,255,0) 78%)', opacity: stageLight }} />
      ) : null}
      {vignette > 0 ? (
        <AbsoluteFill style={{ pointerEvents: 'none', background: 'radial-gradient(1400px 900px at 50% 50%, rgba(15,23,42,0) 55%, rgba(15,23,42,0.7) 100%)', opacity: vignette }} />
      ) : null}

      <AbsoluteFill style={{ justifyContent: 'center', alignItems: 'center', pointerEvents: 'none' }}>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginTop: -60 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 38 }}>
            <span style={{ display: 'inline-block', opacity: logoT, transform: `translateY(${(1 - logoT) * 28}px) scale(${1.35 - 0.35 * logoT})`, filter: `blur(${(1 - logoT) * 8}px)` }}>
              <LogoMark size={140} />
            </span>
            <div style={{ fontFamily: SERIF, fontSize: 150, fontWeight: 600, color: C.ink, letterSpacing: `${wordSpacing}em`, display: 'flex', lineHeight: 1, whiteSpace: 'pre' }}>
              {LETTERS.map((ch, i) => {
                const delay = Math.round(S + i * 1.8);
                const t = ip(frame, [delay, delay + 8], [0, 1], Easing.bezier(0.2, 0.75, 0.3, 1));
                return (
                  <span key={i} style={{ opacity: t, transform: `translateY(${(1 - t) * 28}px) scale(${1.35 - 0.35 * t})`, filter: `blur(${(1 - t) * 8}px)`, display: 'inline-block' }}>
                    {ch}
                  </span>
                );
              })}
            </div>
          </div>
          <div style={{ position: 'relative', height: 6, width: 300, margin: '44px auto 0' }}>
            <div style={{ position: 'absolute', inset: 0, borderRadius: 3, background: C.secondary, transform: `scaleX(${rule})` }} />
            {ruleExt > 0 && ruleExtFade > 0 ? (
              <>
                <div style={{ position: 'absolute', top: 2.5, height: 1, right: '100%', width: 190 * ruleExt, background: C.secondary, opacity: ruleExtFade }} />
                <div style={{ position: 'absolute', top: 2.5, height: 1, left: '100%', width: 190 * ruleExt, background: C.secondary, opacity: ruleExtFade }} />
              </>
            ) : null}
          </div>
          <div
            style={{
              fontFamily: INTER,
              fontWeight: 600,
              fontSize: 56,
              letterSpacing: '-0.02em',
              color: C.ink,
              marginTop: 40,
              opacity: tag,
              transform: `translateY(${(1 - tag) * 14}px)`,
              padding: '10px 30px',
              borderRadius: 16,
              background: 'rgba(246,246,251,0.9)',
            }}
          >
            Research you can <span style={{ color: C.secondary }}>check.</span>
          </div>
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
