export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const round1 = (v: number) => Math.round(v * 10) / 10;

export function money(v: number): string {
  const sign = v < 0 ? '-' : '';
  const a = Math.abs(v);
  if (a >= 1e6) return `${sign}€${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M`;
  if (a >= 1e3) return `${sign}€${Math.round(a / 1e3)}B`;
  return `${sign}€${Math.round(a)}`;
}

export function slug(s: string): string {
  const map: Record<string, string> = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', İ: 'i', é: 'e', á: 'a', ó: 'o', í: 'i', ú: 'u', ñ: 'n', ä: 'a', ë: 'e', ï: 'i', ø: 'o', č: 'c', ř: 'r', ž: 'z', š: 's', ě: 'e', ý: 'y', ů: 'u' };
  return s
    .toLowerCase()
    .split('')
    .map((c) => map[c] ?? c)
    .join('')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
