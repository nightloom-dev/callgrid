// Токены плиток (SPEC §6.3) и загрузка шрифта Inter.
export const W = 640;
export const H = 360;
export const SAFE = 24;
export const MIN_PX = 24;
// outsider (#FF5370) — для нетекстовых элементов (6.1:1 к фону); для ТЕКСТА и заливок под ним — outsiderText (9.6:1, AC-18).
export const C = { bg: '#0B0F1A', leader: '#22E39B', outsider: '#FF5370', outsiderText: '#FF9BAB', neutral: '#8BA4FF', text: '#F5F7FF' } as const;
export const MONO = 'ui-monospace, "DejaVu Sans Mono", Menlo, Consolas, monospace';
const FAMILY = 'Inter';
export const font = (px: number, weight: 400 | 700 = 400, family = `${FAMILY}, sans-serif`): string => `${weight} ${px}px ${family}`;

/** FontFace до первого кадра; base — URL каталога assets/fonts/. */
export async function loadFonts(base = '/assets/fonts/'): Promise<void> {
  const faces = [400, 700].flatMap((w) => ['latin', 'cyrillic'].map((s) =>
    new FontFace(FAMILY, `url(${base}inter-${s}-${w}-normal.woff2)`, {
      weight: String(w),
      unicodeRange: s === 'latin' ? 'U+0000-00FF,U+2000-206F,U+20AC' : 'U+0400-045F,U+0490-0491',
    })));
  for (const f of await Promise.all(faces.map((f) => f.load()))) document.fonts.add(f);
}
