/* Compiles validated skin definitions to candidate CSS. This does not admit
   a skin to the release registry or certify rendered conformance. */
'use strict';
const fs = require('fs');
const { validate } = require('./skin-definition');

/* Edge lighting is inset paint. The existing border, padding and target
   geometry stay component-owned. Focus and forced-colour rules stay there
   too. Colours consume the effective palette, including host overrides. */
/* A soft material's pushed fill: the deep fill, tinted toward the accent by
   the given percentage in light and not at all in dark. */
const pushed = tint => 'color-mix(in srgb, var(--accent) calc(' + tint + '% * var(--relief-tint)), var(--relief-pushed-hard))';

const BEVEL = {
  'raise-grad': 'var(--surface-alt)',
  'raise-grad-hover': 'color-mix(in srgb, var(--text) 6%, var(--surface-alt))',
  'raise-active-bg': 'color-mix(in srgb, var(--shade) 15%, var(--surface-alt))',
  'raise-border': 'color-mix(in srgb, var(--text) 65%, var(--surface))',
  'raise-border-hover': 'var(--text)',
  'raise-shadow': 'inset 1px 1px 0 var(--light), inset -1px -1px 0 var(--shade)',
  'raise-active-shadow': 'inset 1px 1px 0 var(--shade), inset -1px -1px 0 var(--light)',
  'entry-shadow': 'inset 1px 1px 0 var(--shade), inset -1px -1px 0 var(--light)',
  'recess-shadow': 'inset 0 1px 0 var(--shade)',
  'shadow-card': '1px 1px 0 var(--shade)',
  'shadow-dialog': '2px 2px 0 var(--shade)',
  'overlay-shadow': '2px 2px 0 var(--shade)',
  'toast-shadow': '2px 2px 0 var(--shade)',
  'tooltip-shadow': '1px 1px 0 var(--shade)',
  'surface-edge-shadow': 'inset 0 1px 0 var(--light)',
  'primary-fill': 'var(--accent)',
  'primary-hover-fill': 'var(--accent-hover)',
  'danger-hover-fill': 'var(--danger)',
  'danger-rest-fg': 'color-mix(in srgb, var(--danger) 80%, var(--text))',
  'focus-ring': 'color-mix(in srgb, var(--accent) 85%, var(--surface))',
  'focus-ring-width': '2px',
  'win-chrome-focus-shadow': '0 0 0 2px #fff, 0 0 0 3px #000',
  'tb-focus-ring': 'var(--tb-fg)',
  'focus-ring-danger': 'color-mix(in srgb, var(--danger) 80%, var(--text))',
  'shadow-btn-primary': 'inset 1px 1px 0 var(--light), inset -1px -1px 0 var(--shade)',
  'primary-active-shadow': 'inset 1px 1px 0 var(--shade), inset -1px -1px 0 var(--light)',
  'primary-pressed-shadow': 'inset 1px 1px 0 var(--shade), inset -1px -1px 0 var(--light)',
  'dismiss-radius': '0px',
  'win-shadow': '2px 2px 0 var(--shade)',
  'win-shadow-active': '3px 3px 0 var(--shade)',
  'win-active-shadow': 'inset 0 1px 0 var(--light)',
  'win-active-bg': 'linear-gradient(to right, var(--accent), var(--accent-hover))',
  'win-active-fg': 'var(--on-accent)',
  'snap-current-shadow': 'inset 1px 1px 0 var(--shade), inset -1px -1px 0 var(--light)',
  'tb-grad': 'var(--tb-bg)',
  'tb-chip': 'color-mix(in srgb, var(--tb-fg) 12%, var(--tb-bg))',
  'tb-chip-shadow': 'inset 1px 1px 0 var(--tb-fg), inset -1px -1px 0 var(--shade)',
  'tb-active-shadow': 'inset 1px 1px 0 var(--shade), inset -1px -1px 0 var(--tb-fg)',
  'tb-toggle-active-shadow': 'inset 1px 1px 0 var(--shade), inset -1px -1px 0 var(--tb-fg)'
};

/* Gel keeps gloss in component-owned surfaces. No texture crosses text or
   changes layout, and control geometry remains identical to Standard. */
const GEL = {
  'raise-grad': 'linear-gradient(to bottom, color-mix(in srgb, var(--light) 30%, var(--surface-alt)) 0%, var(--surface) 48%, var(--surface-alt) 49%, color-mix(in srgb, var(--accent) 8%, var(--surface-alt)) 100%)',
  'raise-grad-hover': 'linear-gradient(to bottom, color-mix(in srgb, var(--light) 35%, var(--surface-alt)), var(--surface) 48%, color-mix(in srgb, var(--accent) 12%, var(--surface-alt)) 49%, var(--surface-alt))',
  'raise-active-bg': pushed(16),
  'raise-border': 'color-mix(in srgb, var(--text) 65%, var(--surface))',
  'raise-border-hover': 'var(--text)',
  'raise-shadow': 'inset 0 1px 0 color-mix(in srgb, var(--light) 75%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--shade) 20%, transparent), 0 1px 2px color-mix(in srgb, var(--shade) 25%, transparent)',
  'raise-active-shadow': 'inset 0 1px 3px color-mix(in srgb, var(--shade) 45%, transparent)',
  'entry-shadow': 'inset 0 1px 3px color-mix(in srgb, var(--shade) 30%, transparent)',
  'primary-fill': 'linear-gradient(to bottom, var(--accent-hover), var(--accent) 48%, var(--accent-hover) 49%, var(--accent))',
  'primary-hover-fill': 'var(--accent-hover)',
  'primary-active-shadow': 'inset 0 2px 3px color-mix(in srgb, var(--shade) 55%, transparent)',
  'primary-pressed-shadow': 'inset 0 2px 3px color-mix(in srgb, var(--shade) 55%, transparent)',
  'danger-hover-fill': 'var(--danger)',
  'danger-rest-fg': 'color-mix(in srgb, var(--danger) 80%, var(--text))',
  'focus-ring': 'color-mix(in srgb, var(--accent) 85%, var(--surface))',
  'focus-ring-width': '2px',
  'focus-ring-danger': 'color-mix(in srgb, var(--danger) 80%, var(--text))',
  'win-chrome-focus-shadow': '0 0 0 2px #fff, 0 0 0 3px #000',
  'tb-focus-ring': 'var(--tb-fg)',
  'win-active-bg': 'repeating-linear-gradient(to bottom, transparent 0px, transparent 2px, color-mix(in srgb, var(--text) 4%, transparent) 2px, color-mix(in srgb, var(--text) 4%, transparent) 3px), linear-gradient(var(--surface), var(--surface-alt))',
  'win-active-fg': 'var(--text)',
  'win-active-shadow': 'inset 0 1px 0 color-mix(in srgb, var(--light) 65%, transparent)',
  'win-active-border': 'var(--raise-border)',
  'dismiss-radius': '50%',
  'button-radius': '999px',
  'win-button-radius': '999px'
};

/* Glaze uses softly lit controls and saturated title chrome. These paints
   inherit the effective palette without changing typography or geometry. */
const GLAZE = {
  'raise-grad': 'linear-gradient(to bottom, var(--surface), color-mix(in srgb, var(--accent) 5%, var(--surface-alt)))',
  'raise-grad-hover': 'linear-gradient(to bottom, var(--surface), color-mix(in srgb, var(--accent) 15%, var(--surface-alt)))',
  'raise-active-bg': pushed(18),
  'raise-border': 'color-mix(in srgb, var(--text) 65%, var(--surface))',
  'raise-border-hover': 'var(--accent)',
  'raise-shadow': 'inset 0 1px 0 color-mix(in srgb, var(--light) 70%, transparent), inset 0 -2px 0 color-mix(in srgb, var(--shade) 15%, transparent), 0 1px 2px color-mix(in srgb, var(--shade) 20%, transparent)',
  'raise-active-shadow': 'inset 0 2px 3px color-mix(in srgb, var(--shade) 40%, transparent)',
  'entry-shadow': 'inset 0 1px 2px color-mix(in srgb, var(--shade) 25%, transparent)',
  'primary-fill': 'linear-gradient(var(--accent), var(--accent-hover))',
  'primary-hover-fill': 'var(--accent-hover)',
  'primary-active-shadow': 'inset 0 2px 4px color-mix(in srgb, var(--shade) 45%, transparent)',
  'primary-pressed-shadow': 'inset 0 2px 4px color-mix(in srgb, var(--shade) 45%, transparent)',
  'danger-hover-fill': 'var(--danger)',
  'danger-rest-fg': 'color-mix(in srgb, var(--danger) 80%, var(--text))',
  'focus-ring': 'color-mix(in srgb, var(--accent) 85%, var(--surface))',
  'focus-ring-width': '2px',
  'focus-ring-danger': 'color-mix(in srgb, var(--danger) 80%, var(--text))',
  'win-chrome-focus-shadow': '0 0 0 2px #fff, 0 0 0 3px #000',
  'tb-focus-ring': 'var(--tb-fg)',
  'win-active-bg': 'linear-gradient(to bottom, var(--accent-hover) 0%, var(--accent) 18%, var(--accent-hover) 88%, var(--accent) 100%)',
  'win-active-fg': 'var(--on-accent)',
  'win-active-border': 'var(--accent-hover)',
  'win-active-shadow': 'inset 0 1px 0 color-mix(in srgb, var(--light) 70%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--shade) 35%, transparent)',
  'button-radius': '4px',
  'win-button-radius': '4px',
  'dismiss-radius': '4px'
};

/* New treatments share contrast-safe boundaries and focus paint. Each owns
   its depth cues; none changes the component's box or semantic palette. */
const MATERIAL = {
  'raise-border': 'color-mix(in srgb, var(--text) 65%, var(--surface))',
  'raise-border-hover': 'var(--text)',
  'primary-fill': 'var(--accent)',
  'primary-hover-fill': 'var(--accent-hover)',
  'danger-hover-fill': 'var(--danger)',
  'danger-rest-fg': 'color-mix(in srgb, var(--danger) 80%, var(--text))',
  'focus-ring': 'color-mix(in srgb, var(--accent) 85%, var(--surface))',
  'focus-ring-width': '2px',
  'focus-ring-danger': 'color-mix(in srgb, var(--danger) 80%, var(--text))',
  'win-chrome-focus-shadow': '0 0 0 2px #fff, 0 0 0 3px #000',
  'tb-focus-ring': 'var(--tb-fg)',
  'win-active-fg': 'var(--text)',
  'win-active-border': 'var(--accent)',
  'button-radius': 'var(--radius-sm)',
  'win-button-radius': 'var(--radius-sm)',
  'dismiss-radius': 'var(--radius-sm)'
};

const MATTE = {
  ...MATERIAL,
  'raise-grad': 'var(--surface-alt)',
  'raise-grad-hover': 'color-mix(in srgb, var(--text) 6%, var(--surface-alt))',
  'raise-active-bg': pushed(12),
  'raise-shadow': '0 1px 1px color-mix(in srgb, var(--shade) 24%, transparent)',
  'raise-active-shadow': 'inset 0 1px 2px color-mix(in srgb, var(--shade) 28%, transparent)',
  'entry-shadow': 'inset 0 1px 2px color-mix(in srgb, var(--shade) 22%, transparent)',
  'recess-shadow': 'inset 0 1px 2px color-mix(in srgb, var(--shade) 18%, transparent)',
  'surface-edge-shadow': '0 1px 1px color-mix(in srgb, var(--shade) 24%, transparent)',
  'shadow-card': '0 2px 5px color-mix(in srgb, var(--shade) 16%, transparent)',
  'shadow-dialog': '0 8px 24px color-mix(in srgb, var(--shade) 26%, transparent)',
  'overlay-shadow': '0 4px 14px color-mix(in srgb, var(--shade) 24%, transparent)',
  'toast-shadow': '0 3px 10px color-mix(in srgb, var(--shade) 24%, transparent)',
  'tooltip-shadow': '0 2px 5px color-mix(in srgb, var(--shade) 24%, transparent)',
  'shadow-btn-primary': '0 1px 1px color-mix(in srgb, var(--shade) 24%, transparent)',
  'primary-active-shadow': 'inset 0 1px 2px color-mix(in srgb, var(--shade) 30%, transparent)',
  'primary-pressed-shadow': 'inset 0 1px 2px color-mix(in srgb, var(--shade) 30%, transparent)',
  'win-active-bg': 'color-mix(in srgb, var(--accent) 12%, var(--surface-alt))',
  'win-active-shadow': 'none',
  'win-shadow': '0 4px 12px color-mix(in srgb, var(--shade) 22%, transparent)',
  'win-shadow-active': '0 8px 24px color-mix(in srgb, var(--shade) 32%, transparent)',
  'tb-grad': 'var(--tb-bg)',
  'tb-chip': 'color-mix(in srgb, var(--tb-fg) 10%, var(--tb-bg))',
  'tb-chip-shadow': '0 1px 1px color-mix(in srgb, var(--shade) 24%, transparent)',
  'tb-active-shadow': 'inset 0 1px 2px color-mix(in srgb, var(--shade) 30%, transparent)',
  'tb-toggle-active-shadow': 'inset 0 1px 2px color-mix(in srgb, var(--shade) 30%, transparent)'
};

const INK = {
  ...MATERIAL,
  'raise-grad': 'var(--surface)',
  'raise-grad-hover': 'color-mix(in srgb, var(--text) 6%, var(--surface))',
  'raise-active-bg': 'var(--relief-pushed)',
  'raise-border': 'var(--text)',
  'raise-shadow': '1px 1px 0 var(--text)',
  'raise-active-shadow': 'inset 1px 1px 0 var(--text)',
  'entry-shadow': 'inset 1px 1px 0 var(--text)',
  'recess-shadow': 'inset 0 1px 0 var(--text)',
  'surface-edge-shadow': '0 1px 0 var(--text)',
  'shadow-card': '2px 2px 0 var(--text)',
  'shadow-dialog': '5px 5px 0 var(--text)',
  'overlay-shadow': '3px 3px 0 var(--text)',
  'toast-shadow': '3px 3px 0 var(--text)',
  'tooltip-shadow': '2px 2px 0 var(--text)',
  'shadow-btn-primary': '1px 1px 0 var(--text)',
  'primary-active-shadow': 'inset 1px 1px 0 var(--text)',
  'primary-pressed-shadow': 'inset 1px 1px 0 var(--text)',
  'win-active-bg': 'var(--surface)',
  'win-active-shadow': 'inset 0 -2px 0 var(--accent)',
  'win-shadow': '3px 3px 0 var(--text)',
  'win-shadow-active': '5px 5px 0 var(--text)',
  'snap-current-shadow': 'inset 1px 1px 0 var(--text)',
  'tb-grad': 'var(--tb-bg)',
  'tb-chip': 'var(--tb-bg)',
  'tb-chip-shadow': '1px 1px 0 var(--tb-fg)',
  'tb-active-shadow': 'inset 1px 1px 0 var(--tb-fg)',
  'tb-toggle-active-shadow': 'inset 1px 1px 0 var(--tb-fg)'
};

const ALLOY = {
  ...MATERIAL,
  'raise-grad': 'linear-gradient(to bottom, var(--surface), color-mix(in srgb, var(--text) 9%, var(--surface-alt)))',
  'raise-grad-hover': 'linear-gradient(to bottom, var(--surface), color-mix(in srgb, var(--accent) 12%, var(--surface-alt)))',
  'raise-active-bg': pushed(14),
  'raise-shadow': 'inset 0 1px 0 var(--light), inset 0 -1px 0 color-mix(in srgb, var(--shade) 35%, transparent), 0 1px 2px color-mix(in srgb, var(--shade) 30%, transparent)',
  'raise-active-shadow': 'inset 0 2px 3px color-mix(in srgb, var(--shade) 45%, transparent)',
  'entry-shadow': 'inset 0 2px 2px color-mix(in srgb, var(--shade) 30%, transparent), inset 0 -1px 0 var(--light)',
  'recess-shadow': 'inset 0 1px 2px color-mix(in srgb, var(--shade) 35%, transparent)',
  'surface-edge-shadow': 'inset 0 1px 0 var(--light)',
  'shadow-card': '0 1px 0 color-mix(in srgb, var(--light) 70%, transparent), 0 3px 6px color-mix(in srgb, var(--shade) 25%, transparent)',
  'shadow-dialog': '0 12px 30px color-mix(in srgb, var(--shade) 40%, transparent)',
  'overlay-shadow': '0 6px 16px color-mix(in srgb, var(--shade) 35%, transparent)',
  'toast-shadow': '0 4px 12px color-mix(in srgb, var(--shade) 35%, transparent)',
  'tooltip-shadow': '0 2px 5px color-mix(in srgb, var(--shade) 35%, transparent)',
  'shadow-btn-primary': 'inset 0 1px 0 color-mix(in srgb, var(--light) 50%, transparent), 0 1px 2px color-mix(in srgb, var(--shade) 30%, transparent)',
  'primary-active-shadow': 'inset 0 2px 3px color-mix(in srgb, var(--shade) 45%, transparent)',
  'primary-pressed-shadow': 'inset 0 2px 3px color-mix(in srgb, var(--shade) 45%, transparent)',
  'win-active-bg': 'linear-gradient(to bottom, var(--surface), color-mix(in srgb, var(--accent) 16%, var(--surface-alt)))',
  'win-active-shadow': 'inset 0 1px 0 var(--light), inset 0 -1px 0 color-mix(in srgb, var(--shade) 35%, transparent)',
  'win-shadow': '0 3px 8px color-mix(in srgb, var(--shade) 35%, transparent)',
  'win-shadow-active': '0 8px 24px color-mix(in srgb, var(--shade) 45%, transparent)',
  'tb-grad': 'linear-gradient(to bottom, color-mix(in srgb, var(--tb-fg) 6%, var(--tb-bg)), var(--tb-bg))',
  'tb-chip': 'linear-gradient(to bottom, color-mix(in srgb, var(--tb-fg) 16%, var(--tb-bg)), color-mix(in srgb, var(--tb-fg) 8%, var(--tb-bg)))',
  'tb-chip-shadow': 'inset 0 1px 0 color-mix(in srgb, var(--tb-fg) 45%, transparent), 0 1px 1px color-mix(in srgb, var(--shade) 35%, transparent)',
  'tb-active-shadow': 'inset 0 2px 3px color-mix(in srgb, var(--shade) 45%, transparent)',
  'tb-toggle-active-shadow': 'inset 0 2px 3px color-mix(in srgb, var(--shade) 45%, transparent)'
};

/* Alloy Bold inherits the shared Standard active-title formulas in both
   modes while retaining Alloy's component treatment. */
const ALLOY_BOLD = {
  ...Object.fromEntries(Object.entries(ALLOY).filter(([key]) =>
    !['win-active-bg', 'win-active-fg', 'win-active-border', 'win-active-shadow'].includes(key))),
  'win-close-hover-fg': 'color-mix(in srgb, var(--danger) 40%, var(--text))'
};

const GLASS = {
  ...MATERIAL,
  'focus-ring': 'color-mix(in srgb, var(--accent) 90%, var(--surface))',
  'raise-grad': 'linear-gradient(to bottom, var(--surface), color-mix(in srgb, var(--accent) 6%, var(--surface-alt)))',
  'raise-grad-hover': 'linear-gradient(to bottom, var(--surface), color-mix(in srgb, var(--accent) 14%, var(--surface-alt)))',
  'raise-active-bg': pushed(16),
  'raise-shadow': 'inset 0 1px 0 var(--light), inset 0 -1px 0 color-mix(in srgb, var(--light) 30%, transparent), 0 2px 4px color-mix(in srgb, var(--shade) 24%, transparent)',
  'raise-active-shadow': 'inset 0 1px 4px color-mix(in srgb, var(--shade) 35%, transparent)',
  'entry-shadow': 'inset 0 1px 3px color-mix(in srgb, var(--shade) 28%, transparent)',
  'recess-shadow': 'inset 0 1px 3px color-mix(in srgb, var(--shade) 24%, transparent)',
  'surface-edge-shadow': 'inset 0 1px 0 var(--light)',
  'shadow-card': '0 -1px 0 color-mix(in srgb, var(--light) 65%, transparent), 0 4px 12px color-mix(in srgb, var(--shade) 18%, transparent)',
  'shadow-dialog': '0 -1px 0 color-mix(in srgb, var(--light) 65%, transparent), 0 18px 48px color-mix(in srgb, var(--shade) 35%, transparent)',
  'overlay-shadow': '0 -1px 0 color-mix(in srgb, var(--light) 65%, transparent), 0 10px 32px color-mix(in srgb, var(--shade) 30%, transparent)',
  'toast-shadow': '0 -1px 0 color-mix(in srgb, var(--light) 65%, transparent), 0 6px 18px color-mix(in srgb, var(--shade) 28%, transparent)',
  'tooltip-shadow': '0 3px 10px color-mix(in srgb, var(--shade) 28%, transparent)',
  'shadow-btn-primary': 'inset 0 1px 0 color-mix(in srgb, var(--light) 65%, transparent), 0 2px 4px color-mix(in srgb, var(--shade) 24%, transparent)',
  'primary-active-shadow': 'inset 0 1px 4px color-mix(in srgb, var(--shade) 40%, transparent)',
  'primary-pressed-shadow': 'inset 0 1px 4px color-mix(in srgb, var(--shade) 40%, transparent)',
  'win-active-bg': 'linear-gradient(to bottom, var(--surface), color-mix(in srgb, var(--accent) 12%, var(--surface-alt)))',
  'win-active-shadow': 'inset 0 1px 0 var(--light)',
  'win-shadow': 'inset 0 1px 0 var(--light), 0 8px 24px color-mix(in srgb, var(--shade) 28%, transparent)',
  'win-shadow-active': 'inset 0 1px 0 var(--light), 0 18px 48px color-mix(in srgb, var(--shade) 40%, transparent)'
};

/* Every treatment takes the shared control relief from pudl.css and keeps
   its own faces. A pushed face darkens from the same base in each. Bevel
   adds the relief to its hard edges. Ink is flat by design, so it deepens
   its hard offsets instead. */
const DEPTH = {
  'raise-shadow': 'var(--relief-raise)',
  'raise-active-shadow': 'var(--relief-press)',
  'shadow-btn-primary': 'var(--relief-raise)',
  'primary-active-shadow': 'var(--relief-press-fill)',
  'primary-pressed-shadow': 'var(--relief-press-fill)',
  'snap-current-shadow': 'var(--relief-press)',
  'tb-chip-shadow': 'inset 0 1px 0 color-mix(in srgb, var(--tb-fg) 30%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--shade) 27%, transparent), 0 2px 3px color-mix(in srgb, var(--shade) 47%, transparent)',
  'tb-active-shadow': 'inset 0 2px 4px color-mix(in srgb, var(--shade) 75%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--tb-fg) 26%, transparent)',
  'tb-toggle-active-shadow': 'inset 0 2px 4px color-mix(in srgb, var(--shade) 75%, transparent), inset 0 -1px 0 color-mix(in srgb, var(--tb-fg) 26%, transparent)'
};
for (const treatment of [GEL, GLAZE, MATTE, ALLOY, ALLOY_BOLD, GLASS]) {
  /* The shared relief lies over a raised material's own edges, which remain.
     A pushed face takes the shared shadow alone, since two inset shadows
     stacked would darken the label. */
  for (const [key, value] of Object.entries(DEPTH)) treatment[key] = treatment[key] && !/active|pressed|snap/.test(key) ? value + ', ' + treatment[key] : value;
}
for (const name of ['raise-shadow', 'shadow-btn-primary', 'tb-chip-shadow']) BEVEL[name] += ', 0 2px 3px var(--relief-cast)';
for (const name of ['raise-active-shadow', 'snap-current-shadow', 'tb-active-shadow', 'tb-toggle-active-shadow']) BEVEL[name] += ', inset 0 2px 4px var(--relief-hollow)';
for (const name of ['primary-active-shadow', 'primary-pressed-shadow']) BEVEL[name] += ', inset 0 2px 3px color-mix(in srgb, var(--shade) var(--relief-press-tone), transparent)';
BEVEL['relief-tab'] = 'inset 1px 1px 0 var(--light), inset -1px 0 0 var(--shade)';
/* Ink's edges are hard. Light falls from the top left: a raised face is
   bevelled and casts an offset; a pushed face reverses the bevel and casts
   nothing. */
for (const name of ['raise-shadow', 'shadow-btn-primary']) INK[name] = 'inset 1px 1px 0 var(--light), inset -1px -1px 0 var(--shade), 2px 2px 0 var(--text)';
for (const name of ['raise-active-shadow', 'primary-active-shadow', 'primary-pressed-shadow', 'snap-current-shadow']) INK[name] = 'inset 2px 2px 0 var(--shade), inset -1px -1px 0 var(--light)';
INK['tb-chip-shadow'] = 'inset 1px 1px 0 var(--tb-fg), inset -1px -1px 0 var(--shade), 2px 2px 0 var(--tb-fg)';
for (const name of ['tb-active-shadow', 'tb-toggle-active-shadow']) INK[name] = 'inset 2px 2px 0 var(--shade), inset -1px -1px 0 var(--tb-fg)';
INK['relief-tab'] = 'inset 1px 1px 0 var(--light), inset -1px 0 0 var(--shade), 0 1px 0 var(--text)';

/* The hard-edged skins have flat faces, so the difference between raised and
   pushed has to be in the fill as well as the edge. */
for (const treatment of [BEVEL, INK]) Object.assign(treatment, {
  'raise-grad': 'var(--relief-face-hard)',
  'raise-grad-hover': 'color-mix(in srgb, var(--text) 6%, var(--relief-face-hard))',
  'raise-active-bg': 'var(--relief-pushed-hard)',
  'danger-rest-fg': 'var(--relief-danger-fg)'
});

/* A dark palette can put dark lettering on the danger fill, which then needs
   a little more light under it. */
for (const treatment of [BEVEL, GEL, GLAZE, MATTE, INK, ALLOY, ALLOY_BOLD, GLASS]) {
  treatment['danger-hover-fill'] = 'color-mix(in srgb, var(--light) var(--relief-danger-lift), var(--danger))';
}

/* The soft materials keep their own faces and finish. In dark they take a
   sheen over the face, and push to the same deep fill as the hard skins. */
for (const treatment of [GEL, GLAZE, MATTE, ALLOY, ALLOY_BOLD, GLASS]) {
  for (const name of ['raise-grad', 'raise-grad-hover']) {
    treatment[name] = 'linear-gradient(var(--relief-veil), var(--relief-veil)), ' + treatment[name];
  }
}

const TREATMENTS = { bevel: BEVEL, gel: GEL, glaze: GLAZE, matte: MATTE, ink: INK, alloy: ALLOY, 'alloy-bold': ALLOY_BOLD, glass: GLASS };

function glassChrome(condition) {
  const root = ':where(:root' + condition + ')';
  /* One decorative layer shares the backdrop across frame and header.
     Filtering the window itself would change descendant positioning. */
  const opaque = root + ' .win-head { background: var(--raise-grad); }\n' +
    root + ' .win.active .win-head { background: var(--win-active-bg); }\n';
  const chrome = `${root} .win {
  background: transparent;
}
/* One decorative layer filters the backdrop behind the whole frame.
   Content and controls stay above it, with their own opaque surfaces. */
${root} .win::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  pointer-events: none;
  background: linear-gradient(to bottom, color-mix(in srgb, var(--surface) 35%, transparent), color-mix(in srgb, var(--surface-alt) 35%, transparent));
  backdrop-filter: blur(2px);
}
${root} .win-head {
  background: transparent;
  backdrop-filter: none;
  text-shadow: -1px -1px 0 var(--surface), 0px -1px 0 var(--surface), 1px -1px 0 var(--surface), -1px 0px 0 var(--surface), 0px 0px 0 var(--surface), 1px 0px 0 var(--surface), -1px 1px 0 var(--surface), 0px 1px 0 var(--surface), 1px 1px 0 var(--surface), 0 0 2px var(--surface), 0 0 2px var(--surface), 0 0 2px var(--surface), 0 0 2px var(--surface);
}
${root} .win-head :is(.win-title, .win-title-detail, .win-status) {
  filter: drop-shadow(0 0 1px var(--surface)) drop-shadow(0 0 1px var(--surface)) drop-shadow(0 0 1px var(--surface));
}
${root} .win.active .win-head {
  background: linear-gradient(to bottom, transparent, color-mix(in srgb, var(--accent) 6%, transparent));
}
`;
  const fallback = root + ' .win { background: var(--surface-alt); }\n' +
    root + ' .win-head { background: var(--raise-grad); backdrop-filter: none; }\n' +
    root + ' .win.active .win-head { background: var(--win-active-bg); }\n';
  return opaque + '@media (prefers-reduced-transparency: no-preference) {\n' +
    '@supports (backdrop-filter: blur(2px)) {\n' + chrome + '}\n}\n' +
    '@media (prefers-reduced-transparency: reduce) {\n' + fallback + '}\n';
}

function rule(selector, values) {
  const names = Object.keys(values).sort();
  if (!names.length) return '';
  return selector + ' {\n' + names.map(key => '  --' + key + ': ' + values[key] + ';').join('\n') + '\n}\n';
}

function compile(input) {
  const skin = validate(input);
  /* The name is display text only. Never interpolate it into CSS, even a
     comment. The identifier is restricted by the definition validator. */
  const condition = '[data-skin="' + skin.id + '"]';
  const shape = {};
  Object.keys(skin.radii).forEach(key => { shape[key] = skin.radii[key] + 'px'; });
  Object.assign(shape, TREATMENTS[skin.treatment]);
  let css = '/* Generated candidate skin. Rendered conformance is a separate gate. */\n';
  css += rule(':root:where(' + condition + ')', shape);
  ['light', 'dark'].forEach(form => {
    const palette = {};
    Object.keys(skin.palette[form]).forEach(key => {
      const value = skin.palette[form][key];
      /* The palette generator preserves --pr as the positive-colour input
         for compatibility. Follow that alias when overriding the palette. */
      palette[key === 'positive' ? 'pr' : key] = typeof value === 'number' ? (value * 100) + '%' : value;
    });
    const theme = form === 'dark' ? '[data-theme="dark"]' : ':not([data-theme="dark"])';
    css += rule(':root:where(' + condition + theme + ')', palette);
  });
  if (skin.treatment === 'glass') css += glassChrome(condition);
  /* System-colour and print rendering remain entirely component-owned.
     A later skin file must not override their palette resets. */
  /* The marker lets pudl-skins.js see that this file has loaded and
     applies. It stands outside the media rule so that printing or forced
     colours do not make the skin look unloaded. docs/SKINS.md documents it. */
  const marker = ':where(:root) {\n  --pudl-skin-' + skin.id + ': 1;\n}\n';
  return marker + '@media screen and (forced-colors: none) {\n' + css + '}\n';
}

module.exports = { compile };

if (require.main === module) {
  try {
    if (process.argv.length !== 3) throw new Error('Usage: node build/skin-css.js <definition.json>');
    process.stdout.write(compile(JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
