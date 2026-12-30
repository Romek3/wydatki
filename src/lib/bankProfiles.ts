import { newId } from './format'

export type ProfileDateFormat = 'YYYY-MM-DD' | 'YYYY.MM.DD' | 'DD.MM.YYYY' | 'DD-MM-YYYY' | 'DD/MM/YYYY' | 'D MMM YYYY'

export interface BankProfile {
  id: string
  name: string
  /** Case-insensitive regex matched against the full extracted PDF text */
  detectPattern: string
  dateFormat: ProfileDateFormat
  /** Regex matching the beginning of a transaction block (applied per line) */
  txStartPattern: string
  /** Optional regex with capture group 1 matching the transaction amount */
  amountPattern?: string
  decimalSeparator: ',' | '.'
  amountMode: 'signed' | 'abs_with_debit_pattern'
  /** Used when amountMode is 'abs_with_debit_pattern' to decide expense vs income */
  debitPattern?: string
  /** Optional regex taking priority over debitPattern to detect income (e.g. Zasilenie|Wpływ|Zwrot) */
  creditPattern?: string
  /** Optional regex to skip headers, footers, or balance summary lines */
  ignoreLinePattern?: string
  /** Optional regex: ignore lines until this line appears */
  startAfterPattern?: string
  /** Optional regex: stop collecting transactions after this line appears */
  stopAtPattern?: string
  noteSource: 'rest_of_lines' | 'first_line_after_date'
  createdAt: number
}

export interface ProfileParsedLine {
  text: string
}

export interface ProfileParsedTx {
  date: string
  amount: number
  kind: 'expense' | 'income'
  note: string
  rawDescription: string
  importKey: string
  account: string
}

export interface AiParserConfig {
  provider: 'gemini' | 'openai'
  apiKey: string
  model?: string
}

const PROFILES_KEY = 'wydatki-bank-profiles'
const AI_CONFIG_KEY = 'wydatki-ai-parser-config'

export function getBankProfiles(): BankProfile[] {
  try {
    const raw = localStorage.getItem(PROFILES_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? (parsed as BankProfile[]) : []
  } catch {
    return []
  }
}

export function saveBankProfiles(profiles: BankProfile[]) {
  localStorage.setItem(PROFILES_KEY, JSON.stringify(profiles))
}

export function upsertBankProfile(profile: BankProfile): BankProfile[] {
  const existing = getBankProfiles()
  const idx = existing.findIndex((p) => p.id === profile.id || p.name.toLowerCase() === profile.name.toLowerCase())
  const next = [...existing]
  if (idx >= 0) next[idx] = { ...profile, id: existing[idx].id }
  else next.push(profile)
  saveBankProfiles(next)
  return next
}

export function deleteBankProfile(id: string): BankProfile[] {
  const next = getBankProfiles().filter((p) => p.id !== id)
  saveBankProfiles(next)
  return next
}

export function getAiParserConfig(): AiParserConfig {
  try {
    const raw = localStorage.getItem(AI_CONFIG_KEY)
    if (!raw) return { provider: 'gemini', apiKey: '' }
    const parsed = JSON.parse(raw) as Partial<AiParserConfig>
    return {
      provider: parsed.provider === 'openai' ? 'openai' : 'gemini',
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      model: typeof parsed.model === 'string' ? parsed.model : undefined,
    }
  } catch {
    return { provider: 'gemini', apiKey: '' }
  }
}

export function saveAiParserConfig(config: AiParserConfig) {
  localStorage.setItem(AI_CONFIG_KEY, JSON.stringify(config))
}

function safeRegex(pattern: string | undefined, flags = 'i'): RegExp | null {
  if (!pattern || !pattern.trim()) return null
  try {
    return new RegExp(pattern.trim(), flags)
  } catch {
    return null
  }
}

export function validateBankProfile(raw: unknown): { ok: true; profile: BankProfile } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'JSON must be an object.' }
  }
  const obj = raw as Record<string, unknown>
  const name = typeof obj.name === 'string' ? obj.name.trim() : ''
  const detectPattern = typeof obj.detectPattern === 'string' ? obj.detectPattern.trim() : ''
  const txStartPattern = typeof obj.txStartPattern === 'string' ? obj.txStartPattern.trim() : ''

  if (!name) return { ok: false, error: 'Missing "name".' }
  if (!detectPattern) return { ok: false, error: 'Missing "detectPattern".' }
  if (!txStartPattern) return { ok: false, error: 'Missing "txStartPattern".' }
  if (!safeRegex(detectPattern)) return { ok: false, error: 'Invalid regex in "detectPattern".' }
  if (!safeRegex(txStartPattern)) return { ok: false, error: 'Invalid regex in "txStartPattern".' }

  const optionalRegexFields = ['amountPattern', 'debitPattern', 'creditPattern', 'ignoreLinePattern', 'startAfterPattern', 'stopAtPattern'] as const
  for (const field of optionalRegexFields) {
    const val = obj[field]
    if (typeof val === 'string' && val.trim() && !safeRegex(val)) {
      return { ok: false, error: `Invalid regex in "${field}".` }
    }
  }

  const allowedDates: ProfileDateFormat[] = ['YYYY-MM-DD', 'YYYY.MM.DD', 'DD.MM.YYYY', 'DD-MM-YYYY', 'DD/MM/YYYY', 'D MMM YYYY']
  const dateFormat = allowedDates.includes(obj.dateFormat as ProfileDateFormat)
    ? (obj.dateFormat as ProfileDateFormat)
    : 'DD.MM.YYYY'

  const decimalSeparator: ',' | '.' = obj.decimalSeparator === '.' ? '.' : ','
  const amountMode: 'signed' | 'abs_with_debit_pattern' =
    obj.amountMode === 'abs_with_debit_pattern' ? 'abs_with_debit_pattern' : 'signed'
  const noteSource: 'rest_of_lines' | 'first_line_after_date' =
    obj.noteSource === 'first_line_after_date' ? 'first_line_after_date' : 'rest_of_lines'

  return {
    ok: true,
    profile: {
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : newId(),
      name,
      detectPattern,
      dateFormat,
      txStartPattern,
      amountPattern: typeof obj.amountPattern === 'string' && obj.amountPattern.trim() ? obj.amountPattern.trim() : undefined,
      decimalSeparator,
      amountMode,
      debitPattern: typeof obj.debitPattern === 'string' && obj.debitPattern.trim() ? obj.debitPattern.trim() : undefined,
      creditPattern:
        typeof obj.creditPattern === 'string' && obj.creditPattern.trim() ? obj.creditPattern.trim() : undefined,
      ignoreLinePattern:
        typeof obj.ignoreLinePattern === 'string' && obj.ignoreLinePattern.trim()
          ? obj.ignoreLinePattern.trim()
          : undefined,
      startAfterPattern:
        typeof obj.startAfterPattern === 'string' && obj.startAfterPattern.trim()
          ? obj.startAfterPattern.trim()
          : undefined,
      stopAtPattern:
        typeof obj.stopAtPattern === 'string' && obj.stopAtPattern.trim() ? obj.stopAtPattern.trim() : undefined,
      noteSource,
      createdAt: typeof obj.createdAt === 'number' ? obj.createdAt : Date.now(),
    },
  }
}

function parseJsonLenient(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    // AI models often mix valid double escapes (\\d) and single escapes (\d, \s, \., \[) in the same JSON.
    const repaired = text.replace(/\\\\|\\([^"\\/bfnrtu])/g, (m, ch: string | undefined) =>
      ch ? `\\\\${ch}` : m,
    )
    return JSON.parse(repaired)
  }
}

export function extractJsonFromAiResponse(text: string): unknown {
  const trimmed = text.trim()
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed
  const firstBrace = candidate.indexOf('{')
  const lastBrace = candidate.lastIndexOf('}')
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return parseJsonLenient(candidate.slice(firstBrace, lastBrace + 1))
  }
  return parseJsonLenient(candidate)
}

const MONTH_MAP: Record<string, string> = {
  sty: '01',
  jan: '01',
  lut: '02',
  feb: '02',
  mar: '03',
  kwi: '04',
  apr: '04',
  maj: '05',
  may: '05',
  cze: '06',
  jun: '06',
  lip: '07',
  jul: '07',
  sie: '08',
  aug: '08',
  wrz: '09',
  sep: '09',
  paź: '10',
  paz: '10',
  oct: '10',
  lis: '11',
  nov: '11',
  gru: '12',
  dec: '12',
}

function parseNamedMonthDate(text: string): string | null {
  const m = text.match(/\b(\d{1,2})\s+([a-zA-ZąćęłńóśźżĄĆĘŁŃÓŚŹŻ]{3})\s+(\d{4})\b/)
  if (!m) return null
  const mm = MONTH_MAP[m[2].toLowerCase()]
  if (!mm) return null
  const dd = m[1].padStart(2, '0')
  return `${m[3]}-${mm}-${dd}`
}

function parseDateFromText(text: string, format: ProfileDateFormat): string | null {
  if (format === 'D MMM YYYY') {
    return parseNamedMonthDate(text)
  }
  if (format === 'YYYY-MM-DD') {
    const m = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/)
    return m ? `${m[1]}-${m[2]}-${m[3]}` : parseNamedMonthDate(text)
  }
  if (format === 'YYYY.MM.DD') {
    const m = text.match(/\b(\d{4})\.(\d{2})\.(\d{2})\b/)
    return m ? `${m[1]}-${m[2]}-${m[3]}` : parseNamedMonthDate(text)
  }
  if (format === 'DD.MM.YYYY') {
    const m = text.match(/\b(\d{2})\.(\d{2})\.(\d{4})\b/)
    return m ? `${m[3]}-${m[2]}-${m[1]}` : parseNamedMonthDate(text)
  }
  if (format === 'DD-MM-YYYY') {
    const m = text.match(/\b(\d{2})-(\d{2})-(\d{4})\b/)
    return m ? `${m[3]}-${m[2]}-${m[1]}` : parseNamedMonthDate(text)
  }
  const m = text.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/)
  return m ? `${m[3]}-${m[2]}-${m[1]}` : parseNamedMonthDate(text)
}

function parseAmountToGrosz(raw: string, decimalSeparator: ',' | '.'): { grosz: number; isNegative: boolean } | null {
  const cleaned = raw
    .replace(/\u00a0/g, ' ')
    .replace(/PLN|EUR|USD|GBP|CHF|zł/gi, '')
    .trim()
  const trailingMinus = /-\s*$/.test(cleaned)
  const leadingMinus = /^\s*-/.test(cleaned)
  const isNegative = trailingMinus || leadingMinus

  let numStr = cleaned.replace(/[+-]/g, '').replace(/\s/g, '')
  if (decimalSeparator === ',') {
    numStr = numStr.replace(/\./g, '').replace(',', '.')
  } else {
    numStr = numStr.replace(/,/g, '')
  }
  const value = Number.parseFloat(numStr)
  if (!Number.isFinite(value) || value === 0) return null
  return { grosz: Math.round(Math.abs(value) * 100), isNegative }
}

const DEFAULT_COMMA_AMOUNT_RE = /(-?\d{1,3}(?:[.\s\u00a0]\d{3})*,\d{2}-?)/g
const DEFAULT_DOT_AMOUNT_RE = /(-?\d{1,3}(?:[,\s\u00a0]\d{3})*\.\d{2}-?)/g

function simpleHash(str: string): string {
  let h = 5381
  for (let i = 0; i < str.length; i++) {
    h = (h * 33) ^ str.charCodeAt(i)
  }
  return (h >>> 0).toString(36)
}

export function parseLinesWithProfile(pages: ProfileParsedLine[][], profile: BankProfile): ProfileParsedTx[] {
  const txStartRe = safeRegex(profile.txStartPattern)
  if (!txStartRe) return []

  const ignoreRe = safeRegex(profile.ignoreLinePattern)
  const startAfterRe = safeRegex(profile.startAfterPattern)
  const stopAtRe = safeRegex(profile.stopAtPattern)
  const debitRe = safeRegex(profile.debitPattern)
  const creditRe = safeRegex(profile.creditPattern)
  const customAmountRe = safeRegex(profile.amountPattern, 'im')

  const blocks: string[][] = []
  let current: string[] | null = null
  let started = !startAfterRe
  let stopped = false

  const flush = () => {
    if (current && current.length > 0) blocks.push(current)
    current = null
  }

  for (const page of pages) {
    for (const line of page) {
      const text = line.text.trim()
      if (!text) continue
      if (stopped) continue

      if (!started && startAfterRe) {
        if (startAfterRe.test(text)) started = true
        continue
      }
      if (stopAtRe && stopAtRe.test(text)) {
        flush()
        stopped = true
        continue
      }
      if (ignoreRe && ignoreRe.test(text)) {
        continue
      }
      if (txStartRe.test(text)) {
        flush()
        current = [text]
      } else if (current) {
        current.push(text)
      }
    }
  }
  flush()

  const out: ProfileParsedTx[] = []
  const occurrence = new Map<string, number>()

  for (const block of blocks) {
    const joined = block.join('\n')
    const date = parseDateFromText(block[0], profile.dateFormat) ?? parseDateFromText(joined, profile.dateFormat)
    if (!date) continue

    let amountMatch: string | null = null
    if (customAmountRe) {
      // Check the transaction header line first so anchors like ^ / $ match cleanly on multi-line blocks.
      const m = block[0].match(customAmountRe) ?? joined.match(customAmountRe)
      if (m) amountMatch = m[1] ?? m[0]
    } else {
      const re = profile.decimalSeparator === ',' ? DEFAULT_COMMA_AMOUNT_RE : DEFAULT_DOT_AMOUNT_RE
      const matches = [...joined.matchAll(re)].map((m) => m[1])
      if (matches.length > 0) {
        // When both transaction amount and running balance exist on the same line, the first match is usually the amount.
        amountMatch = matches[0]
      }
    }
    if (!amountMatch) continue

    const parsedAmount = parseAmountToGrosz(amountMatch, profile.decimalSeparator)
    if (!parsedAmount) continue

    let kind: 'expense' | 'income'
    if (creditRe && creditRe.test(joined)) {
      kind = 'income'
    } else if (profile.amountMode === 'abs_with_debit_pattern' && debitRe) {
      kind = debitRe.test(joined) ? 'expense' : 'income'
    } else {
      kind = parsedAmount.isNegative ? 'expense' : 'income'
    }

    const firstLineCleaned = block[0]
      .replace(date, '')
      .replace(/\b\d{2}[./-]\d{2}[./-]\d{4}\b|\b\d{4}[./-]\d{2}[./-]\d{2}\b/g, '')
      .replace(/\b\d{1,2}\s+[a-zA-ZąćęłńóśźżĄĆĘŁŃÓŚŹŻ]{3}\s+\d{4}\b/g, '')
      .replace(amountMatch, '')
      .replace(/(?<!\d)-?\d{1,3}(?:[.\s\u00a0]\d{3})*[.,]\d{2}-?\s*(?:PLN|EUR|USD|GBP|CHF|zł)?\b/gi, '')
      .replace(/\b(?:PLN|EUR|USD|GBP|CHF|zł)\b/gi, '')
      .replace(/\s{2,}/g, ' ')
      .trim()

    let note = ''
    if (profile.noteSource === 'first_line_after_date') {
      note = firstLineCleaned || block[1]?.trim() || profile.name
    } else {
      note = [firstLineCleaned, ...block.slice(1)]
        .map((s) => s.trim())
        .filter(Boolean)
        .join(' · ')
        .slice(0, 140)
    }

    const baseKey = `custom:${profile.name}:${date}:${kind}:${parsedAmount.grosz}:${simpleHash(note)}`
    const count = occurrence.get(baseKey) ?? 0
    occurrence.set(baseKey, count + 1)

    out.push({
      date,
      amount: parsedAmount.grosz,
      kind,
      note: note || profile.name,
      rawDescription: joined,
      importKey: `${baseKey}:${count}`,
      account: profile.name,
    })
  }

  return out
}

export function buildAiParserPrompt(sampleText: string): string {
  return [
    'You are helping configure a local PDF bank statement parser for the Wydatki app.',
    'Analyze the anonymized PDF sample below and return ONLY a single valid JSON object matching this schema (no markdown, no explanation):',
    '',
    '{',
    '  "name": "Short Bank Name (e.g. ING or Alior)",',
    '  "detectPattern": "regex matching unique header/domain text of this bank in the PDF",',
    '  "dateFormat": "YYYY-MM-DD" | "YYYY.MM.DD" | "DD.MM.YYYY" | "DD-MM-YYYY" | "DD/MM/YYYY" | "D MMM YYYY",',
    '  "txStartPattern": "regex matching the start of a single transaction line",',
    '  "amountPattern": "optional regex with capture group 1 for the transaction amount (avoid capturing running balance)",',
    '  "decimalSeparator": "," | ".",',
    '  "amountMode": "signed" | "abs_with_debit_pattern",',
    '  "debitPattern": "optional regex used when amountMode is abs_with_debit_pattern to identify expenses",',
    '  "creditPattern": "optional regex taking priority over debitPattern to detect income (e.g. Zasilenie|Wpływ|Zwrot)",',
    '  "ignoreLinePattern": "optional regex for headers/footers/summary lines to skip",',
    '  "startAfterPattern": "optional regex after which the transaction table starts",',
    '  "stopAtPattern": "optional regex where the transaction table ends",',
    '  "noteSource": "rest_of_lines" | "first_line_after_date"',
    '}',
    '',
    'Rules:',
    '- All regexes must be valid JavaScript RegExp patterns (case-insensitive flag "i" is applied).',
    '- Escape backslashes properly inside JSON strings (e.g. "\\\\d").',
    '- Prefer matching the transaction amount (not the ending balance column).',
    '- If the sample shows signed amounts (e.g. "-12,34" vs "12,34"), use "amountMode": "signed".',
    '- Keep "startAfterPattern" short and flexible (it matches the whole merged PDF line, not a single column); omit it if not clearly needed.',
    '- Do NOT set "stopAtPattern" to a repeating page footer (e.g. bank hotline, address, legal text, page number), because that stops parsing before page 2+. Put repeating footers in "ignoreLinePattern" instead.',
    '- Return strictly JSON.',
    '',
    'Anonymized PDF sample:',
    sampleText,
  ].join('\n')
}

export async function generateProfileViaAi(sampleText: string, config: AiParserConfig): Promise<BankProfile> {
  const apiKey = config.apiKey.trim()
  if (!apiKey) {
    throw new Error('Missing API key. Add it in AI API settings first.')
  }

  const prompt = buildAiParserPrompt(sampleText)
  let rawText = ''

  if (config.provider === 'gemini') {
    const model = config.model?.trim() || 'gemini-2.5-flash'
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
      }),
    })
    if (!res.ok) {
      const errBody = await res.text().catch(() => '')
      throw new Error(`Gemini API error (${res.status}): ${errBody.slice(0, 200)}`)
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>
    }
    rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? ''
  } else {
    const model = config.model?.trim() || 'gpt-4o-mini'
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        response_format: { type: 'json_object' },
        messages: [{ role: 'user', content: prompt }],
      }),
    })
    if (!res.ok) {
      const errBody = await res.text().catch(() => '')
      throw new Error(`OpenAI API error (${res.status}): ${errBody.slice(0, 200)}`)
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>
    }
    rawText = data.choices?.[0]?.message?.content ?? ''
  }

  if (!rawText.trim()) {
    throw new Error('AI returned an empty response.')
  }

  const json = extractJsonFromAiResponse(rawText)
  const validated = validateBankProfile(json)
  if (!validated.ok) {
    throw new Error(validated.error)
  }
  return validated.profile
}
