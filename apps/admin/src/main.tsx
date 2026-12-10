import { sdkThemeCss } from '@mygame/sdk';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Self-hosted Inter Variable (latin + cyrillic subsets via unicode-range) — the ui-kit `font.family`
// token names 'Inter Variable' first; without this import it silently falls back to system fonts.
import '@fontsource-variable/inter';
import './index.css';
import { App } from './App.js';

const theme = document.createElement('style');
theme.textContent = sdkThemeCss();
document.head.appendChild(theme);

const rootEl = document.getElementById('root');
if (!rootEl) throw new Error('#root not found');

createRoot(rootEl).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
