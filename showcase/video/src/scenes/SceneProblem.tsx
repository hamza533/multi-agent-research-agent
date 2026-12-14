// P1 — "dozens of tabs, scattered notes": browser pages land on a desk pile, faster and faster,
// then three of them get an amber "?" — which of these can you trust?
// Motion grammar from deck-deal-flyin / card-stack (as in the invoice film's pile): accelerating
// cadence (gaps 16 f -> 4 f), landing overshoot bezier(0.3,1.25,0.5,1) (y1 > 1), shadows that
// tighten as a page lands, later pages nudging the pile, slow push-in.
// The pages are hand-built (non-replica): titles and domains are REAL sources this app found
// for the EU AI Act run in the film (sources table, run bf338f4c), body text is grey lines.
import React from 'react';
import { AbsoluteFill, Easing, useCurrentFrame } from 'remotion';
import { ip, mulberry32 } from '../lib/motion';
import { C, INTER, MONO, SERIF } from '../theme';

const PAGES_SRC = [
  ['ai-act-service-desk.ec.europa.eu', 'When does enforcement start?'],
  ['digital-strategy.ec.europa.eu', 'Transparency obligations under Article 50 of the AI Act'],
  ['euaudit.app', "EU AI Act Penalties: What Happens If You Don't Comply?"],
  ['jaggaer.com', 'EU AI Act Fines & Penalties: The Complete Guide'],
  ['sprinklingact.com', 'EU AI Act for SaaS Companies: Classification, Obligations'],
  ['alicelabs.ai', 'EU AI Act Timeline 2026: Aug 2 Milestone & Next Deadlines'],
  ['aimpulse.io', 'EU AI Act Explained: What Every Business Must Do Before 2027'],
  ['compliancestack.ai', 'EU AI Act Enforcement Timeline: 2025 to 2027'],
  ['fontvera.eu', 'AI Act Exemptions: What the Regulation Does Not Cover'],
  ['dataprotectionreport.com', 'The EU AI Act – when does it become enforceable now?'],
  ['digitalupdate.eu', 'How Small Businesses Can Prepare for the AI Act'],
  ['regulatorysignals.com', 'Is My SaaS a High-Risk AI System Under the EU AI Act?'],
];
const N = PAGES_SRC.length;
const W = 560;
const H = 340;
export const DROP = 13;
const LAND_EASE = Easing.bezier(0.3, 1.25, 0.5, 1);
const POP_EASE = Easing.bezier(0.34, 1.56, 0.64, 1);

export const PILE_CUES = (() => {
  const out: number[] = [];
  let f = 8;
  for (let i = 0; i < N; i++) {
    out.push(Math.round(f));
    f += 16 - (12 * i) / (N - 1);
  }
  return out;
})();
export const PILE_LAST_LAND = PILE_CUES[N - 1] + DROP;

const rand = mulberry32(7);
const PAGES = PAGES_SRC.map(([domain, title], i) => ({
  domain,
  title,
  x: 960 + (rand() - 0.5) * 900,
  y: 470 + (rand() - 0.5) * 200,
  rot: (rand() - 0.5) * 20,
  fromX: (rand() - 0.5) * 600,
  lines: [0.94, 0.88, 0.97, 0.62].map((l) => l - rand() * 0.12),
  i,
}));
// the "?" goes on three pages whose corner is visible on the settled pile (regulatorysignals and
// alicelabs top-right, compliancestack top-left), spread across it; badges are drawn above the
// whole pile so none is buried. [page index, corner side: 1 = right, -1 = left]
const QUESTION_ON: [number, number][] = [[N - 1, 1], [5, 1], [7, -1]];

const Page: React.FC<{ p: (typeof PAGES)[number] }> = ({ p }) => (
  <div style={{ width: W, height: H, background: '#fff', borderRadius: 12, overflow: 'hidden', border: `1px solid ${C.outline}` }}>
    <div style={{ height: 44, background: C.surfaceLow, borderBottom: `1px solid ${C.outline}`, display: 'flex', alignItems: 'center', gap: 8, padding: '0 16px' }}>
      {[0, 1, 2].map((k) => (
        <span key={k} style={{ width: 11, height: 11, borderRadius: 6, background: '#d4d4e3' }} />
      ))}
      <span style={{ marginLeft: 12, flex: 1, height: 26, borderRadius: 13, background: '#fff', border: `1px solid ${C.outline}`, display: 'flex', alignItems: 'center', padding: '0 14px', fontFamily: MONO, fontSize: 14, color: C.muted, whiteSpace: 'nowrap', overflow: 'hidden' }}>
        {p.domain}
      </span>
    </div>
    <div style={{ padding: '22px 28px' }}>
      <div style={{ fontFamily: SERIF, fontWeight: 500, fontSize: 31, lineHeight: 1.18, color: C.ink, letterSpacing: '-0.01em', height: 76, overflow: 'hidden' }}>
        {p.title}
      </div>
      <div style={{ marginTop: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {p.lines.map((l, k) => (
          <span key={k} style={{ height: 11, width: `${l * 100}%`, borderRadius: 6, background: C.surface }} />
        ))}
      </div>
    </div>
  </div>
);

export const SceneProblem: React.FC<{ questionAt: number }> = ({ questionAt }) => {
  const frame = useCurrentFrame();
  const push = ip(frame, [0, 300], [1, 1.08], Easing.bezier(0.3, 0, 0.6, 1));
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(1500px 900px at 50% 52%, #ffffff 0%, ${C.bg} 50%, #e7e7f2 100%)`,
        overflow: 'hidden',
      }}
    >
      <AbsoluteFill style={{ transform: `scale(${push})`, transformOrigin: '50% 50%' }}>
        <div
          style={{
            position: 'absolute',
            left: 960 - 520,
            top: 470 + H / 2 + 40,
            width: 1040,
            height: 100,
            borderRadius: '50%',
            background: 'radial-gradient(closest-side, rgba(15,23,42,0.2), transparent)',
            filter: 'blur(16px)',
            opacity: ip(frame, [PILE_CUES[0], PILE_LAST_LAND], [0.3, 1]),
          }}
        />
        {PAGES.map((p, i) => {
          const cue = PILE_CUES[i];
          if (frame < cue) return null;
          const t = ip(frame, [cue, cue + DROP], [0, 1], LAND_EASE);
          const air = Math.max(0, 1 - t);
          let nudge = 0;
          for (let j = i + 1; j < N; j++) {
            const land = PILE_CUES[j] + DROP;
            nudge = Math.max(nudge, ip(frame, [land - 1, land + 2, land + 6], [0, 3, 0]));
          }
          const settled = frame >= cue + DROP;
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: p.x - W / 2,
                top: p.y - H / 2,
                width: W,
                height: H,
                transform: `translate(${p.fromX * air}px, ${-1000 * air + (settled ? nudge : 0)}px) rotate(${p.rot + 14 * air}deg) scale(${1 + 0.06 * air})`,
                boxShadow: `0 ${4 + 40 * air}px ${14 + 60 * air}px rgba(15,23,42,${0.14 + 0.1 * air})`,
                borderRadius: 12,
              }}
            >
              <Page p={p} />
            </div>
          );
        })}
        {QUESTION_ON.map(([i, side], q) => {
          const p = PAGES[i];
          const qAt = questionAt + q * 7;
          const qT = ip(frame, [qAt, qAt + 12], [0, 1], POP_EASE);
          if (qT <= 0) return null;
          // the page's top corner (badge centre 8 px inside it), rotated with the page
          const a = (p.rot * Math.PI) / 180;
          const ox = side * (W / 2 - 8);
          const oy = -H / 2 + 8;
          const bx = p.x + ox * Math.cos(a) - oy * Math.sin(a);
          const by = p.y + ox * Math.sin(a) + oy * Math.cos(a);
          return (
            <div key={`q${i}`}>
              {(
                <div
                  style={{
                    position: 'absolute',
                    left: bx - 34,
                    top: by - 34,
                    width: 68,
                    height: 68,
                    borderRadius: 34,
                    background: C.partialSoft,
                    border: `3px solid ${C.partialLine}`,
                    color: C.partial,
                    fontFamily: INTER,
                    fontWeight: 700,
                    fontSize: 40,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    transform: `scale(${qT})`,
                    opacity: Math.min(1, qT * 2),
                    boxShadow: '0 8px 22px rgba(180,83,9,0.25)',
                  }}
                >
                  ?
                </div>
              )}
            </div>
          );
        })}
      </AbsoluteFill>
    </AbsoluteFill>
  );
};
