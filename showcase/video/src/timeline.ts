// The voice-over drives the timeline: every shot is as long as its narration plus breathing room,
// and story beats land on the words that name them. SHOTS is the single source of truth;
// subtitles, cuts and SFX derive from it.
import type React from 'react';
import vo from '../public/vo/durations.json';
import script from '../vo/script.json';
import { SceneProblem, PILE_LAST_LAND } from './scenes/SceneProblem';
import { SceneBrand } from './scenes/SceneBrand';
import { SceneAsk, ASK_TYPE } from './scenes/SceneAsk';
import { ScenePlan, PLAN_CUES } from './scenes/ScenePlan';
import { SceneAgents, agentsDuration } from './scenes/SceneAgents';
import { SceneWrite, WRITE_CUES } from './scenes/SceneWrite';
import { SceneReview, REVIEW_CUES } from './scenes/SceneReview';
import { SceneApprove, APPROVE_CUES } from './scenes/SceneApprove';
import { SceneOutro, outroDuration } from './scenes/SceneOutro';

export const FPS = 30;
type LineId = keyof typeof vo;
const f = (id: LineId) => Math.ceil((vo as Record<string, number>)[id] * FPS);

export type ShotName = 'problem' | 'brand' | 'ask' | 'plan' | 'agents' | 'write' | 'review' | 'approve' | 'outro';

type Shot = {
  duration: number;
  Comp: React.FC<any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  props?: Record<string, number>;
  lines: { id: LineId; at: number; top?: boolean }[]; // voice lines, shot-relative start frames
};

// "…no quick way to tell which claims are really backed up" — the "?" marks land on that phrase
const questionAt = 10 + Math.round(f('01-problem') * 0.62);
const stampAt = 6 + f('09-outcome') + 16;
const agentsDur = agentsDuration(6 + f('05-agents'));

const SHOT_LIST: [ShotName, Shot][] = [
  ['problem', { duration: Math.max(10 + f('01-problem') + 22, PILE_LAST_LAND + 60), Comp: SceneProblem, props: { questionAt }, lines: [{ id: '01-problem', at: 10 }] }],
  ['brand', { duration: Math.max(12 + f('02-meet') + 36, 96), Comp: SceneBrand, lines: [{ id: '02-meet', at: 12 }] }],
  ['ask', { duration: Math.max(6 + f('03-ask') + 24, ASK_TYPE.radio + 24), Comp: SceneAsk, lines: [{ id: '03-ask', at: 6 }] }],
  // the plan bar is docked at the bottom of the window, so this subtitle sits at the top
  ['plan', { duration: Math.max(6 + f('04-plan') + 20, PLAN_CUES.press + 30), Comp: ScenePlan, lines: [{ id: '04-plan', at: 6, top: true }] }],
  ['agents', { duration: agentsDur, Comp: SceneAgents, props: { duration: agentsDur }, lines: [{ id: '05-agents', at: 6 }] }],
  ['write', { duration: Math.max(6 + f('06-write') + 30, WRITE_CUES.pop + 74), Comp: SceneWrite, lines: [{ id: '06-write', at: 6 }] }],
  ['review', { duration: Math.max(6 + f('07-review') + 30, REVIEW_CUES.trace + 52), Comp: SceneReview, lines: [{ id: '07-review', at: 6 }] }],
  ['approve', { duration: Math.max(6 + f('08-approve') + 30, APPROVE_CUES.press + 40), Comp: SceneApprove, lines: [{ id: '08-approve', at: 6 }] }],
  [
    'outro',
    {
      duration: outroDuration(stampAt, f('10-brand')),
      Comp: SceneOutro,
      props: { stampAt, duration: outroDuration(stampAt, f('10-brand')) },
      lines: [
        { id: '09-outcome', at: 6 },
        { id: '10-brand', at: stampAt + 8 }, // after the stamp's impact, so the name isn't masked
      ],
    },
  ],
];

export const SHOTS = (() => {
  let from = 0;
  const out = {} as Record<ShotName, Shot & { from: number }>;
  for (const [name, shot] of SHOT_LIST) {
    out[name] = { ...shot, from };
    from += shot.duration;
  }
  return out;
})();

export const TOTAL_FRAMES = Object.values(SHOTS).reduce((n, s) => n + s.duration, 0);

export const VO_LINES = Object.values(SHOTS).flatMap((s) =>
  s.lines.map((l) => ({ id: l.id, from: s.from + l.at, duration: f(l.id), top: !!l.top })),
);

// Subtitles = the spoken words. Long lines are split at a sentence or comma break near the
// middle, each half timed by its share of characters.
const TEXT = Object.fromEntries(script.lines.map((l) => [l.id, l.text])) as Record<string, string>;
const MAX = 46; // ~1,300 px at 56 px Inter: fits the frame with margins

function split(text: string): string[] {
  if (text.length <= MAX) return [text];
  const mid = text.length / 2;
  const ok = (i: number) => i >= 14 && text.length - i >= 14;
  const punct = [...text.matchAll(/[.,:] /g)].map((m) => (m.index ?? 0) + 1).filter(ok);
  const spaces = [...text.matchAll(/ /g)].map((m) => m.index ?? 0).filter(ok);
  const near = (list: number[]) => list.reduce((best, b) => (Math.abs(b - mid) < Math.abs(best - mid) ? b : best), -1e9);
  let at = near(punct);
  if (!punct.length || Math.abs(at - mid) > text.length * 0.3) at = near(spaces);
  return [...split(text.slice(0, at).trim()), ...split(text.slice(at).trim())];
}

// One subtitle pill per spoken line; its text swaps in place at each split. The closing line has
// no subtitle, and neither does "Meet Scout Research.": the wordmark is already on screen.
export const SUBTITLES = VO_LINES.filter((line) => line.id !== '10-brand' && line.id !== '02-meet').map((line) => {
  const texts = split(TEXT[line.id]);
  const total = texts.reduce((n, p) => n + p.length, 0);
  let at = 0;
  const parts = texts.map((text) => {
    const part = { text, at };
    at += Math.round((line.duration * text.length) / total);
    return part;
  });
  return { from: line.from, duration: line.duration + 8, parts, top: line.top };
});

// Cool-white flashes straddling hard cuts (Sequence from = cut − 5).
export const FLASH_CUTS: number[] = [SHOTS.brand.from, SHOTS.agents.from, SHOTS.outro.from];
