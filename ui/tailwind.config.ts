import type { Config } from "tailwindcss";
import animate from "tailwindcss-animate";

// Scout Research design tokens, taken from the Stitch screens (docs/ui/README.md): cool
// off-white canvas, white cards, one deep indigo accent, serif for titles and report text.
const config: Config = {
  darkMode: "class",
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        primary: "#312e81",
        "primary-container": "#3730a3",
        "on-primary": "#ffffff",
        "on-primary-container": "#ffffff",
        "primary-fixed": "#e0e7ff",
        "primary-fixed-dim": "#c7d2fe",
        "on-primary-fixed": "#312e81",
        secondary: "#4338ca",
        "secondary-container": "#4f46e5",
        "on-secondary-container": "#ffffff",
        "secondary-fixed": "#eef2ff",
        "secondary-fixed-dim": "#c7d2fe",
        "on-secondary-fixed": "#3730a3",
        background: "#f6f6fb",
        surface: "#f6f6fb",
        "surface-bright": "#fbfbfe",
        "surface-container-lowest": "#ffffff",
        "surface-container-low": "#f4f4fa",
        "surface-container": "#ececf5",
        "surface-container-high": "#e7e7f2",
        "surface-container-highest": "#e0e7ff",
        "on-surface": "#0f172a",
        "on-background": "#0f172a",
        "on-surface-variant": "#475569",
        outline: "#64748b",
        "outline-variant": "#e2e2ee",
        error: "#b91c1c",
        "on-error": "#ffffff",
        "error-container": "#fef2f2",
        "on-error-container": "#991b1b",
        "inverse-surface": "#1e1b4b",
        "inverse-on-surface": "#eef2ff",
        supported: { DEFAULT: "#047857", soft: "#ecfdf5", line: "#34d399" },
        partial: { DEFAULT: "#b45309", soft: "#fffbeb", line: "#fbbf24" },
        unsupported: { DEFAULT: "#b91c1c", soft: "#fef2f2", line: "#f87171" },
      },
      borderRadius: {
        DEFAULT: "0.25rem",
        lg: "0.5rem",
        xl: "0.75rem",
        full: "9999px",
      },
      spacing: {
        "space-2xs": "0.125rem",
        "space-xs": "0.25rem",
        "space-sm": "0.5rem",
        "space-md": "0.75rem",
        "space-lg": "1rem",
        "space-xl": "1.5rem",
        "space-2xl": "2rem",
      },
      fontFamily: {
        sans: ["var(--font-inter)", "Inter", "system-ui", "sans-serif"],
        serif: ["var(--font-serif)", "Newsreader", "Georgia", "serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "ui-monospace", "monospace"],
      },
      fontSize: {
        "body-lg": ["15px", { lineHeight: "24px" }],
        "body-base": ["14px", { lineHeight: "21px" }],
        "body-sm": ["13px", { lineHeight: "19px" }],
        "headline-xl": ["30px", { lineHeight: "38px", letterSpacing: "-0.015em" }],
        "headline-lg": ["24px", { lineHeight: "31px", letterSpacing: "-0.01em" }],
        "headline-md": ["18px", { lineHeight: "25px" }],
        "label-caps": ["10.5px", { lineHeight: "15px", letterSpacing: "0.12em" }],
        "data-mono-lg": ["20px", { lineHeight: "26px", letterSpacing: "-0.02em" }],
        "data-mono-base": ["13px", { lineHeight: "18px" }],
        "data-mono-sm": ["11.5px", { lineHeight: "16px" }],
      },
      boxShadow: {
        xs: "0 1px 2px 0 rgb(15 23 42 / 0.04), 0 0 0 1px rgb(226 226 238 / 0.9)",
        glow: "0 0 0 3px rgb(99 102 241 / 0.25), 0 0 18px rgb(99 102 241 / 0.35)",
      },
      keyframes: {
        indeterminate: {
          "0%": { transform: "translateX(-100%)" },
          "100%": { transform: "translateX(250%)" },
        },
      },
      animation: {
        indeterminate: "indeterminate 1.6s ease-in-out infinite",
      },
    },
  },
  plugins: [animate],
};

export default config;
