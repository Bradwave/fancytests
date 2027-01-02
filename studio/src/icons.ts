/**
 * Minimal flat geometric SVG icon sprite in the exact style of bradwave.github.io,
 * fancytests, fourier-tools, and motus (`24x24` grid, `stroke-width: 1.8`, `stroke-linecap: square`).
 */
export const ICONS = {
  panel: '<path d="M3 4H21V20H3Z"/><path class="pane" d="M3 4H9.5V20H3Z"/>',
  'panel-right': '<path d="M3 4H21V20H3Z"/><path class="pane" d="M14.5 4H21V20H14.5Z"/>',
  file: '<path d="M6 3H14L19 8V21H6Z"/><path d="M14 3V8H19"/>',
  'file-plus': '<path d="M6 3H14L19 8V21H6Z"/><path d="M12.5 11V17M9.5 14H15.5"/>',
  'folder-plus': '<path d="M3 6H10L12 8.5H21V19H3Z"/><path d="M12 11.5V16.5M9.5 14H14.5"/>',
  folder: '<path d="M3 6H10L12 8.5H21V19H3Z"/>',
  eye: '<path d="M2.5 12C5.2 7.5 8.5 5.5 12 5.5C15.5 5.5 18.8 7.5 21.5 12C18.8 16.5 15.5 18.5 12 18.5C8.5 18.5 5.2 16.5 2.5 12Z"/><circle cx="12" cy="12" r="2.6"/>',
  code: '<path d="M8.5 7L3.5 12L8.5 17M15.5 7L20.5 12L15.5 17M13.5 5.5L10.5 18.5"/>',
  solution: '<path d="M4 13L9.5 18.5L20 6"/>',
  ai: '<path d="M12 3V7M12 17V21M3 12H7M17 12H21"/><path d="M8.5 8.5H15.5V15.5H8.5Z"/>',
  preview: '<path d="M5 3H19V21H5Z"/><path d="M8.5 8H15.5M8.5 12H15.5M8.5 16H12.5"/>',
  git: '<circle cx="7" cy="6" r="2.2"/><circle cx="7" cy="18" r="2.2"/><circle cx="17" cy="9" r="2.2"/><path d="M7 8.2V15.8M17 11.2V12.5C17 15 14.5 16 11 16H9.2"/>',
  save: '<path d="M12 3V15M7 10L12 15L17 10M4 20H20"/>',
  export: '<path d="M12 15V3M7 8L12 3L17 8M4 20H20"/>',
  external: '<path d="M14 4H20V10M20 4L11 13M18 14V20H4V6H10"/>',
  settings: '<rect x="9" y="9" width="6" height="6"/><path d="M12 3V6M12 18V21M3 12H6M18 12H21M5.5 5.5L7.8 7.8M16.2 16.2L18.5 18.5M18.5 5.5L16.2 7.8M7.8 16.2L5.5 18.5"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2V5M12 19V22M2 12H5M19 12H22M5 5L7 7M17 17L19 19M5 19L7 17M17 7L19 5"/>',
  play: '<path d="M7 5L19 12L7 19Z"/>',
  stop: '<path d="M6 6H18V18H6Z"/>',
  check: '<path d="M4 12.5L10 18L20 6"/>',
  close: '<path d="M6 6L18 18M18 6L6 18"/>',
  reply: '<path d="M9 6L4 11L9 16M4 11H15A5 5 0 0 1 20 16V18"/>',
  undo: '<path d="M8 4L4 8L8 12M4 8H15A5 5 0 0 1 15 18H9"/>',
  refresh: '<path d="M20 12A8 8 0 1 1 17 5.8M17.5 1.8V6.3H13"/>',
  graph: '<path d="M4 3V20H21M6 16C10 16 13 13 18 5"/>',
  lock: '<path d="M6 11H18V20H6Z"/><path d="M8.5 11V8A3.5 3.5 0 0 1 15.5 8V11"/>',
  warn: '<path d="M12 3.5L21 19.5H3Z"/><path d="M12 9.5V14M12 16.8V17.1"/>',
  copy: '<path d="M8 8H20V20H8Z"/><path d="M4 15V4H15"/>',
  chevron: '<path d="M9 6L15 12L9 18"/>',
} as const;

export type IconName = keyof typeof ICONS;

/** Inject the single shared `<svg hidden>` symbol sheet into document.body once. */
export function mountIconSprite(): void {
  if (document.getElementById('ft-icon-sprite')) return;
  const symbols = Object.entries(ICONS)
    .map(([name, shape]) => `<symbol id="i-${name}" class="line" viewBox="0 0 24 24">${shape}</symbol>`)
    .join('');

  const logo = `<symbol id="logo-fancytests" viewBox="0 0 64 64"><rect width="64" height="64" fill="var(--accent)"/><g fill="none" stroke="var(--on-accent)" stroke-width="5" stroke-linejoin="round"><path d="M14 8H50V56H14Z"/><path d="M22 20H42M22 31H34"/><path d="M27 43L33 48L43 37"/></g></symbol>`;

  document.body.insertAdjacentHTML(
    'afterbegin',
    `<svg id="ft-icon-sprite" hidden aria-hidden="true">${symbols}${logo}</svg>`
  );
}

export function iconHtml(name: IconName, cls = ''): string {
  return `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
}
