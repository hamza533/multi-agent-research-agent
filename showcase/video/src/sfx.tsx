// SFX pin table (sound-design.md §4.1): one row per picture action, `from` always relative to
// SHOTS so a timeline shift moves the sound with it. The voice-over leads, so every effect sits
// low (≈0.14–0.35). Film vocabulary (S1): whoosh = camera/cut, impact = landing, riser = build,
// sparkle (light/) = light; real-object foley (paper, typing, switch, pen) where the picture shows
// it. All files are Mixkit SFX with a recorded source URL (public/audio/ATTRIBUTION.md).
import React from 'react';
import { Audio, Sequence, staticFile } from 'remotion';
import { SHOTS } from './timeline';
import { DROP, PILE_CUES } from './scenes/SceneProblem';
import { ASK_TYPE } from './scenes/SceneAsk';
import { PLAN_CUES } from './scenes/ScenePlan';
import { WRITE_CUES } from './scenes/SceneWrite';
import { REVIEW_CUES } from './scenes/SceneReview';
import { APPROVE_CUES } from './scenes/SceneApprove';

// AAC priming makes the muxed audio ~1.28 f late (sound-design §4.6, measured for Remotion 4.x +
// AAC 48 kHz). Not re-measured on this machine: pull every cue 1 f earlier.
const OUTPUT_AUDIO_OFFSET_F = 1;
// Sample peak lag (frames from file start to the audible hit), from sound-design §4.6.
const PEAK_F: Record<string, number> = { 'paper-slide.mp3': 10, 'impact-deep-whoosh.mp3': 2 };

type Cue = { from: number; src: string; volume: number; dur?: number; note: string };

const S = SHOTS;
const questionAt = S.problem.props?.questionAt ?? 0;
const stampAt = S.outro.props?.stampAt ?? 0;

export const SFX: Cue[] = [
  // problem: pages landing on the pile, every other page, alternating samples, stepping down
  ...PILE_CUES.filter((_, i) => i % 2 === 0).map((cue, k) => ({
    from: S.problem.from + cue + DROP,
    src: k % 2 ? 'paper-slide.mp3' : 'paper-move-quick.mp3',
    volume: 0.32 - k * 0.03,
    dur: 14,
    note: `page ${k * 2 + 1} lands on the pile`,
  })),
  ...[0, 1, 2].map((k) => ({
    from: S.problem.from + questionAt + k * 7 + 4,
    src: 'hit-weak.mp3',
    volume: 0.24 - k * 0.04,
    dur: 12,
    note: `"?" ${k + 1} pops on a page`,
  })),
  // brand
  { from: S.brand.from - 3, src: 'transition-soft.mp3', volume: 0.35, note: 'flash cut to the brand' },
  { from: S.brand.from + 30, src: 'shimmer-sparkle-sweep.mp3', volume: 0.18, note: 'wordmark settles' },
  // ask: typing in the two fields, then the report type is picked
  { from: S.ask.from, src: 'transition-soft.mp3', volume: 0.24, note: 'cut into the new research page' },
  { from: S.ask.from + ASK_TYPE.topic[0], src: 'typewriter-digital.mp3', volume: 0.18, dur: ASK_TYPE.topic[1] - ASK_TYPE.topic[0], note: 'topic typed' },
  { from: S.ask.from + ASK_TYPE.focus[0], src: 'typewriter-digital.mp3', volume: 0.16, dur: ASK_TYPE.focus[1] - ASK_TYPE.focus[0], note: 'audience typed' },
  { from: S.ask.from + ASK_TYPE.radio, src: 'switch-click-quick.mp3', volume: 0.3, note: '"Overview" picked' },
  // plan: cards seat, then approve is pressed
  ...[0, 1, 2].map((k) => ({
    from: S.plan.from + PLAN_CUES.cards + k * PLAN_CUES.step + 10,
    src: k % 2 ? 'paper-slide.mp3' : 'paper-move-quick.mp3',
    volume: 0.24 - k * 0.03,
    dur: 12,
    note: `sub-question card ${k + 1} seats`,
  })),
  { from: S.plan.from + PLAN_CUES.press - 30, src: 'swoosh-quick.mp3', volume: 0.16, note: 'camera moves to the approve button' },
  { from: S.plan.from + PLAN_CUES.press, src: 'switch-click-quick.mp3', volume: 0.32, note: 'approve pressed' },
  // agents: the live view runs
  { from: S.agents.from - 4, src: 'whoosh-fast.mp3', volume: 0.25, note: 'flash cut to the live run' },
  { from: S.agents.from + 10, src: 'data-scan.mp3', volume: 0.13, dur: 200, note: 'time-lapse of the agents working' },
  // write: the report writes itself, a citation opens its source quote
  { from: S.write.from, src: 'swoosh-slow.mp3', volume: 0.2, dur: 30, note: 'cut to the report, camera glides down' },
  { from: S.write.from + WRITE_CUES.ping, src: 'click-camera.mp3', volume: 0.22, note: 'citation pinged' },
  { from: S.write.from + WRITE_CUES.pop, src: 'sparkle-touch.mp3', volume: 0.2, note: 'source quote card pops' },
  // review: spotlight on the partially supported claim, then the reviewer-loop card is traced
  { from: S.review.from, src: 'transition-soft.mp3', volume: 0.22, note: 'cut to the claims panel' },
  { from: S.review.from + REVIEW_CUES.rise, src: 'air-whoosh-powerful.mp3', volume: 0.18, note: 'claim lifts off' },
  { from: S.review.from + REVIEW_CUES.rise + 12, src: 'sparkle-wand.mp3', volume: 0.18, note: 'amber beam' },
  { from: S.review.from + REVIEW_CUES.reseat + 14, src: 'transition-snap.mp3', volume: 0.26, note: 'claim reseats' },
  { from: S.review.from + REVIEW_CUES.trace, src: 'marker-pen-line.mp3', volume: 0.6, dur: 26, note: 'pen traces "Reviewer loop"' },
  // approve: banner stamps, PDF pressed
  { from: S.approve.from, src: 'transition-soft.mp3', volume: 0.22, note: 'cut to the export page' },
  { from: S.approve.from + APPROVE_CUES.stamp + 6, src: 'hit-weak.mp3', volume: 0.3, note: 'approval banner stamps' },
  { from: S.approve.from + APPROVE_CUES.stamp + 12, src: 'sparkle-touch.mp3', volume: 0.16, note: 'check-mark ring' },
  { from: S.approve.from + APPROVE_CUES.move, src: 'swoosh-quick.mp3', volume: 0.16, note: 'camera moves to Download PDF' },
  { from: S.approve.from + APPROVE_CUES.press, src: 'switch-click-quick.mp3', volume: 0.32, note: 'Download PDF pressed' },
  // outro: riser -> impact -> sparkle
  { from: S.outro.from - 4, src: 'whoosh-swirl.mp3', volume: 0.24, note: 'flash cut, elements fly in' },
  { from: S.outro.from + stampAt - 35, src: 'power-up-electronic.mp3', volume: 0.22, dur: 36, note: 'build into the wordmark' },
  { from: S.outro.from + stampAt, src: 'impact-deep-whoosh.mp3', volume: 0.3, note: 'wordmark stamps (loudest effect)' },
  { from: S.outro.from + stampAt + 16, src: 'shimmer-sparkle-sweep.mp3', volume: 0.2, note: 'rule draws' },
];

export const Sfx: React.FC = () => (
  <>
    {SFX.map((c, i) => (
      <Sequence
        key={i}
        name={`sfx ${c.src}`}
        from={Math.max(0, c.from - (PEAK_F[c.src] ?? 0) - OUTPUT_AUDIO_OFFSET_F)}
        durationInFrames={(c.dur ?? 90) + (PEAK_F[c.src] ?? 0)}
      >
        <Audio
          src={staticFile(`audio/${c.src}`)}
          volume={(f) => c.volume * Math.min(1, Math.max(0, ((c.dur ?? 90) + (PEAK_F[c.src] ?? 0) - f) / 4))}
        />
      </Sequence>
    ))}
  </>
);
