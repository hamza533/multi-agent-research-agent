// "Tell it what you need to know, and who the report is for." — type-and-filter grammar on the
// real New research page: the topic and the audience are typed in (the FILLED capture is wiped
// in over the EMPTY one inside each field, at a typing cadence, with a caret on the edge), then
// "Overview" is picked. Camera: slow push from the page into the form (professional-trust preset,
// no overshoot on camera moves).
import React from 'react';
import { AbsoluteFill, Easing } from 'remotion';
import { useCurrentFrame } from 'remotion';
import { Crop } from '../lib/Crop';
import { PageCam, type CamKey } from '../lib/PageCam';
import { ip } from '../lib/motion';
import layout from '../layout.json';
import { C } from '../theme';

const L = layout.newResearch;
const PAGE_H = L.pageH;
const FILLED = { src: 'textures/new-filled.png', pageH: PAGE_H };
// Text extents and field colours measured on the capture: the topic line ends at x≈907, the
// audience at x≈1086. The EMPTY capture shows grey placeholder text; it disappears on the first
// keystroke, as in the browser: from then on the filled field is shown and the not-yet-typed
// part of the line is covered with the field's own background.
const TOPIC = { x: L.topic.x, y: L.topic.y, w: L.topic.w, h: L.topic.h, textStart: 489, textEnd: 910, lineTop: 291, lineH: 46, bg: "#f8faff" };
const FOCUS = { x: L.focus.x, y: L.focus.y, w: L.focus.w, h: L.focus.h, textStart: 489, textEnd: 1090, lineTop: L.focus.y + 4, lineH: L.focus.h - 8, bg: "#ffffff" };
const RADIO = { x: 470, y: 548, w: 878, h: 52 };

export const ASK_TYPE = { topic: [10, 44], focus: [50, 92], radio: 100 } as const;

const Typed: React.FC<{ f: typeof TOPIC; from: number; to: number; caretH: number }> = ({ f, from, to, caretH }) => {
  const frame = useCurrentFrame();
  // stepped like keystrokes: 2-frame steps
  const raw = ip(frame, [from, to], [0, 1]);
  const p = Math.floor(raw * (to - from) / 2) / ((to - from) / 2);
  const edge = f.textStart + (f.textEnd - f.textStart) * p;
  // solid while typing, then two blinks before it moves on
  const caretOn = frame <= to ? 1 : Math.floor((frame - to) / 6) % 2 === 0 ? 1 : 0;
  if (frame < from - 1) return null;
  return (
    <>
      <div style={{ position: "absolute", left: f.x, top: f.y }}>
        <Crop c={{ ...FILLED, x: f.x, y: f.y, w: f.w, h: f.h }} />
      </div>
      <div style={{ position: "absolute", left: edge, top: f.lineTop, width: f.textEnd + 8 - edge, height: f.lineH, background: f.bg }} />
      {frame >= from - 4 && frame <= to + 14 ? (
        <div
          style={{
            position: 'absolute',
            left: edge + 1,
            top: f.lineTop + (f.lineH - caretH) / 2,
            width: 2,
            height: caretH,
            background: C.primary,
            opacity: caretOn,
          }}
        />
      ) : null}
    </>
  );
};

export const SceneAsk: React.FC = () => {
  const frame = useCurrentFrame();
  const cam: CamKey[] = [
    { frame: 0, cx: 1010, cy: 520, zoom: 1.08 },
    { frame: 60, cx: 900, cy: 440, zoom: 1.42 },
    { frame: 140, cx: 905, cy: 452, zoom: 1.5 },
  ];
  const radioT = ip(frame, [ASK_TYPE.radio, ASK_TYPE.radio + 6], [0, 1], Easing.bezier(0, 0, 0.2, 1));
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      <PageCam src="textures/new-empty.png" pageH={PAGE_H} keys={cam}>
        <Typed f={TOPIC} from={ASK_TYPE.topic[0]} to={ASK_TYPE.topic[1]} caretH={34} />
        <Typed f={FOCUS} from={ASK_TYPE.focus[0]} to={ASK_TYPE.focus[1]} caretH={22} />
        <div style={{ position: 'absolute', left: RADIO.x, top: RADIO.y, opacity: radioT }}>
          <Crop c={{ ...FILLED, ...RADIO }} />
        </div>
        {/* the rest of the form follows the choice (header label, estimate) */}
        <div style={{ position: 'absolute', inset: 0, opacity: ip(frame, [ASK_TYPE.radio + 2, ASK_TYPE.radio + 10], [0, 1]), pointerEvents: 'none' }}>
          <Crop c={{ ...FILLED, x: 0, y: 0, w: 1920, h: 110 }} />
        </div>
      </PageCam>
    </AbsoluteFill>
  );
};
