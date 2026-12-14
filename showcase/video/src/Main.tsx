import React from 'react';
import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { Caption, FlashCut } from './lib/Overlays';
import { Sfx } from './sfx';
import { C, useFonts } from './theme';
import { FLASH_CUTS, SHOTS, SUBTITLES, VO_LINES } from './timeline';

export { TOTAL_FRAMES } from './timeline';

export const Main: React.FC<{ sfx?: boolean; subtitles?: boolean }> = ({ sfx = true, subtitles = true }) => {
  useFonts();
  return (
    <AbsoluteFill style={{ backgroundColor: C.bg }}>
      {Object.entries(SHOTS).map(([name, s]) => (
        <Sequence key={name} name={name} from={s.from} durationInFrames={s.duration}>
          <s.Comp {...(s.props ?? {})} />
        </Sequence>
      ))}
      {subtitles
        ? SUBTITLES.map((c, i) => (
            <Sequence key={`sub-${i}`} name={`subtitle ${i + 1}`} from={c.from} durationInFrames={c.duration}>
              <Caption parts={c.parts} duration={c.duration} top={c.top} />
            </Sequence>
          ))
        : null}
      {FLASH_CUTS.map((cut, i) => (
        <Sequence key={`flash-${i}`} name="flash" from={cut - 5} durationInFrames={10}>
          <FlashCut duration={10} />
        </Sequence>
      ))}
      {VO_LINES.map((l) => (
        <Sequence key={l.id} name={`voice ${l.id}`} from={l.from} durationInFrames={l.duration + 6}>
          <Audio src={staticFile(`vo/${l.id}.wav`)} volume={1.5} />
        </Sequence>
      ))}
      {sfx ? <Sfx /> : null}
    </AbsoluteFill>
  );
};
