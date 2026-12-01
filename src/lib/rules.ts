import type { Rule } from '../db'

const norm = (s: string) =>
  s
    .toLowerCase()
    .replace(/[*_/.-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/**
 * Dopasowuje regułę do opisu transakcji (bez względu na wielkość liter).
 * Dłuższy wzorzec ma pierwszeństwo. Krótkie wzorce (<= 4 znaki, np. "h m") wymagają granic wyrazów.
 */
export function matchRule(text: string, rules: Rule[]): Rule | null {
  const hayRaw = text.toLowerCase()
  const hayNorm = ` ${norm(text)} `
  let best: Rule | null = null

  for (const r of rules) {
    const p = r.pattern.trim().toLowerCase()
    if (!p) continue
    const pNorm = norm(p)
    const hit = pNorm.length <= 4 ? hayNorm.includes(` ${pNorm} `) : hayRaw.includes(p) || hayNorm.includes(pNorm)
    if (hit && (!best || p.length > best.pattern.trim().length)) {
      best = r
    }
  }
  return best
}

const NOISE = new Set([
  'sp',
  'z',
  'o',
  'oo',
  'sa',
  's',
  'a',
  'pl',
  'pol',
  'eu',
  'deu',
  'ltu',
  'ukr',
  'warszawa',
  'wroclaw',
  'wrocław',
  'poznan',
  'poznań',
  'krakow',
  'kraków',
  'karta',
  'zakup',
  'transakcja',
  'platnosc',
  'płatność',
  'przelew',
  'internet',
  'internecie',
  'blik',
  'jmp',
])

/** Proponuje krótki wzorzec reguły (1–2 znaczące słowa) z opisu transakcji. */
export function suggestPattern(description: string): string {
  const firstLine = description.split('\n')[0] ?? description
  const words = norm(firstLine)
    .split(' ')
    .filter((w) => w.length >= 2 && !/^\d+$/.test(w) && !/^k\d+$/.test(w) && !NOISE.has(w))
  if (words.length === 0) return firstLine.trim().slice(0, 24).toLowerCase()
  return words.slice(0, words[0].length >= 5 ? 1 : 2).join(' ')
}
