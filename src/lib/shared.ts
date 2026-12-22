import type { Transaction } from '../db'
import type { Lang } from './i18n'

export type Payer = 'me' | 'partner'
export type SplitMode = 'personal' | 'half' | 'full' | 'gift'

export const SPLIT_MODES: SplitMode[] = ['personal', 'half', 'full', 'gift']

const NAMES_KEY = 'wydatki-shared-names'

export interface SharedNames {
  me: string
  partner: string
}

export function defaultSharedNames(lang: Lang): SharedNames {
  if (lang === 'uk') return { me: 'Я', partner: 'Дівчина' }
  if (lang === 'pl') return { me: 'Ja', partner: 'Partnerka' }
  return { me: 'Me', partner: 'Partner' }
}

export function getSharedNames(lang: Lang): SharedNames {
  try {
    const raw = localStorage.getItem(NAMES_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<SharedNames>
      const def = defaultSharedNames(lang)
      return {
        me: parsed.me?.trim() || def.me,
        partner: parsed.partner?.trim() || def.partner,
      }
    }
  } catch {
    /* ignore */
  }
  return defaultSharedNames(lang)
}

export function setSharedNames(names: SharedNames) {
  localStorage.setItem(NAMES_KEY, JSON.stringify({ me: names.me.trim(), partner: names.partner.trim() }))
}

export function splitLabel(mode: SplitMode, lang: Lang): string {
  const map: Record<Lang, Record<SplitMode, string>> = {
    uk: { personal: 'Особисте', half: '50/50', full: '100%', gift: 'Без розр.' },
    pl: { personal: 'Osobiste', half: '50/50', full: '100%', gift: 'Prezent' },
    en: { personal: 'Personal', half: '50/50', full: '100%', gift: 'Gift' },
  }
  return map[lang][mode]
}

export function sharedStrings(lang: Lang) {
  if (lang === 'uk') {
    return {
      paidBy: 'Хто оплатив',
      statementOwner: 'Чия виписка',
      split: 'Як ділимо',
    }
  }
  if (lang === 'pl') {
    return {
      paidBy: 'Kto zapłacił',
      statementOwner: 'Czyj wyciąg',
      split: 'Podział',
    }
  }
  return {
    paidBy: 'Paid by',
    statementOwner: 'Statement owner',
    split: 'Split',
  }
}

/**
 * Oblicza saldo wzajemnych rozliczeń w groszach.
 * Dodatnie = partnerka jest winna mi; ujemne = ja jestem winny partnerce.
 */
export function computeSharedDebt(txs: Transaction[]): number {
  let debt = 0
  for (const tx of txs) {
    if (tx.status !== 'ok') continue
    const payer: Payer = tx.paidBy ?? 'me'
    if (tx.kind === 'transfer') {
      if (tx.split === 'full') {
        // Zwrot / przelew między nami: payer = nadawca.
        debt += payer === 'partner' ? -tx.amount : tx.amount
      }
      continue
    }
    if (tx.kind !== 'expense') continue
    const mode: SplitMode = tx.split ?? 'personal'
    if (mode === 'half') {
      const share = Math.round(tx.amount / 2)
      debt += payer === 'me' ? share : -share
    } else if (mode === 'full') {
      debt += payer === 'me' ? tx.amount : -tx.amount
    }
  }
  return debt
}
