// "Meet Scout Research" — blur-slide (demos/typography/blur-slide) on the logo and wordmark only:
// y + blur + opacity on one shared p, outCubic, tight letter stagger; the mark lands by ~f40,
// then holds >= 1 s (R1) while the voice says the name. Wordmark in the product's serif
// (Newsreader, the face of every page title in the app).
import React from 'react';
import { AbsoluteFill, useCurrentFrame } from 'remotion';
import { E, lerp, seg } from '../lib/motion';
import { C, LogoMark, SERIF } from '../theme';

const WORD = 'Scout Research'.split('');

export const SceneBrand: React.FC = () => {
  const frame = useCurrentFrame();
  const t = Math.min(1, frame / 40);
  const pLogo = seg(t, 0, 0.55, E.outCubic);
  const tWord = seg(t, 0.12, 1);
  return (
    <AbsoluteFill
      style={{
        background: `radial-gradient(1400px 800px at 50% 46%, #ffffff 0%, ${C.bg} 55%, ${C.primaryFaint} 100%)`,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 44, marginTop: -60 }}>
        <span
          style={{
            display: 'inline-block',
            opacity: pLogo,
            transform: `translateY(${lerp(pLogo, 60, 0)}px)`,
            filter: `blur(${(1 - pLogo) * 18}px)`,
          }}
        >
          <LogoMark size={160} />
        </span>
        <div style={{ display: 'flex', fontFamily: SERIF, fontWeight: 600, fontSize: 168, letterSpacing: '-0.025em', color: C.ink, whiteSpace: 'pre' }}>
          {WORD.map((ch, i) => {
            const p = seg(tWord, i * 0.035, i * 0.035 + 0.5, E.outCubic);
            return (
              <span
                key={i}
                style={{
                  display: 'inline-block',
                  opacity: p,
                  transform: `translateY(${lerp(p, 60, 0)}px)`,
                  filter: `blur(${(1 - p) * 18}px)`,
                }}
              >
                {ch}
              </span>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};
