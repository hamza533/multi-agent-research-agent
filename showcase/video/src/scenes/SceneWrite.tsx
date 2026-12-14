// "A writer turns their notes into a report, with sources cited line by line." — the real approved
// report (EU AI Act run, version 2). Grammar: document-typewriter-reveal (the body is uncovered
// top-down behind a soft 70 px edge while the camera glides with it), then one citation is
// pinged and its real hover card — the source title and the exact quote the researcher saved —
// pops above it (scale 0.92 -> 1 from its anchor, bezier(0.2,1.2,0.3,1)) and holds.
import React from 'react';
import { AbsoluteFill, Easing, Img, staticFile, useCurrentFrame } from 'remotion';
import { PageCam, type CamKey } from '../lib/PageCam';
import { ip } from '../lib/motion';
import layout from '../layout.json';
import { C } from '../theme';

const L = layout.report;
const BODY = L.body;
const CARD = L.hover.card;
const CITE = L.hover.citation;
const REVEAL_TOP = 470; // below the report title and meta line
const EDGE = 70;

export const WRITE_CUES = { revealEnd: 84, ping: 86, pop: 96 } as const;

export const SceneWrite: React.FC = () => {
  const frame = useCurrentFrame();
  const W = WRITE_CUES;
  const cam: CamKey[] = [
    { frame: 0, cx: 900, cy: 470, zoom: 1.55 },
    { frame: W.revealEnd, cx: 1010, cy: 590, zoom: 1.45 },
    { frame: W.revealEnd + 120, cx: 1080, cy: 560, zoom: 1.56 },
  ];
  const edge = ip(frame, [4, W.revealEnd], [REVEAL_TOP, 1080], Easing.bezier(0.3, 0, 0.5, 1));
  const ping = ip(frame, [W.ping, W.ping + 16], [0, 1], Easing.bezier(0, 0, 0.2, 1));
  const pop = ip(frame, [W.pop, W.pop + 14], [0, 1], Easing.bezier(0.2, 1.2, 0.3, 1));
  const popO = ip(frame, [W.pop, W.pop + 5], [0, 1]);
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      <PageCam src="textures/report.png" pageH={L.pageH} keys={cam}>
        {/* not-yet-written part of the body: the card's own white, with a soft leading edge */}
        <div
          style={{
            position: 'absolute',
            left: BODY.x - 10, // 10 px past the text column: first glyphs of hidden lines leaked at +2
            top: edge,
            width: BODY.w + 8,
            height: BODY.y + BODY.h - edge - 4,
            background: `linear-gradient(to bottom, rgba(255,255,255,0) 0px, #fff ${EDGE}px)`,
          }}
        />
        {ping > 0 && ping < 1 ? (
          <div
            style={{
              position: 'absolute',
              left: CITE.x + CITE.w / 2 - 10 - 22 * ping,
              top: CITE.y + CITE.h / 2 - 10 - 22 * ping,
              width: 20 + 44 * ping,
              height: 20 + 44 * ping,
              borderRadius: '50%',
              border: `2.5px solid ${C.secondary}`,
              opacity: 0.8 * (1 - ping),
            }}
          />
        ) : null}
        {popO > 0 ? (
          <div
            style={{
              position: 'absolute',
              left: CARD.x,
              top: CARD.y,
              width: CARD.w,
              height: CARD.h,
              opacity: popO,
              transform: `translateY(${(1 - pop) * 12}px) scale(${0.92 + 0.08 * pop})`,
              transformOrigin: `${CITE.x - CARD.x}px 100%`,
              borderRadius: 12,
              boxShadow: '0 18px 44px rgba(15,23,42,0.18), 0 2px 6px rgba(15,23,42,0.08)',
              overflow: 'hidden',
            }}
          >
            <Img src={staticFile('textures/hovercard-4x.png')} style={{ width: '100%', height: '100%', display: 'block' }} />
          </div>
        ) : null}
      </PageCam>
    </AbsoluteFill>
  );
};
