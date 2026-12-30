import * as pdfjsLib from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { db, type Kind, type Rule, type Transaction } from '../db'
import { getBankProfiles, parseLinesWithProfile, type BankProfile } from './bankProfiles'
import { newId } from './format'
import { getTranslations } from './i18n'
import { matchRule } from './rules'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker

interface PdfItem {
  str: string
  x: number
  y: number
}

interface PdfLine {
  y: number
  items: PdfItem[]
  text: string
}

interface ParsedTx {
  date: string
  amount: number
  kind: Kind
  note: string
  rawDescription: string
  importKey: string
  account: string
}

export interface ImportSummary {
  bank: string
  added: number
  duplicates: number
}

export interface MaskRule {
  id: string
  find: string
  /** Empty string defaults to '[***]' */
  replace: string
}

const MASK_RULES_KEY = 'wydatki-mask-rules'
const MASK_ON_IMPORT_KEY = 'wydatki-mask-on-import'

export function getMaskRules(): MaskRule[] {
  try {
    const raw = localStorage.getItem(MASK_RULES_KEY)
    return raw ? (JSON.parse(raw) as MaskRule[]) : []
  } catch {
    return []
  }
}

export function saveMaskRules(rules: MaskRule[]) {
  localStorage.setItem(MASK_RULES_KEY, JSON.stringify(rules))
}

export function getApplyMaskOnImport(): boolean {
  return localStorage.getItem(MASK_ON_IMPORT_KEY) === '1'
}

export function setApplyMaskOnImport(value: boolean) {
  localStorage.setItem(MASK_ON_IMPORT_KEY, value ? '1' : '0')
}

/** Automatyczne maskowanie danych wrażliwych (IBAN, karty, email, telefon, PESEL/NIP, długie kody + własne reguły). */
export function sanitizeSensitiveText(input: string, customRules: MaskRule[] = [], maskAmounts = false): string {
  let out = input
  // Najpierw własne frazy użytkownika (dłuższe najpierw, żeby „Roman Żukowski” miało priorytet nad „Roman”).
  const sortedRules = [...customRules]
    .filter((r) => r.find.trim().length >= 2)
    .sort((a, b) => b.find.trim().length - a.find.trim().length)
  for (const r of sortedRules) {
    const escaped = r.find.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const replacement = r.replace.trim() || '[***]'
    out = out.replace(new RegExp(escaped, 'gi'), replacement)
  }
  // Email
  out = out.replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[EMAIL]')
  const last4 = (value: string) => value.replace(/[\s*-]/g, '').slice(-4)
  // IBAN (PL + 26 cyfr / inne kraje 2 litery + 14..30 znaków) — залишаємо останні 4 знаки
  out = out.replace(
    /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,4})?\b/g,
    (m) => `[IBAN ****${last4(m)}]`,
  )
  // Polski NRB (26 cyfr ze spacjami lub bez) — залишаємо останні 4 цифри
  out = out.replace(
    /\b\d{2}\s?\d{4}\s?\d{4}\s?\d{4}\s?\d{4}\s?\d{4}\s?\d{4}\b/g,
    (m) => `[IBAN ****${last4(m)}]`,
  )
  // Numery kart (16 cyfr lub maskowane **** 1234) — залишаємо останні 4 цифри
  out = out.replace(/\b\d{4}[\s-]?[\d*]{4}[\s-]?[\d*]{4}[\s-]?\d{4}\b/g, (m) => `[KARTA ****${last4(m)}]`)
  out = out.replace(/\*{2,}\s?(\d{4})\b/g, (_, d: string) => `[KARTA ****${d}]`)
  // PESEL / NIP / REGON z etykietą
  out = out.replace(/\b(PESEL|NIP|REGON)\s*[:#]?\s*[\d-]{9,13}\b/gi, '$1 [ID]')
  // Telefony (np. +48 123 456 789, +380...)
  out = out.replace(/(?:\+\d{1,3}[\s-]?)?\b\d{3}[\s-]\d{3}[\s-]\d{3}\b/g, '[TEL]')
  // Długie alfanumeryczne/hex kody transakcji (12+ znaków, zawierające cyfry)
  out = out.replace(/\b(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{12,}\b/g, '[KOD]')
  if (maskAmounts) {
    out = out.replace(
      /(?<!\d)(-?)\d{1,3}(?:[.\s]\d{3})*,\d{2}(-?)(?!\d)/g,
      (_, lead: string, trail: string) => `${lead}12,34${trail}`,
    )
    // Exclude adjacent dots so dates like 2026.11.05 are not turned into 12.34.05.
    out = out.replace(
      /(?<!\d|\.)(-?)\d+\.\d{2}(-?)(?!\d|\.)/g,
      (_, lead: string, trail: string) => `${lead}12.34${trail}`,
    )
  }
  return out.replace(/\s{2,}/g, ' ').trim()
}

/** Generuje zanonimizowany wycinek PDF (.txt) lokalnie w przeglądarce — do dodania parsera nowego banku. */
export async function exportAnonymizedSample(
  file: File,
  customRules: MaskRule[] = [],
  maskAmounts = true,
  maxLines = 35,
): Promise<string> {
  const pages = await extractPages(file)
  const allLines = pages.flat().map((l) => l.text).filter(Boolean)
  const slice = allLines.slice(0, maxLines)
  const sanitized = slice.map((l) => sanitizeSensitiveText(l, customRules, maskAmounts))
  return [
    `# Anonymized PDF sample (${file.name})`,
    `# Pages: ${pages.length}, total lines: ${allLines.length}, shown: ${slice.length}`,
    '',
    ...sanitized,
  ].join('\n')
}

async function extractPages(file: File): Promise<PdfLine[][]> {
  const buf = await file.arrayBuffer()
  const pdf = await pdfjsLib.getDocument({ data: buf }).promise
  const pages: PdfLine[][] = []

  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p)
    const content = await page.getTextContent()
    const items: PdfItem[] = []
    for (const raw of content.items) {
      if (!('str' in raw) || !raw.str.trim()) continue
      items.push({ str: raw.str.normalize('NFC').trim(), x: raw.transform[4], y: raw.transform[5] })
    }
    items.sort((a, b) => b.y - a.y || a.x - b.x)

    const lines: PdfLine[] = []
    for (const item of items) {
      const last = lines[lines.length - 1]
      if (last && Math.abs(last.y - item.y) <= 3) {
        last.items.push(item)
      } else {
        lines.push({ y: item.y, items: [item], text: '' })
      }
    }
    for (const l of lines) {
      l.items.sort((a, b) => a.x - b.x)
      l.text = l.items.map((i) => i.str).join(' ').replace(/\s+/g, ' ').normalize('NFC').trim()
    }
    pages.push(lines)
  }
  return pages
}

function parsePlnToGrosze(raw: string): { grosze: number; trailingMinus: boolean } | null {
  const trailingMinus = raw.trim().endsWith('-')
  const clean = raw.replace(/zł|-|\s/gi, '').replace(/\./g, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null
  return { grosze: Math.round(parseFloat(clean) * 100), trailingMinus }
}

function parseMillennium(pages: PdfLine[][]): ParsedTx[] {
  const out: ParsedTx[] = []
  const counts = new Map<string, number>()

  const rowRe = /^(\d{4}-\d{2}-\d{2})\s+(\d{4}-\d{2}-\d{2})\s+(.+?)\s+(\d[\d.\s]*,\d{2}-?)\s+(\d[\d.\s]*,\d{2}-?)$/
  const stopRe = /^(www\.bankmillennium\.pl|SUMA UZNAŃ:|SUMA OBCIĄŻEŃ:|SALDO KOŃCOWE:|strona \d+ z \d+|Informujemy, iż|DOKUMENT WYGENEROWANY)/i
  const skipLineRe = /^(DATA|KSIĘG\.|WAL\.|OPIS TRANSAKCJI|RACHUNKI BIEŻĄCE|Konto 360|OPŁATA ZA PROWADZENIE|SALDO POCZĄTKOWE)/i

  let current: { date: string; amount: number; kind: Kind; saldo: string; opType: string; lines: string[] } | null = null

  const flush = () => {
    if (!current) return
    const descLines = current.lines.filter(Boolean)
    const rawDescription = [current.opType, ...descLines].join('\n')
    const meaningful = descLines.find((l) => !/^(Z R-ku:|Na R-k:|Karta:|Dnia:|Kwota transakcji:|ZLECENIODAWCA:|Od:|Na nr tel)/i.test(l))
    const note = meaningful ?? current.opType
    const baseKey = `millennium:${current.date}:${current.kind}:${current.amount}:${current.saldo}`
    const n = (counts.get(baseKey) ?? 0) + 1
    counts.set(baseKey, n)
    out.push({
      date: current.date,
      amount: current.amount,
      kind: current.kind,
      note,
      rawDescription,
      importKey: `${baseKey}:${n}`,
      account: 'Millennium',
    })
    current = null
  }

  for (const lines of pages) {
    for (const line of lines) {
      if (stopRe.test(line.text)) {
        flush()
        continue
      }
      const m = line.text.match(rowRe)
      if (m) {
        flush()
        const [, date, , opType, valRaw, saldoRaw] = m
        const parsed = parsePlnToGrosze(valRaw)
        if (!parsed) continue
        current = {
          date,
          amount: parsed.grosze,
          kind: parsed.trailingMinus ? 'expense' : 'income',
          saldo: saldoRaw.replace(/\s+/g, ''),
          opType: opType.trim(),
          lines: [],
        }
      } else if (current && !skipLineRe.test(line.text)) {
        current.lines.push(line.text)
      }
    }
  }
  flush()
  return out
}

const PL_MONTHS: Record<string, string> = {
  sty: '01',
  lut: '02',
  mar: '03',
  kwi: '04',
  maj: '05',
  cze: '06',
  lip: '07',
  sie: '08',
  wrz: '09',
  paź: '10',
  paz: '10',
  lis: '11',
  gru: '12',
}

function parseTradeRepublic(pages: PdfLine[][]): ParsedTx[] {
  const out: ParsedTx[] = []
  const counts = new Map<string, number>()

  let inTable = false
  let incomingX = 395
  let outgoingX = 460
  let prevSaldo: number | null = null
  let fallbackYear = ''

  const monthPat = 'sty|lut|mar|kwi|maj|cze|lip|sie|wrz|pa[źz]|lis|gru'
  const dateStartRe = new RegExp(`^(\\d{2})\\s+(${monthPat})(?:\\s+(\\d{4}))?(?=\\s|$)`, 'i')
  const amountRe = /(?:^|[ \t\n])(\d{1,3}(?:[ \u00A0]\d{3})*,\d{2})[ \u00A0]*zł/gi
  const footerRe = /^(Trade Republic Bank GmbH|Spaces Marszałkowska|126\/134 1st Floor|00-008 Warsaw|KRS:|NIP:|www\.traderepublic\.pl|VAT-ID|Siedziba główna:|Brunnenstrasse|AG Charlottenburg|Członkowie zarządu|Andreas Torner|Gernot Mittendorfer|Christian Hecker|Thomas Pischke|Wygenerowano dnia|PRZEGLĄD SALDA|UWAGI DO WYCIĄGU|POTWIERDZENIE WAŻNOŚCI|PODSUMOWANIE WYCIĄGU)/i

  interface TrRecord {
    day: string
    month: string
    year: string
    lines: PdfLine[]
  }
  let current: TrRecord | null = null

  const joinLineCols = (items: PdfItem[]) => {
    let s = ''
    for (let i = 0; i < items.length; i++) {
      if (i > 0) {
        const prev = items[i - 1]
        const cur = items[i]
        const colJump = cur.x - prev.x > 60 || (cur.x >= incomingX - 50 && prev.x < incomingX - 60)
        s += colJump ? '\t' : ' '
      }
      s += items[i].str
    }
    return s
  }

  const flush = () => {
    if (!current) return
    const rec = current
    current = null

    const joined = rec.lines.map((l) => joinLineCols(l.items)).join('\n').trim()
    const yearMatch = rec.year || joined.match(/\b(20\d{2})\b/)?.[1] || fallbackYear
    if (!yearMatch) return

    const matches = [...joined.matchAll(amountRe)]
    if (matches.length < 2) return

    const amtMatch = matches[matches.length - 2]
    const salMatch = matches[matches.length - 1]
    const amtParsed = parsePlnToGrosze(amtMatch[1])
    const salParsed = parsePlnToGrosze(salMatch[1])
    if (!amtParsed || !salParsed) return

    const amtToken = amtMatch[1].replace(/\s+/g, '')
    const amtItem = rec.lines
      .flatMap((l) => l.items)
      .find((i) => i.str.replace(/\s+/g, '').includes(amtToken))
    const amountX = amtItem?.x ?? outgoingX

    let kind: Kind
    if (prevSaldo !== null && salParsed.grosze !== prevSaldo) {
      kind = salParsed.grosze > prevSaldo ? 'income' : 'expense'
    } else {
      const midX = (incomingX + outgoingX) / 2
      kind = amountX < midX ? 'income' : 'expense'
    }
    prevSaldo = salParsed.grosze

    const cleaned = joined
      .replace(new RegExp(`^\\d{2}\\s+(?:${monthPat})(?:\\s+\\d{4})?\\s*`, 'i'), '')
      .replace(/\b20\d{2}\b/, '')
      .replace(amountRe, '')
      .replace(/[\t\n\s]+/g, ' ')
      .trim()

    const note =
      cleaned
        .replace(/^(Transakcja\s+kartą|Transakcja|Przelew|Handluj|Nagroda|Odsetki)\s+/i, '')
        .replace(/\s+kartą$/i, '')
        .trim() || 'Trade Republic'

    const date = `${yearMatch}-${rec.month}-${rec.day}`
    const salStr = salMatch[1].replace(/\s+/g, '')
    const baseKey = `tr:${date}:${kind}:${amtParsed.grosze}:${salStr}`
    const n = (counts.get(baseKey) ?? 0) + 1
    counts.set(baseKey, n)

    out.push({
      date,
      amount: amtParsed.grosze,
      kind,
      note,
      rawDescription: cleaned || note,
      importKey: `${baseKey}:${n}`,
      account: 'Trade Republic',
    })
  }

  for (const lines of pages) {
    for (const line of lines) {
      if (!fallbackYear && /^DATA\b/i.test(line.text)) {
        const ym = line.text.match(/\b(20\d{2})\b/)
        if (ym) fallbackYear = ym[1]
      }
      if (/^Rachunek papierów wartościowych/i.test(line.text)) {
        const amts = [...line.text.matchAll(amountRe)]
        if (amts.length >= 1) prevSaldo = parsePlnToGrosze(amts[0][1])?.grosze ?? prevSaldo
        continue
      }
      if (/^TRANSAKCJE NA KONCIE/i.test(line.text)) {
        inTable = true
        continue
      }
      if (line.text.includes('PRZYCHODZĄCE') || line.text.includes('WYCHODZĄCE') || (line.text.startsWith('DATA') && line.text.includes('SALDO'))) {
        inTable = true
        const pItem = line.items.find((i) => i.str.includes('PRZYCHODZĄCE'))
        const wItem = line.items.find((i) => i.str.includes('WYCHODZĄCE'))
        if (pItem) incomingX = pItem.x
        if (wItem) outgoingX = wItem.x
        continue
      }
      if (!inTable) continue
      if (footerRe.test(line.text)) {
        flush()
        continue
      }

      const dm = line.text.match(dateStartRe)
      if (dm) {
        flush()
        current = {
          day: dm[1],
          month: PL_MONTHS[dm[2].toLowerCase()] ?? '01',
          year: dm[3] ?? '',
          lines: [line],
        }
        continue
      }

      if (current) {
        current.lines.push(line)
      }
    }
  }
  flush()
  return out
}

function applyRuleToTx(
  raw: ParsedTx,
  rule: Rule | null,
  paidBy: 'me' | 'partner' = 'me',
  maskRules: MaskRule[] = [],
): Transaction {
  const now = Date.now()
  const isIgnore = rule?.action === 'ignore'
  const t = getTranslations()
  return {
    id: newId(),
    date: raw.date,
    amount: raw.amount,
    categoryId: rule && !isIgnore ? rule.categoryId : '',
    note: sanitizeSensitiveText(raw.note, maskRules),
    kind: raw.kind,
    source: 'import',
    status: 'review',
    paidBy,
    split: 'personal',
    account: raw.account,
    importKey: raw.importKey,
    rawDescription: sanitizeSensitiveText(raw.rawDescription, maskRules),
    matchedRule: rule ? (isIgnore ? t.import.ruleIgnore(rule.pattern) : t.import.ruleMatch(rule.pattern)) : undefined,
    suggestedAction: isIgnore ? 'ignore' : 'ok',
    createdAt: now,
    updatedAt: now,
  }
}

export async function testProfileOnFile(
  file: File,
  profile: BankProfile,
): Promise<{ detected: boolean; totalLines: number; count: number; preview: ParsedTx[] }> {
  const pages = await extractPages(file)
  const fullText = pages.flat().map((l) => l.text).join('\n')
  let detected = false
  try {
    detected = new RegExp(profile.detectPattern, 'i').test(fullText)
  } catch {
    detected = false
  }
  const parsed = parseLinesWithProfile(pages, profile)
  return {
    detected,
    totalLines: pages.flat().length,
    count: parsed.length,
    preview: parsed.slice(0, 6),
  }
}

export async function importPdfFile(file: File, paidBy: 'me' | 'partner' = 'me'): Promise<ImportSummary> {
  const t = getTranslations()
  const pages = await extractPages(file)
  const fullText = pages.flat().map((l) => l.text).join('\n')

  const customProfiles = getBankProfiles()
  const matchedProfile = customProfiles.find((p) => {
    try {
      return new RegExp(p.detectPattern, 'i').test(fullText)
    } catch {
      return false
    }
  })

  const headerText = (pages[0] ?? []).slice(0, 15).map((l) => l.text).join('\n')

  let bank: string
  let parsed: ParsedTx[]
  if (matchedProfile) {
    bank = matchedProfile.name
    parsed = parseLinesWithProfile(pages, matchedProfile)
  } else if (/bankmillennium\.pl|WYCIĄG ŁĄCZONY/i.test(fullText)) {
    bank = 'Millennium'
    parsed = parseMillennium(pages)
  } else if (/traderepublic\.pl|TRADE REPUBLIC BANK/i.test(fullText) || /TRADE REPUBLIC/i.test(headerText)) {
    bank = 'Trade Republic'
    parsed = parseTradeRepublic(pages)
  } else {
    throw new Error(t.import.unknownFormat(file.name))
  }

  if (parsed.length === 0) {
    const allLines = pages.flat().map((l) => l.text).filter(Boolean)
    const idx = allLines.findIndex((l) => /TRANSAKCJE|PODSUMOWANIE|DATA\s+KSI/i.test(l))
    const sample = allLines.slice(Math.max(0, idx), Math.max(0, idx) + 15).join('\n')
    throw new Error(t.import.noTransactions(file.name, bank, sample))
  }

  const existingKeys = new Set((await db.transactions.toArray()).map((t) => t.importKey).filter((k): k is string => !!k))
  const rules = await db.rules.toArray()
  const activeMaskRules = getApplyMaskOnImport() ? getMaskRules() : []

  const toAdd: Transaction[] = []
  let duplicates = 0
  for (const item of parsed) {
    if (existingKeys.has(item.importKey)) {
      duplicates++
      continue
    }
    existingKeys.add(item.importKey)
    const rule = matchRule(`${item.note}\n${item.rawDescription}`, rules)
    toAdd.push(applyRuleToTx(item, rule, paidBy, activeMaskRules))
  }

  if (toAdd.length > 0) await db.transactions.bulkAdd(toAdd)
  return { bank, added: toAdd.length, duplicates }
}
