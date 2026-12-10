/**
 * Bridges the framework-agnostic design tokens in @mygame/ui-kit into CSS custom properties so
 * both inline styles and global CSS read from one source of truth. Called once at startup.
 * Also pins the SDK's `--mg-*` theme vars to the same token values and injects the SDK's shared
 * CSS (fade-in/hover/markdown) — the hub renders the SDK widgets outside their shadow overlay.
 */
import { color, space, radius, font, motion, shadow } from '@mygame/ui-kit';
import { sdkThemeCss, SDK_OVERLAY_CSS } from '@mygame/sdk';

const toVars = (prefix: string, obj: Record<string, string | number>, unit = ''): string =>
  Object.entries(obj)
    .map(([k, v]) => `  --${prefix}-${kebab(k)}: ${typeof v === 'number' ? v + unit : v};`)
    .join('\n');

const kebab = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();

export const injectTheme = (): void => {
  const css = `:root {
${toVars('c', {
    ...color, panel: '#191a1c', panelSolid: '#111214', panelDeep: '#0d0e10',
    panelHover: '#242528', panelBorder: '#333538', textPrimary: '#f4f2ee',
    textMuted: '#a7a7a8', textInverse: '#150e0c', accent: '#ff795d', accentMuted: '#fa8e75',
  })}
${toVars('s', space, 'px')}
${toVars('r', { ...radius, sm: 2, md: 3, lg: 5 }, 'px')}
${toVars('sh', shadow)}
  --font-family: ${font.family};
  --font-mono: ${font.mono};
${toVars('fs', font.size, 'px')}
  --motion-fast: ${motion.fast};
  --motion-base: ${motion.base};
  --motion-slow: ${motion.slow};
  --motion-phase: ${motion.phaseTransition};
}

${sdkThemeCss(':root')}
:root {
  --mg-surface: var(--c-panel-solid);
  --mg-surface-deep: var(--c-panel-deep);
  --mg-surface-raised: var(--c-panel-hover);
  --mg-border: var(--c-panel-border);
  --mg-text: var(--c-text-primary);
  --mg-text-muted: var(--c-text-muted);
  --mg-row-hover: var(--c-panel-hover);
  --mg-accent: #d6614c;
  --mg-accent-muted: #b94a36;
  --mg-accent-soft: #d6614c2b;
  --mg-bubble-out: #a44130;
  --mg-bubble-in: var(--c-panel-hover);
  --mg-unread: var(--c-accent);
  --mg-r-sm: var(--r-sm);
  --mg-r-md: var(--r-md);
  --mg-r-lg: var(--r-lg);
  --mg-r-pill: 4px;
}

${SDK_OVERLAY_CSS}`;
  const style = document.createElement('style');
  style.id = 'gamehub-theme';
  style.textContent = css;
  document.head.appendChild(style);
};
