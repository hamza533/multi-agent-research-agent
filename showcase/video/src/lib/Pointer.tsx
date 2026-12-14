// Mouse pointer for the two "press" beats (plan approval, PDF download).
import React from 'react';
import { C } from '../theme';

export const Pointer: React.FC = () => (
  <svg width="34" height="40" viewBox="0 0 34 40" style={{ filter: 'drop-shadow(0 3px 5px rgba(15,23,42,0.35))' }}>
    <path d="M3 2 L3 32 L11 25 L17 38 L23 35 L17 22 L28 22 Z" fill="#fff" stroke={C.ink} strokeWidth="2.4" strokeLinejoin="round" />
  </svg>
);
