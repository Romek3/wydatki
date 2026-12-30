import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useRef, useState } from 'react'
import { db, type Rule, type Transaction } from '../db'
import { deliverFile } from '../lib/backup'
import { useCategories } from '../lib/categories'
import { formatPLN, newId } from '../lib/format'
import { useI18n } from '../lib/i18n'
import {
  buildAiParserPrompt,
  deleteBankProfile,
  extractJsonFromAiResponse,
  generateProfileViaAi,
  getAiParserConfig,
  getBankProfiles,
  saveAiParserConfig,
  upsertBankProfile,
  validateBankProfile,
  type AiParserConfig,
  type BankProfile,
} from '../lib/bankProfiles'
import {
  exportAnonymizedSample,
  getApplyMaskOnImport,
  getMaskRules,
  importPdfFile,
  saveMaskRules,
  setApplyMaskOnImport,
  testProfileOnFile,
  type MaskRule,
} from '../lib/importPdf'
import { matchRule, suggestPattern } from '../lib/rules'
import { getSharedNames, sharedStrings, SPLIT_MODES, splitLabel, type Payer, type SplitMode } from '../lib/shared'
import { useToast } from './Toast'
import { SwipeRow } from './SwipeRow'
import { CategorySelect } from './TransactionEditor'
import { Sheet } from './ui'

function reviewRank(t: Transaction): number {
  if (t.suggestedAction === 'ignore') return 2
  if (t.categoryId) return 1
  return 0
}

function NoteInput({ tx }: { tx: Transaction }) {
  const { t } = useI18n()
  const [val, setVal] = useState(tx.note)
  const commit = async () => {
    const trimmed = val.trim()
    if (trimmed !== tx.note) {
      await db.transactions.update(tx.id, { note: trimmed, updatedAt: Date.now() })
    }
  }
  return (
    <input
      className="review-note-input"
      value={val}
      onChange={(e) => setVal(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      placeholder={t.import.notePlaceholder}
      aria-label={t.import.noteAria}
    />
  )
}

export function ImportScreen() {
  const toast = useToast()
  const { lang, t } = useI18n()
  const names = getSharedNames(lang)
  const sh = sharedStrings(lang)
  const [statementOwner, setStatementOwner] = useState<Payer>('me')
  const { path } = useCategories()
  const fileRef = useRef<HTMLInputElement>(null)
  const sampleRef = useRef<HTMLInputElement>(null)
  const testPdfRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [sampleBusy, setSampleBusy] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [showSample, setShowSample] = useState(false)
  const [showMaskRules, setShowMaskRules] = useState(false)
  const [showProfiles, setShowProfiles] = useState(false)
  const [showAiSettings, setShowAiSettings] = useState(false)
  const [maskRules, setMaskRules] = useState<MaskRule[]>(() => getMaskRules())
  const [findDraft, setFindDraft] = useState('')
  const [replaceDraft, setReplaceDraft] = useState('')
  const [applyOnImport, setApplyOnImport] = useState(() => getApplyMaskOnImport())
  const [maskAmounts, setMaskAmounts] = useState(true)
  const [sampleFile, setSampleFile] = useState<File | null>(null)
  const [samplePreview, setSamplePreview] = useState<{ fileName: string; text: string } | null>(null)
  const [bankProfiles, setBankProfiles] = useState<BankProfile[]>(() => getBankProfiles())
  const [aiConfig, setAiConfig] = useState<AiParserConfig>(() => getAiParserConfig())
  const [aiBusy, setAiBusy] = useState(false)
  const [profileSheetOpen, setProfileSheetOpen] = useState(false)
  const [profileJsonDraft, setProfileJsonDraft] = useState('')
  const [profileError, setProfileError] = useState<string | null>(null)
  const [profileTestResult, setProfileTestResult] = useState<{
    fileName: string
    detected: boolean
    count: number
    preview: Array<{ date: string; amount: number; kind: 'expense' | 'income'; note: string }>
  } | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const addMaskRule = () => {
    const find = findDraft.trim()
    if (find.length < 2) return
    const next = [...maskRules, { id: newId(), find, replace: replaceDraft.trim() }]
    setMaskRules(next)
    saveMaskRules(next)
    setFindDraft('')
    setReplaceDraft('')
  }

  const removeMaskRule = (id: string) => {
    const next = maskRules.filter((r) => r.id !== id)
    setMaskRules(next)
    saveMaskRules(next)
  }

  const toggleApplyOnImport = (v: boolean) => {
    setApplyOnImport(v)
    setApplyMaskOnImport(v)
  }

  const updateAiConfig = (patch: Partial<AiParserConfig>) => {
    const next = { ...aiConfig, ...patch }
    setAiConfig(next)
    saveAiParserConfig(next)
  }

  const runProfileTest = async (file: File, jsonText: string) => {
    setProfileError(null)
    setProfileTestResult(null)
    try {
      const parsed = extractJsonFromAiResponse(jsonText)
      const res = validateBankProfile(parsed)
      if (!res.ok) {
        setProfileError(res.error)
        return
      }
      const tested = await testProfileOnFile(file, res.profile)
      setProfileTestResult({
        fileName: file.name,
        detected: tested.detected,
        count: tested.count,
        preview: tested.preview.map((p) => ({
          date: p.date,
          amount: p.amount,
          kind: p.kind === 'income' ? 'income' : 'expense',
          note: p.note,
        })),
      })
    } catch (err) {
      setProfileError((err as Error).message)
    }
  }

  const handleSaveProfile = () => {
    setProfileError(null)
    try {
      const parsed = extractJsonFromAiResponse(profileJsonDraft)
      const res = validateBankProfile(parsed)
      if (!res.ok) {
        setProfileError(res.error)
        return
      }
      const next = upsertBankProfile(res.profile)
      setBankProfiles(next)
      setProfileSheetOpen(false)
      setProfileJsonDraft('')
      setProfileTestResult(null)
      toast(
        lang === 'uk'
          ? `Профіль «${res.profile.name}» збережено`
          : lang === 'pl'
            ? `Profil „${res.profile.name}” zapisany`
            : `Profile "${res.profile.name}" saved`,
      )
    } catch (err) {
      setProfileError((err as Error).message)
    }
  }

  const handleGenerateViaAi = async () => {
    if (!samplePreview) return
    if (!aiConfig.apiKey.trim()) {
      setSamplePreview(null)
      setShowProfiles(true)
      setShowAiSettings(true)
      toast(
        lang === 'uk'
          ? 'Спочатку додай API-ключ у «Профілі банків → AI API»'
          : lang === 'pl'
            ? 'Najpierw dodaj klucz API w „Profile banków → AI API”'
            : 'First add your API key in "Bank profiles → AI API"',
      )
      return
    }
    setAiBusy(true)
    try {
      const profile = await generateProfileViaAi(samplePreview.text, aiConfig)
      const pretty = JSON.stringify(
        {
          name: profile.name,
          detectPattern: profile.detectPattern,
          dateFormat: profile.dateFormat,
          txStartPattern: profile.txStartPattern,
          amountPattern: profile.amountPattern,
          decimalSeparator: profile.decimalSeparator,
          amountMode: profile.amountMode,
          debitPattern: profile.debitPattern,
          creditPattern: profile.creditPattern,
          ignoreLinePattern: profile.ignoreLinePattern,
          startAfterPattern: profile.startAfterPattern,
          stopAtPattern: profile.stopAtPattern,
          noteSource: profile.noteSource,
        },
        null,
        2,
      )
      setSamplePreview(null)
      setShowProfiles(true)
      setProfileJsonDraft(pretty)
      setProfileError(null)
      setProfileTestResult(null)
      setProfileSheetOpen(true)
      if (sampleFile) {
        await runProfileTest(sampleFile, pretty)
      }
      toast(
        lang === 'uk'
          ? `AI згенерував профіль «${profile.name}»`
          : lang === 'pl'
            ? `AI wygenerował profil „${profile.name}”`
            : `AI generated profile "${profile.name}"`,
      )
    } catch (err) {
      toast((err as Error).message)
    } finally {
      setAiBusy(false)
    }
  }
  const [showRules, setShowRules] = useState(false)
  const [showQueue, setShowQueue] = useState(true)
  const [ruleDraft, setRuleDraft] = useState<{ txId: string; pattern: string; categoryId: string } | null>(null)

  const reviewRaw = useLiveQuery(() => db.transactions.where('status').equals('review').toArray(), [])
  const rules = useLiveQuery(() => db.rules.toArray(), []) ?? []

  const queue = useMemo(() => {
    const list = [...(reviewRaw ?? [])]
    list.sort((a, b) => {
      const ra = ruleDraft?.txId === a.id ? 0 : reviewRank(a)
      const rb = ruleDraft?.txId === b.id ? 0 : reviewRank(b)
      return ra - rb || b.date.localeCompare(a.date)
    })
    return list
  }, [reviewRaw, ruleDraft?.txId])

  const readyItems = useMemo(() => queue.filter((t) => t.suggestedAction === 'ignore' || !!t.categoryId), [queue])

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setBusy(true)
    setErrorMsg(null)
    try {
      let totalAdded = 0
      let totalDup = 0
      const banks = new Set<string>()
      for (const file of Array.from(files)) {
        const res = await importPdfFile(file, statementOwner)
        totalAdded += res.added
        totalDup += res.duplicates
        banks.add(res.bank)
      }
      toast(t.import.importDone(totalAdded, [...banks].join(', '), totalDup))
    } catch (e) {
      setErrorMsg((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const approveAllReady = async () => {
    const now = Date.now()
    await db.transactions.bulkPut(
      readyItems.map((t) => ({
        ...t,
        status: t.suggestedAction === 'ignore' ? 'ignored' : 'ok',
        updatedAt: now,
      })),
    )
    toast(t.import.approvedCount(readyItems.length))
  }

  const approveOne = async (tx: Transaction) => {
    if (!tx.categoryId) return
    await db.transactions.update(tx.id, { status: 'ok', updatedAt: Date.now() })
    if (ruleDraft?.txId === tx.id) setRuleDraft(null)
    toast(t.import.approvedOne, { label: t.common.undo, run: () => db.transactions.update(tx.id, { status: 'review' }) })
  }

  const ignoreOne = async (tx: Transaction) => {
    await db.transactions.update(tx.id, { status: 'ignored', updatedAt: Date.now() })
    if (ruleDraft?.txId === tx.id) setRuleDraft(null)
    toast(t.import.skippedOne, { label: t.common.undo, run: () => db.transactions.update(tx.id, { status: 'review' }) })
  }

  const onCategoryChange = async (tx: Transaction, categoryId: string) => {
    await db.transactions.update(tx.id, {
      categoryId,
      suggestedAction: 'ok',
      matchedRule: t.import.changedManually,
      updatedAt: Date.now(),
    })
    setRuleDraft({ txId: tx.id, pattern: suggestPattern(tx.note || tx.rawDescription || ''), categoryId })
  }

  const saveRuleFromDraft = async () => {
    if (!ruleDraft) return
    const pattern = ruleDraft.pattern.trim().toLowerCase()
    if (!pattern) return
    const rule: Rule = {
      id: newId(),
      pattern,
      categoryId: ruleDraft.categoryId,
      action: 'categorize',
      createdAt: Date.now(),
    }
    await db.rules.add(rule)

    // Od razu zastosuj nową regułę do pozostałych pozycji bez kategorii w kolejce
    const allRules = [...rules, rule]
    const updates: Transaction[] = []
    for (const item of queue) {
      if (item.id === ruleDraft.txId || item.categoryId || item.suggestedAction === 'ignore') continue
      const hit = matchRule(`${item.note}\n${item.rawDescription ?? ''}`, allRules)
      if (hit && hit.action !== 'ignore') {
        updates.push({
          ...item,
          categoryId: hit.categoryId,
          matchedRule: t.import.ruleMatch(hit.pattern),
          updatedAt: Date.now(),
        })
      }
    }
    if (updates.length > 0) await db.transactions.bulkPut(updates)
    setRuleDraft(null)
    toast(t.import.ruleSaved(pattern, updates.length))
  }

  return (
    <div className="screen">
      <section className="card">
        <button
          type="button"
          className="day-header"
          onClick={() => setShowImport((s) => !s)}
          style={{ width: '100%' }}
        >
          <span>{t.import.title}</span>
          <span className="muted">{showImport ? '▾' : '▸'}</span>
        </button>
        {showImport && (
          <div className="stack" style={{ marginTop: 10 }}>
            <p className="hint" style={{ margin: 0 }}>{t.import.hint}</p>
            <div className="field" style={{ marginBottom: 4 }}>
              <span>{sh.statementOwner}</span>
              <div className="segmented">
                <button type="button" className={statementOwner === 'me' ? 'active' : ''} onClick={() => setStatementOwner('me')}>
                  {names.me}
                </button>
                <button type="button" className={statementOwner === 'partner' ? 'active' : ''} onClick={() => setStatementOwner('partner')}>
                  {names.partner}
                </button>
              </div>
            </div>
            <button className="btn primary" disabled={busy} onClick={() => fileRef.current?.click()}>
              {busy ? t.import.processing : t.import.pickFiles}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="application/pdf,.pdf"
              multiple
              hidden
              onChange={(e) => {
                handleFiles(e.target.files)
                e.target.value = ''
              }}
            />
            {errorMsg && (
              <div className="error-box">
                <pre>{errorMsg}</pre>
                <div className="row gap">
                  <button
                    className="btn small"
                    onClick={() => navigator.clipboard?.writeText(errorMsg).then(() => toast(t.import.copiedError))}
                  >
                    {t.common.copy}
                  </button>
                  <button className="btn small" onClick={() => setErrorMsg(null)}>
                    {t.common.close}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {queue.length > 0 && (
      <section className="stack" style={{ gap: 8 }}>
        <div className="row gap center-v" style={{ flexWrap: 'wrap', rowGap: 6 }}>
          <button
            type="button"
            className="day-header grow"
            onClick={() => setShowQueue((s) => !s)}
            style={{ width: 'auto', padding: 0, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', justifyContent: 'flex-start', gap: 6 }}
          >
            <span>{t.import.queueTitle(queue.length)}</span>
            <span className="muted" style={{ fontSize: 11 }}>{showQueue ? '▾' : '▸'}</span>
          </button>
          <div className="row gap" style={{ flexWrap: 'wrap' }}>
            <button
              className="btn small danger"
              onClick={async () => {
                if (!window.confirm(t.import.clearQueueConfirm(queue.length))) return
                await db.transactions.where('status').equals('review').delete()
                toast(t.import.queueCleared)
              }}
            >
              {t.import.clearQueue}
            </button>
            {readyItems.length > 0 && (
              <button className="btn small primary" onClick={approveAllReady}>
                {t.import.approveMatched(readyItems.length)}
              </button>
            )}
          </div>
        </div>

        {showQueue && queue.map((tx) => {
          const isIgnore = tx.suggestedAction === 'ignore'
          const noRule = !tx.categoryId && !isIgnore
          const draftOpen = ruleDraft?.txId === tx.id
          return (
            <SwipeRow
              key={tx.id}
              className="swipe-card-wrap"
              rightLabel={t.import.swipeApprove}
              leftLabel={t.import.skip}
              rightDisabled={!tx.categoryId}
              onSwipeRight={() => approveOne(tx)}
              onSwipeLeft={() => ignoreOne(tx)}
            >
              <div className={`card review-card ${noRule ? 'needs-cat' : ''} ${isIgnore ? 'is-ignore' : ''}`}>
              <div className="review-top">
                <span className="muted small">
                  {tx.date.split('-').reverse().join('.')} · {tx.account ?? 'Import'}
                </span>
                <span className={`tx-amount ${tx.kind}`}>
                  {tx.kind === 'income' ? '+' : '−'}
                  {formatPLN(tx.amount)}
                </span>
              </div>

              <NoteInput key={tx.id} tx={tx} />
              {tx.rawDescription && <div className="review-raw">{tx.rawDescription}</div>}

              <div className="row gap center-v">
                <span className={`rule-badge ${noRule ? 'warn' : isIgnore ? 'muted' : 'ok'}`}>
                  {tx.matchedRule ?? t.import.noRule}
                </span>
              </div>

              {tx.kind === 'expense' && (
                <div className="stack" style={{ gap: 6, marginBottom: 6 }}>
                  <div className="segmented" style={{ fontSize: 12 }}>
                    {(['me', 'partner'] as Payer[]).map((p) => (
                      <button
                        key={p}
                        type="button"
                        className={(tx.paidBy ?? 'me') === p ? 'active' : ''}
                        onClick={() => db.transactions.update(tx.id, { paidBy: p, updatedAt: Date.now() })}
                      >
                        {names[p]}
                      </button>
                    ))}
                  </div>
                  <div className="segmented" style={{ fontSize: 11.5 }}>
                    {SPLIT_MODES.map((m: SplitMode) => (
                      <button
                        key={m}
                        type="button"
                        className={(tx.split ?? 'personal') === m ? 'active' : ''}
                        onClick={() => db.transactions.update(tx.id, { split: m, updatedAt: Date.now() })}
                      >
                        {splitLabel(m, lang)}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div className="row gap center-v">
                <div className="grow">
                  <CategorySelect kind={tx.kind} value={tx.categoryId} onChange={(id) => onCategoryChange(tx, id)} />
                </div>
                <button className="btn small" onClick={() => ignoreOne(tx)}>
                  {t.import.skip}
                </button>
                <button className="btn small primary" disabled={!tx.categoryId} onClick={() => approveOne(tx)}>
                  {t.import.approve}
                </button>
              </div>

              {draftOpen && (
                <div className="rule-prompt">
                  <span className="small muted">{t.import.rememberPrompt}</span>
                  <div className="row gap">
                    <input
                      value={ruleDraft.pattern}
                      onChange={(e) => setRuleDraft({ ...ruleDraft, pattern: e.target.value })}
                      placeholder={t.import.keywordPlaceholder}
                    />
                    <button className="btn small primary" onClick={saveRuleFromDraft}>
                      {t.import.remember}
                    </button>
                  </div>
                </div>
              )}
              </div>
            </SwipeRow>
          )
        })}
      </section>
      )}

      <section className="card">
        <button className="day-header" onClick={() => setShowRules((s) => !s)} style={{ width: '100%' }}>
          <span>{t.import.rulesTitle(rules.length)}</span>
          <span className="muted">{showRules ? '▾' : '▸'}</span>
        </button>
        {showRules && (
          <div className="stack" style={{ marginTop: 8 }}>
            {rules.map((r) => (
              <div key={r.id} className="row gap center-v rule-row">
                <div className="grow small">
                  <strong>„{r.pattern}”</strong> → {r.action === 'ignore' ? <span className="muted">{t.import.skipTransfer}</span> : path(r.categoryId)}
                </div>
                <button className="icon-btn small" onClick={() => db.rules.delete(r.id)} aria-label={t.import.deleteRuleAria}>
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="card">
        <button className="day-header" onClick={() => setShowSample((s) => !s)} style={{ width: '100%' }}>
          <span>
            {lang === 'uk'
              ? `🛡️ Анонімізація та зразок (.txt)${maskRules.length ? ` (${maskRules.length})` : ''}`
              : lang === 'pl'
                ? `🛡️ Anonimizacja i próbka (.txt)${maskRules.length ? ` (${maskRules.length})` : ''}`
                : `🛡️ Anonymization & sample (.txt)${maskRules.length ? ` (${maskRules.length})` : ''}`}
          </span>
          <span className="muted">{showSample ? '▾' : '▸'}</span>
        </button>
        {showSample && (
          <div className="stack" style={{ marginTop: 10, gap: 10 }}>
            <p className="hint" style={{ margin: 0 }}>
              {lang === 'uk'
                ? 'Список фраз зберігається лише локально на цьому пристрої (у Supabase не надсилається). Якщо залишити поле «На що» порожнім — замінить на [***].'
                : lang === 'pl'
                  ? 'Lista fraz zapisuje się wyłącznie lokalnie na tym urządzeniu (nie trafia do Supabase). Puste pole „Na co” zamieni tekst na [***].'
                  : 'Phrases are stored locally on this device only (never synced to Supabase). Leave replacement empty to use [***].'}
            </p>

            {maskRules.length > 0 && (
              <div className="stack" style={{ gap: 6 }}>
                <button
                  type="button"
                  className="day-header"
                  onClick={() => setShowMaskRules((s) => !s)}
                  style={{ width: '100%', padding: '4px 0' }}
                >
                  <span className="small">
                    {lang === 'uk'
                      ? `📝 Збережені фрази (${maskRules.length})`
                      : lang === 'pl'
                        ? `📝 Zapisane frazy (${maskRules.length})`
                        : `📝 Saved phrases (${maskRules.length})`}
                  </span>
                  <span className="muted">{showMaskRules ? '▾' : '▸'}</span>
                </button>
                {showMaskRules && (
                  <div className="stack" style={{ gap: 6, maxHeight: 220, overflowY: 'auto', paddingRight: 2 }}>
                    {maskRules.map((r) => (
                      <div key={r.id} className="row gap center-v rule-row">
                        <div className="grow small">
                          <strong>{r.find}</strong> → <span className="muted">{r.replace || '[***]'}</span>
                        </div>
                        <button
                          type="button"
                          className="icon-btn small"
                          onClick={() => removeMaskRule(r.id)}
                          aria-label={t.common.delete}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="stack" style={{ gap: 6 }}>
              <div className="row gap">
                <input
                  className="grow"
                  value={findDraft}
                  onChange={(e) => setFindDraft(e.target.value)}
                  placeholder={lang === 'uk' ? 'Що замінити (напр. Roman Żukowski)' : lang === 'pl' ? 'Co zamienić (np. Jan Kowalski)' : 'Find (e.g. John Doe)'}
                />
                <input
                  className="grow"
                  value={replaceDraft}
                  onChange={(e) => setReplaceDraft(e.target.value)}
                  placeholder={lang === 'uk' ? 'На що (порожньо = [***])' : lang === 'pl' ? 'Na co (puste = [***])' : 'Replace (empty = [***])'}
                />
              </div>
              <button type="button" className="btn small" disabled={findDraft.trim().length < 2} onClick={addMaskRule}>
                + {lang === 'uk' ? 'Додати правило' : lang === 'pl' ? 'Dodaj regułę' : 'Add rule'}
              </button>
            </div>

            <label className="row gap center-v">
              <input
                type="checkbox"
                checked={applyOnImport}
                onChange={(e) => toggleApplyOnImport(e.target.checked)}
                style={{ width: 'auto' }}
              />
              <span className="small">
                {lang === 'uk'
                  ? 'Застосовувати ці правила також при звичайному імпорті PDF'
                  : lang === 'pl'
                    ? 'Stosuj te reguły także przy zwykłym imporcie PDF'
                    : 'Also apply these rules during regular PDF import'}
              </span>
            </label>

            <label className="row gap center-v">
              <input
                type="checkbox"
                checked={maskAmounts}
                onChange={(e) => setMaskAmounts(e.target.checked)}
                style={{ width: 'auto' }}
              />
              <span className="small">
                {lang === 'uk' ? 'У зразку .txt замінити суми на 12,34' : lang === 'pl' ? 'W próbce .txt zamień kwoty na 12,34' : 'In .txt sample replace amounts with 12.34'}
              </span>
            </label>
            <input
              ref={sampleRef}
              type="file"
              accept="application/pdf,.pdf"
              style={{ display: 'none' }}
              onChange={async (e) => {
                const file = e.target.files?.[0]
                e.target.value = ''
                if (!file) return
                setSampleBusy(true)
                try {
                  setSampleFile(file)
                  const txt = await exportAnonymizedSample(file, maskRules, maskAmounts)
                  setSamplePreview({
                    fileName: `sample-${file.name.replace(/\.pdf$/i, '')}.txt`,
                    text: txt,
                  })
                } catch (err) {
                  toast((err as Error).message)
                } finally {
                  setSampleBusy(false)
                }
              }}
            />
            <button type="button" className="btn" disabled={sampleBusy} onClick={() => sampleRef.current?.click()}>
              {sampleBusy
                ? '…'
                : lang === 'uk'
                  ? '👁️ Підготувати й переглянути (.txt)'
                  : lang === 'pl'
                    ? '👁️ Przygotuj i podglądnij (.txt)'
                    : '👁️ Prepare & preview (.txt)'}
            </button>
          </div>
        )}
      </section>

      <section className="card">
        <button className="day-header" onClick={() => setShowProfiles((s) => !s)} style={{ width: '100%' }}>
          <span>
            {lang === 'uk'
              ? `🏦 Профілі банків (свої парсери)${bankProfiles.length ? ` (${bankProfiles.length})` : ''}`
              : lang === 'pl'
                ? `🏦 Profile banków (własne parsery)${bankProfiles.length ? ` (${bankProfiles.length})` : ''}`
                : `🏦 Bank profiles (custom parsers)${bankProfiles.length ? ` (${bankProfiles.length})` : ''}`}
          </span>
          <span className="muted">{showProfiles ? '▾' : '▸'}</span>
        </button>
        {showProfiles && (
          <div className="stack" style={{ marginTop: 10, gap: 10 }}>
            <p className="hint" style={{ margin: 0 }}>
              {lang === 'uk'
                ? 'Вбудовані: Bank Millennium і Trade Republic. Тут можна додати будь-який інший банк через JSON-шаблон (від AI-чату вручну або автоматично через API).'
                : lang === 'pl'
                  ? 'Wbudowane: Bank Millennium i Trade Republic. Tutaj możesz dodać dowolny inny bank przez szablon JSON (z czatu AI ręcznie lub automatycznie przez API).'
                  : 'Built-in: Bank Millennium and Trade Republic. Add any other bank via a JSON template (from an AI chat manually or automatically via API).'}
            </p>

            {bankProfiles.length > 0 && (
              <div className="stack" style={{ gap: 6 }}>
                {bankProfiles.map((p) => (
                  <div key={p.id} className="row gap center-v rule-row">
                    <div className="grow small">
                      <strong>{p.name}</strong>{' '}
                      <span className="muted">({p.dateFormat})</span>
                    </div>
                    <button
                      type="button"
                      className="icon-btn small"
                      onClick={() => setBankProfiles(deleteBankProfile(p.id))}
                      aria-label={t.common.delete}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            )}

            <button
              type="button"
              className="btn primary small"
              onClick={() => {
                setProfileError(null)
                setProfileTestResult(null)
                setProfileSheetOpen(true)
              }}
            >
              + {lang === 'uk' ? 'Додати / імпортувати JSON-профіль' : lang === 'pl' ? 'Dodaj / importuj profil JSON' : 'Add / import JSON profile'}
            </button>

            <button
              type="button"
              className="day-header"
              onClick={() => setShowAiSettings((s) => !s)}
              style={{ width: '100%', padding: '6px 0' }}
            >
              <span className="small">
                {lang === 'uk'
                  ? `🔑 AI API для авторозпізнавання${aiConfig.apiKey ? ' (підключено)' : ''}`
                  : lang === 'pl'
                    ? `🔑 AI API do autorozpoznawania${aiConfig.apiKey ? ' (połączono)' : ''}`
                    : `🔑 AI API for auto-detection${aiConfig.apiKey ? ' (connected)' : ''}`}
              </span>
              <span className="muted">{showAiSettings ? '▾' : '▸'}</span>
            </button>

            {showAiSettings && (
              <div className="stack" style={{ gap: 8 }}>
                <p className="hint" style={{ margin: 0 }}>
                  {lang === 'uk'
                    ? 'Ключ зберігається лише локально на цьому пристрої (не синхронізується в Supabase). В AI відправляється тільки анонімізований зразок.'
                    : lang === 'pl'
                      ? 'Klucz zapisuje się wyłącznie lokalnie na tym urządzeniu (nie trafia do Supabase). Do AI wysyłana jest tylko zanonimizowana próbka.'
                      : 'The key is stored locally on this device only (never synced to Supabase). Only the anonymized sample is sent to AI.'}
                </p>
                <div className="segmented">
                  <button
                    type="button"
                    className={aiConfig.provider === 'gemini' ? 'active' : ''}
                    onClick={() => updateAiConfig({ provider: 'gemini' })}
                  >
                    Gemini
                  </button>
                  <button
                    type="button"
                    className={aiConfig.provider === 'openai' ? 'active' : ''}
                    onClick={() => updateAiConfig({ provider: 'openai' })}
                  >
                    OpenAI
                  </button>
                </div>
                <input
                  type="password"
                  value={aiConfig.apiKey}
                  onChange={(e) => updateAiConfig({ apiKey: e.target.value })}
                  placeholder={aiConfig.provider === 'gemini' ? 'AIza...' : 'sk-...'}
                  autoComplete="off"
                />
                <input
                  value={aiConfig.model ?? ''}
                  onChange={(e) => updateAiConfig({ model: e.target.value })}
                  placeholder={aiConfig.provider === 'gemini' ? 'Model (default: gemini-2.5-flash)' : 'Model (default: gpt-4o-mini)'}
                />
              </div>
            )}
          </div>
        )}
      </section>

      {samplePreview && (
        <Sheet
          title={
            lang === 'uk'
              ? '👁️ Попередній перегляд (.txt)'
              : lang === 'pl'
                ? '👁️ Podgląd pliku (.txt)'
                : '👁️ File preview (.txt)'
          }
          onClose={() => setSamplePreview(null)}
        >
          <p className="hint" style={{ marginTop: 0 }}>
            {lang === 'uk'
              ? 'Перевір текст (можеш одразу щось підправити вручну) перед збереженням чи відправкою.'
              : lang === 'pl'
                ? 'Sprawdź tekst (możesz go od razu poprawić ręcznie) przed zapisaniem lub wysłaniem.'
                : 'Review the text (you can edit it manually) before saving or sharing.'}
          </p>
          <textarea
            value={samplePreview.text}
            onChange={(e) => setSamplePreview({ ...samplePreview, text: e.target.value })}
            rows={14}
            style={{
              width: '100%',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 16,
              lineHeight: 1.4,
              marginBottom: 12,
              resize: 'vertical',
            }}
          />
          <div className="stack" style={{ gap: 8 }}>
            <div className="row gap">
              <button
                type="button"
                className="btn grow"
                onClick={async () => {
                  try {
                    const prompt = buildAiParserPrompt(samplePreview.text)
                    await navigator.clipboard.writeText(prompt)
                    toast(
                      lang === 'uk'
                        ? 'Промпт скопійовано — встав його в AI, а JSON додай у «Профілі банків»'
                        : lang === 'pl'
                          ? 'Prompt skopiowany — wklej do AI, a JSON dodaj w „Profile banków”'
                          : 'Prompt copied — paste into AI, then add the JSON in "Bank profiles"',
                    )
                  } catch {
                    toast(lang === 'uk' ? 'Не вдалося скопіювати' : lang === 'pl' ? 'Nie udało się skopiować' : 'Copy failed')
                  }
                }}
              >
                {lang === 'uk' ? '🤖 Промпт для AI' : lang === 'pl' ? '🤖 Prompt dla AI' : '🤖 AI Prompt'}
              </button>
              <button
                type="button"
                className="btn primary grow"
                disabled={aiBusy}
                onClick={handleGenerateViaAi}
              >
                {aiBusy
                  ? '…'
                  : lang === 'uk'
                    ? '✨ Через AI API'
                    : lang === 'pl'
                      ? '✨ Przez AI API'
                      : '✨ Via AI API'}
              </button>
            </div>
            <div className="row gap">
              <button
                type="button"
                className="btn grow"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(samplePreview.text)
                    toast(lang === 'uk' ? 'Скопійовано в буфер' : lang === 'pl' ? 'Skopiowano do schowka' : 'Copied to clipboard')
                  } catch {
                    toast(lang === 'uk' ? 'Не вдалося скопіювати' : lang === 'pl' ? 'Nie udało się skopiować' : 'Copy failed')
                  }
                }}
              >
                {lang === 'uk' ? '📋 Скопіювати .txt' : lang === 'pl' ? '📋 Kopiuj .txt' : '📋 Copy .txt'}
              </button>
              <button
                type="button"
                className="btn grow"
                onClick={async () => {
                  try {
                    const out = new File([samplePreview.text], samplePreview.fileName, {
                      type: 'text/plain;charset=utf-8',
                    })
                    const ok = await deliverFile(out)
                    if (ok) {
                      toast(
                        lang === 'uk'
                          ? 'Анонімізований зразок збережено'
                          : lang === 'pl'
                            ? 'Zanonimizowana próbka zapisana'
                            : 'Anonymized sample saved',
                      )
                      setSamplePreview(null)
                    }
                  } catch (err) {
                    toast((err as Error).message)
                  }
                }}
              >
                {lang === 'uk' ? '💾 Зберегти .txt' : lang === 'pl' ? '💾 Zapisz .txt' : '💾 Save .txt'}
              </button>
            </div>
          </div>
        </Sheet>
      )}

      {profileSheetOpen && (
        <Sheet
          title={
            lang === 'uk'
              ? '🏦 Профіль банку (JSON)'
              : lang === 'pl'
                ? '🏦 Profil banku (JSON)'
                : '🏦 Bank profile (JSON)'
          }
          onClose={() => setProfileSheetOpen(false)}
        >
          <p className="hint" style={{ marginTop: 0 }}>
            {lang === 'uk'
              ? 'Встав JSON-шаблон від AI, перевір його локально на своєму PDF і збережи.'
              : lang === 'pl'
                ? 'Wklej szablon JSON od AI, przetestuj lokalnie na swoim PDF i zapisz.'
                : 'Paste the JSON template from AI, test it locally on your PDF, and save.'}
          </p>
          <textarea
            value={profileJsonDraft}
            onChange={(e) => setProfileJsonDraft(e.target.value)}
            rows={10}
            placeholder={'{\n  "name": "ING",\n  "detectPattern": "ING Bank",\n  "dateFormat": "YYYY-MM-DD",\n  "txStartPattern": "^\\\\d{4}-\\\\d{2}-\\\\d{2}",\n  "decimalSeparator": ",",\n  "amountMode": "signed",\n  "noteSource": "rest_of_lines"\n}'}
            style={{
              width: '100%',
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 16,
              lineHeight: 1.4,
              marginBottom: 10,
              resize: 'vertical',
            }}
          />
          {profileError && (
            <div className="error-box" style={{ marginBottom: 10 }}>
              <pre>{profileError}</pre>
            </div>
          )}
          <input
            ref={testPdfRef}
            type="file"
            accept="application/pdf,.pdf"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) {
                setSampleFile(file)
                void runProfileTest(file, profileJsonDraft)
              }
            }}
          />
          {profileTestResult && (
            <div
              className="rule-row"
              style={{ marginBottom: 10, display: 'block', padding: 10, borderRadius: 12 }}
            >
              <div className="small" style={{ marginBottom: 6 }}>
                <strong>{profileTestResult.fileName}</strong>:{' '}
                {profileTestResult.detected ? '✅ ' : '⚠️ '}
                {lang === 'uk'
                  ? `знайдено ${profileTestResult.count} операцій`
                  : lang === 'pl'
                    ? `znaleziono ${profileTestResult.count} operacji`
                    : `found ${profileTestResult.count} transactions`}
                {!profileTestResult.detected &&
                  (lang === 'uk'
                    ? ' (detectPattern не збігся!)'
                    : lang === 'pl'
                      ? ' (detectPattern nie pasuje!)'
                      : ' (detectPattern did not match!)')}
              </div>
              {profileTestResult.preview.map((item, idx) => (
                <div key={idx} className="row gap small" style={{ justifyContent: 'space-between', padding: '2px 0' }}>
                  <span className="muted" style={{ whiteSpace: 'nowrap' }}>{item.date}</span>
                  <span className="grow" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.note}
                  </span>
                  <strong className={item.kind === 'income' ? 'income' : 'expense'} style={{ whiteSpace: 'nowrap' }}>
                    {item.kind === 'income' ? '+' : '-'}
                    {formatPLN(item.amount)}
                  </strong>
                </div>
              ))}
            </div>
          )}
          <div className="row gap">
            <button
              type="button"
              className="btn grow"
              disabled={!profileJsonDraft.trim()}
              onClick={() => {
                if (sampleFile) void runProfileTest(sampleFile, profileJsonDraft)
                else testPdfRef.current?.click()
              }}
            >
              {lang === 'uk' ? '🧪 Перевірити на PDF' : lang === 'pl' ? '🧪 Testuj na PDF' : '🧪 Test on PDF'}
            </button>
            <button
              type="button"
              className="btn primary grow"
              disabled={!profileJsonDraft.trim()}
              onClick={handleSaveProfile}
            >
              {lang === 'uk' ? '💾 Зберегти профіль' : lang === 'pl' ? '💾 Zapisz profil' : '💾 Save profile'}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
