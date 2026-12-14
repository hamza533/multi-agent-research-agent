// "Then a team of AI agents gets to work…" — a real time-lapse, not an animation: 48 captures of
// the live run view taken every ~2 s while this run worked (researchers 1-5 two at a time, sources
// and notes streaming in, the writer drafting, the reviewer sending it back once, the report ready
// at 94 s). Frames hard-cut from one capture to the next (a dissolve doubled the streaming text). Camera: a slow drift
// from the researcher grid toward the event stream (no shake, no overshoot). A small chip says
// it is a real run and how much it is sped up.
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { PageCam, type CamKey } from '../lib/PageCam';
import { ip } from '../lib/motion';
import layout from '../layout.json';
import { C, MONO, INTER } from '../theme';

const FRAMES = layout.live.frames.slice(0, 48);
const REAL_S = FRAMES[FRAMES.length - 1].t - FRAMES[0].t;
const START = 8;

export const agentsDuration = (lineEnd: number) => Math.max(lineEnd + 24, 260);

export const SceneAgents: React.FC<{ duration: number }> = ({ duration }) => {
  const frame = useCurrentFrame();
  const end = duration - 22; // the last capture holds for the final ~0.7 s
  const pos = ip(frame, [START, end], [0, FRAMES.length - 1]);
  const k = Math.floor(pos);
  // hard cuts between captures: a dissolve doubled the streaming text
  const a = FRAMES[k];
  const speed = Math.round(REAL_S / ((end - START) / 30));

  const cam: CamKey[] = [
    { frame: 0, cx: 880, cy: 760, zoom: 1.5 },
    { frame: Math.round(duration * 0.55), cx: 920, cy: 800, zoom: 1.36 },
    { frame: duration, cx: 1060, cy: 740, zoom: 1.16 },
  ];
  const chip = ip(frame, [6, 18], [0, 1]);
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      <PageCam src={`textures/live/${a.name}.png`} pageH={a.pageH} keys={cam} />
      <div
        style={{
          position: 'absolute',
          // in the empty margin left of the agent graph (screen x < 274 for the whole drift)
          left: 36,
          top: 330,
          width: 226,
          display: "flex",
          flexDirection: "column",
          alignItems: "flex-start",
          gap: 8,
          padding: "16px 20px",
          borderRadius: 18,
          background: 'rgba(255,255,255,0.94)',
          border: `1px solid ${C.outline}`,
          boxShadow: '0 10px 30px rgba(15,23,42,0.12)',
          opacity: chip,
          transform: `translateY(${(1 - chip) * 10}px)`,
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span style={{ width: 12, height: 12, borderRadius: 6, background: "#10b981", boxShadow: "0 0 0 4px rgba(16,185,129,0.18)" }} />
          <span style={{ fontFamily: INTER, fontWeight: 600, fontSize: 28, color: C.ink }}>Real run</span>
        </span>
        <span style={{ fontFamily: MONO, fontSize: 22, color: C.muted }}>sped up {speed}×</span>
      </div>
    </AbsoluteFill>
  );
};
