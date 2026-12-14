// "It drafts a research plan first, so you can adjust it before any work begins." — row-embed on
// the real plan checkpoint (a plan the planner agent wrote for this run): the sub-question cards
// land in their slots one by one (rise 48 px, bezier(0.2,1.2,0.3,1) — a small real overshoot as
// each card seats, 9 f stagger, 0.5 s rest after the last), then the camera follows a pointer to
// "Approve plan & start research" and it is pressed (0.96 press, one ring).
// The plan bar is docked at the bottom of the app window, so this line's subtitle sits at the top.
import React from 'react';
import { AbsoluteFill, Easing, useCurrentFrame } from 'remotion';
import { Crop } from '../lib/Crop';
import { Pointer } from '../lib/Pointer';
import { PageCam, type CamKey } from '../lib/PageCam';
import { ip } from '../lib/motion';
import layout from '../layout.json';
import { C } from '../theme';

const L = layout.plan;
const VIEW = { src: 'textures/plan-view.png', pageH: 1080 };
const FOOTER_TOP = 1018; // the docked plan bar starts here in the 1080 px window
const CARDS = L.subQuestions.slice(0, 3).map((b) => ({ ...b, h: Math.min(b.h, FOOTER_TOP - b.y) }));
const BTN = L.approve;
const SEAT = Easing.bezier(0.2, 1.2, 0.3, 1);

export const PLAN_CUES = { cards: 14, step: 9, press: 150 } as const;

export const ScenePlan: React.FC = () => {
  const frame = useCurrentFrame();
  const P = PLAN_CUES.press;
  const cam: CamKey[] = [
    // framed low enough that the banner and page title sit below the top subtitle pill (bottom ≈152)
    { frame: 0, cx: 960, cy: 500, zoom: 1.04 },
    { frame: 60, cx: 960, cy: 470, zoom: 1.15 },
    { frame: P - 40, cx: 970, cy: 470, zoom: 1.15 },
    { frame: P - 10, cx: 1080, cy: 580, zoom: 1.1 },
  ];
  const listTop = CARDS[0].y - 8;
  const btnCx = BTN.x + BTN.w / 2;
  const btnCy = BTN.y + BTN.h / 2;
  const move = ip(frame, [P - 34, P - 6], [0, 1], Easing.bezier(0.4, 0, 0.2, 1));
  const px = 1180 + (btnCx + 40 - 1180) * move;
  const py = 820 + (btnCy + 4 - 820) * move;
  const press = ip(frame, [P, P + 3, P + 8], [1, 0.96, 1]);
  const ring = ip(frame, [P + 2, P + 22], [0, 1], Easing.bezier(0, 0, 0.2, 1));
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      <PageCam src={VIEW.src} pageH={VIEW.pageH} keys={cam}>
        {/* empty list area: the cards land into it */}
        <div style={{ position: 'absolute', left: CARDS[0].x - 4, top: listTop, width: CARDS[0].w + 8, height: FOOTER_TOP - listTop, background: C.bg }} />
        {CARDS.map((c, i) => {
          const cue = PLAN_CUES.cards + i * PLAN_CUES.step;
          const t = ip(frame, [cue, cue + 16], [0, 1], SEAT);
          const o = ip(frame, [cue, cue + 6], [0, 1]);
          const air = 1 - Math.min(1, t);
          return (
            <div
              key={i}
              style={{
                position: 'absolute',
                left: c.x,
                top: c.y,
                opacity: o,
                transform: `translateY(${48 * (1 - t)}px)`,
                boxShadow: `0 ${18 * air}px ${36 * air}px rgba(15,23,42,${0.12 * air})`,
                borderRadius: 12,
              }}
            >
              <Crop c={{ ...VIEW, ...c }} style={{ borderRadius: 12 }} />
            </div>
          );
        })}
        {/* the docked plan bar, drawn again on top of the landing cards */}
        <div style={{ position: 'absolute', left: 0, top: FOOTER_TOP }}>
          <Crop c={{ ...VIEW, x: 0, y: FOOTER_TOP, w: 1920, h: 1080 - FOOTER_TOP }} />
        </div>
        <div style={{ position: 'absolute', left: BTN.x, top: BTN.y, transform: `scale(${press})`, transformOrigin: 'center' }}>
          <Crop c={{ ...VIEW, ...BTN }} style={{ borderRadius: 8 }} />
        </div>
        {ring > 0 && ring < 1 ? (
          <div
            style={{
              position: 'absolute',
              left: BTN.x - 4 - 14 * ring,
              top: BTN.y - 4 - 14 * ring,
              width: BTN.w + 8 + 28 * ring,
              height: BTN.h + 8 + 28 * ring,
              borderRadius: 12 + 8 * ring,
              border: `3px solid ${C.secondary}`,
              opacity: 0.7 * (1 - ring),
            }}
          />
        ) : null}
        {frame >= P - 40 ? (
          <div
            style={{
              position: 'absolute',
              left: px,
              top: py,
              opacity: ip(frame, [P - 40, P - 32], [0, 1]),
              transform: `scale(${ip(frame, [P, P + 3, P + 8], [1, 0.88, 1])})`,
              transformOrigin: '3px 2px',
            }}
          >
            <Pointer />
          </div>
        ) : null}
      </PageCam>
    </AbsoluteFill>
  );
};
