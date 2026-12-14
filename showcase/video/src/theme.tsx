// Design tokens taken from ui/tailwind.config.ts and ui/app/layout.tsx (Scout Research).
import React, { useEffect, useState } from 'react';
import { continueRender, delayRender } from 'remotion';

export const C = {
  bg: '#f6f6fb',
  surfaceLow: '#f4f4fa',
  surface: '#ececf5',
  card: '#ffffff',
  ink: '#0f172a',
  muted: '#475569',
  outline: '#e2e2ee',
  outlineStrong: '#c7d2fe',
  primary: '#312e81',
  primaryContainer: '#3730a3',
  secondary: '#4338ca',
  primarySoft: '#e0e7ff',
  primaryFaint: '#eef2ff',
  supported: '#047857',
  supportedLine: '#34d399',
  supportedSoft: '#ecfdf5',
  partial: '#b45309',
  partialLine: '#fbbf24',
  partialSoft: '#fffbeb',
  unsupported: '#b91c1c',
};

export const INTER = 'Inter, system-ui, sans-serif';
export const SERIF = 'Newsreader, Georgia, serif';
export const MONO = '"JetBrains Mono", ui-monospace, monospace';

const FONT_CSS =
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400;0,6..72,500;0,6..72,600;1,6..72,400&family=JetBrains+Mono:wght@500;600&display=block';

/** Loads the product's fonts before the first frame renders. */
export const useFonts = () => {
  const [handle] = useState(() => delayRender('Loading fonts'));
  useEffect(() => {
    const done = () => continueRender(handle);
    if (document.querySelector('link[data-showcase-fonts]')) {
      document.fonts.ready.then(done);
      return;
    }
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = FONT_CSS;
    link.dataset.showcaseFonts = '1';
    link.onload = () => {
      Promise.all([
        document.fonts.load(`500 40px Inter`),
        document.fonts.load(`600 40px Inter`),
        document.fonts.load(`700 40px Inter`),
        document.fonts.load(`500 40px Newsreader`),
        document.fonts.load(`600 40px Newsreader`),
        document.fonts.load(`italic 400 40px Newsreader`),
        document.fonts.load(`500 40px "JetBrains Mono"`),
      ])
        .then(done)
        .catch(done);
    };
    link.onerror = done;
    document.head.appendChild(link);
  }, [handle]);
};

/** The product logo: indigo rounded square with lucide's Telescope icon (app-shell.tsx). */
export const LogoMark: React.FC<{ size: number }> = ({ size }) => (
  <span
    style={{
      width: size,
      height: size,
      borderRadius: size * 0.25,
      background: C.primaryContainer,
      color: '#fff',
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      boxShadow: `0 ${size * 0.06}px ${size * 0.18}px rgba(49,46,129,0.3)`,
      flexShrink: 0,
    }}
  >
    <svg
      width={size * 0.5}
      height={size * 0.5}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m10.065 12.493-6.18 1.318a.934.934 0 0 1-1.108-.702l-.537-2.15a1.07 1.07 0 0 1 .691-1.265l13.504-4.44" />
      <path d="m13.56 11.747 4.332-.924" />
      <path d="m16 21-3.105-6.21" />
      <path d="M16.485 5.94a2 2 0 0 1 1.455-2.425l1.09-.272a1 1 0 0 1 1.212.727l1.515 6.06a1 1 0 0 1-.727 1.213l-1.09.272a2 2 0 0 1-2.425-1.455z" />
      <path d="m6.158 8.633 1.114 4.456" />
      <path d="m8 21 3.105-6.21" />
      <circle cx="12" cy="13" r="2" />
    </svg>
  </span>
);

/** Scout Research wordmark lockup: logo + serif name, as on the sidebar but larger. */
export const Wordmark: React.FC<{ size: number }> = ({ size }) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: size * 0.26 }}>
    <LogoMark size={size} />
    <span style={{ fontFamily: SERIF, fontWeight: 600, fontSize: size * 1.04, letterSpacing: '-0.02em', color: C.ink, lineHeight: 1 }}>
      Scout Research
    </span>
  </div>
);
