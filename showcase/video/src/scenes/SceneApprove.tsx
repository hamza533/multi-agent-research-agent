// "Nothing is final until you approve it. Then download a polished PDF, ready to share."
// The real export page of the approved run. The approval banner stamps into its slot
// (scale 1.08 -> 1, bezier(0.2,1.2,0.3,1), one ring from its check mark), then the camera moves
// to "Download PDF" and the same pointer as the plan shot presses it (0.97 press, one ring).
import React from 'react';
import { AbsoluteFill, Easing, Img, staticFile, useCurrentFrame } from 'remotion';
import { Crop } from '../lib/Crop';
import { Pointer } from '../lib/Pointer';
import { PageCam, type CamKey } from '../lib/PageCam';
import { ip } from '../lib/motion';
import layout from '../layout.json';
import { C } from '../theme';

const L = layout.export;
const VIEW = { src: 'textures/export.png', pageH: L.pageH };
const BANNER = L.banner;
const PDF = L.pdf;
const CHECK = { x: 481, y: 113 }; // the banner's check icon, measured on the capture

export const APPROVE_CUES = { stamp: 14, move: 96, press: 132 } as const;

export const SceneApprove: React.FC = () => {
  const frame = useCurrentFrame();
  const A = APPROVE_CUES;
  const cam: CamKey[] = [
    { frame: 0, cx: 1070, cy: 372, zoom: 1.44 },
    { frame: A.move, cx: 1080, cy: 362, zoom: 1.5 },
    { frame: A.move + 26, cx: 1400, cy: 330, zoom: 1.85 },
    { frame: A.move + 200, cx: 1410, cy: 325, zoom: 1.92 },
  ];
  const stamp = ip(frame, [A.stamp, A.stamp + 14], [0, 1], Easing.bezier(0.2, 1.2, 0.3, 1));
  const stampO = ip(frame, [A.stamp, A.stamp + 5], [0, 1]);
  const ring = ip(frame, [A.stamp + 10, A.stamp + 30], [0, 1], Easing.bezier(0, 0, 0.2, 1));
  const P = A.press;
  const move = ip(frame, [P - 30, P - 6], [0, 1], Easing.bezier(0.4, 0, 0.2, 1));
  const px = 1240 + (PDF.x + PDF.w - 70 - 1240) * move;
  const py = 470 + (PDF.y + PDF.h / 2 + 6 - 470) * move;
  const press = ip(frame, [P, P + 3, P + 8], [1, 0.97, 1]);
  const pRing = ip(frame, [P + 2, P + 22], [0, 1], Easing.bezier(0, 0, 0.2, 1));
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      <PageCam src={VIEW.src} pageH={VIEW.pageH} keys={cam}>
        <div style={{ position: 'absolute', left: BANNER.x - 4, top: BANNER.y - 4, width: BANNER.w + 8, height: BANNER.h + 8, background: C.bg }} />
        <div
          style={{
            position: 'absolute',
            left: BANNER.x,
            top: BANNER.y,
            width: BANNER.w,
            height: BANNER.h,
            opacity: stampO,
            transform: `scale(${1.08 - 0.08 * stamp})`,
            transformOrigin: `${CHECK.x - BANNER.x}px 50%`,
            borderRadius: 12,
            overflow: 'hidden',
            boxShadow: `0 ${14 * (1 - stamp)}px ${30 * (1 - stamp)}px rgba(4,120,87,${0.18 * (1 - stamp)})`,
          }}
        >
          <Img src={staticFile('textures/approved-banner-4x.png')} style={{ width: '100%', height: '100%', display: 'block' }} />
        </div>
        {ring > 0 && ring < 1 ? (
          <div
            style={{
              position: 'absolute',
              left: CHECK.x - 14 - 26 * ring,
              top: CHECK.y - 14 - 26 * ring,
              width: 28 + 52 * ring,
              height: 28 + 52 * ring,
              borderRadius: '50%',
              border: `2.5px solid ${C.supportedLine}`,
              opacity: 0.85 * (1 - ring),
            }}
          />
        ) : null}
        <div style={{ position: 'absolute', left: PDF.x, top: PDF.y, transform: `scale(${press})`, transformOrigin: 'center' }}>
          <Crop c={{ ...VIEW, ...PDF }} style={{ borderRadius: 10 }} />
        </div>
        {pRing > 0 && pRing < 1 ? (
          <div
            style={{
              position: 'absolute',
              left: PDF.x - 4 - 12 * pRing,
              top: PDF.y - 4 - 12 * pRing,
              width: PDF.w + 8 + 24 * pRing,
              height: PDF.h + 8 + 24 * pRing,
              borderRadius: 14 + 6 * pRing,
              border: `3px solid ${C.secondary}`,
              opacity: 0.7 * (1 - pRing),
            }}
          />
        ) : null}
        {frame >= P - 36 ? (
          <div
            style={{
              position: 'absolute',
              left: px,
              top: py,
              opacity: ip(frame, [P - 36, P - 28], [0, 1]),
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
