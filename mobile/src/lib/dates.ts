/** Dates locales 'YYYY-MM-DD' — jamais toISOString (décalage UTC). */
const pad = (n: number): string => String(n).padStart(2, '0');

export const toIso = (d: Date): string =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const fromIso = (iso: string): Date => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export const todayIso = (): string => toIso(new Date());

export const addDays = (iso: string, n: number): string => {
  const d = fromIso(iso);
  d.setDate(d.getDate() + n);
  return toIso(d);
};

/** Lundi de la semaine contenant `iso`. */
export const mondayOf = (iso: string): string => {
  const d = fromIso(iso);
  return addDays(iso, -((d.getDay() + 6) % 7));
};

/** 0 = lundi … 6 = dimanche. */
export const weekdayOf = (iso: string): number => (fromIso(iso).getDay() + 6) % 7;

export const hm = (m: number): string => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;

/** Plage horaire toujours affichée de gauche à droite (08:00–10:00), même en arabe. */
export const hmr = (a: number, b: number): string =>
  `\u2066${hm(a)}–${hm(b)}\u2069`;

export const dmy = (iso: string): string => {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
};
