// A region of a full-page 2x texture, drawn at CSS size (1 page px = 1 box px).
import React from 'react';
import { Img, staticFile } from 'remotion';

export type CropSpec = { src: string; pageH: number; x: number; y: number; w: number; h: number };

export const Crop: React.FC<{ c: CropSpec; style?: React.CSSProperties }> = ({ c, style }) => (
  <div style={{ position: 'relative', width: c.w, height: c.h, overflow: 'hidden', ...style }}>
    <Img
      src={staticFile(c.src)}
      style={{ position: 'absolute', left: -c.x, top: -c.y, width: 1920, height: c.pageH, maxWidth: 'none' }}
    />
  </div>
);
