/**
 * Politique de mise à jour (desktop + mobile) : obligatoire ou facultative.
 *
 * Règle (dans l'ordre) :
 *  1. tag `[OBLIGATOIRE]` / `[MANDATORY]` dans les notes de version → obligatoire
 *  2. tag `[FACULTATIF]` / `[OPTIONAL]` → facultative
 *  3. sinon : changement de version majeure ou mineure (0.5.x → 0.6.0) →
 *     obligatoire ; simple correctif (0.6.0 → 0.6.1) → facultative.
 */
export function isMandatoryUpdate(
  current: string,
  next: string,
  notes?: string | null,
): boolean {
  const n = notes ?? '';
  if (/\[(OBLIGATOIRE|MANDATORY)\]/i.test(n)) return true;
  if (/\[(FACULTATIF|OPTIONAL)\]/i.test(n)) return false;
  const a = current.split('.').map((x) => parseInt(x, 10) || 0);
  const b = next.split('.').map((x) => parseInt(x, 10) || 0);
  return a[0] !== b[0] || a[1] !== b[1];
}

export interface UpdateInfo {
  version: string;
  mandatory: boolean;
  notes: string;
}
