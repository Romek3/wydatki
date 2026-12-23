import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { db, type Currency, type Transaction } from '../db'
import { deliverFile } from '../lib/backup'
import { currentMonth, formatMoney, formatMonth, formatPlain, newId, parseAmount, parseSignedAmount, todayISO } from '../lib/format'
import { useI18n } from '../lib/i18n'
import { computeSharedDebt, getSharedNames, setSharedNames } from '../lib/shared'
import { useToast } from './Toast'
import { TransactionEditor } from './TransactionEditor'
import { MonthSwitcher, Sheet } from './ui'

const ADJUST_KEY = 'wydatki-shared-adjust'

interface DebtAdjust {
  /** offset in minor units: positive = partner owes me more */
  offset: number
  /** ISO date YYYY-MM-DD */
  updatedAt: string
}

type AdjustMap = Partial<Record<Currency, DebtAdjust>>

function loadAdjustments(): AdjustMap {
  try {
    const raw = localStorage.getItem(ADJUST_KEY)
    return raw ? (JSON.parse(raw) as AdjustMap) : {}
  } catch {
    return {}
  }
}

function saveAdjustments(map: AdjustMap) {
  localStorage.setItem(ADJUST_KEY, JSON.stringify(map))
}

export function SharedScreen() {
  const toast = useToast()
  const { lang } = useI18n()
  const [month, setMonth] = useState(currentMonth())
  const [scope, setScope] = useState<'all' | 'month'>('all')
  const [names, setNames] = useState(() => getSharedNames(lang))
  const [meDraft, setMeDraft] = useState(names.me)
  const [partnerDraft, setPartnerDraft] = useState(names.partner)
  const [adjustments, setAdjustments] = useState<AdjustMap>(() => loadAdjustments())

  const [settleDraft, setSettleDraft] = useState<{ cur: Currency; debt: number; amountStr: string; date: string; note: string } | null>(null)
  const [editDebtDraft, setEditDebtDraft] = useState<{ cur: Currency; baseDebt: number; targetStr: string } | null>(null)
  const [editingTx, setEditingTx] = useState<Transaction | null>(null)

  const allOk = useLiveQuery(() => db.transactions.where('status').equals('ok').toArray(), [])

  const { byCurrency, history } = useMemo(() => {
    const all = allOk ?? []
    const txs = scope === 'month' ? all.filter((t) => t.date.startsWith(month)) : all
    const currencies = new Set<Currency>()
    for (const t of txs) {
      if (t.split === 'half' || t.split === 'full') currencies.add(t.currency ?? 'PLN')
    }
    for (const cur of Object.keys(adjustments) as Currency[]) {
      if (adjustments[cur]) currencies.add(cur)
    }
    if (currencies.size === 0) currencies.add('PLN')

    const list = [...currencies].map((cur) => {
      const baseDebt = computeSharedDebt(txs.filter((t) => (t.currency ?? 'PLN') === cur))
      const adj = scope === 'all' ? adjustments[cur] : undefined
      return {
        cur,
        baseDebt,
        debt: baseDebt + (adj?.offset ?? 0),
        updatedAt: adj?.updatedAt,
      }
    })

    const hist = txs
      .filter((t) => t.kind === 'transfer' && t.split === 'full')
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)

    return { byCurrency: list, history: hist }
  }, [allOk, scope, month, adjustments])

  const s =
    lang === 'uk'
      ? {
          title: '🤝 Спільний розрахунок',
          all: 'Увесь час',
          month: 'Місяць',
          settled: 'Усе розраховано',
          owesMe: (who: string) => `${who} винна мені`,
          iOwe: (who: string) => `Я винен: ${who}`,
          settle: '✓ Розрахуватися',
          settleTitle: 'Розрахунок боргу',
          settleAmount: 'Сума розрахунку',
          settleDate: 'Дата',
          settleNote: 'Нотатка',
          settleSave: 'Зберегти розрахунок',
          settledToast: 'Розрахунок збережено',
          note: 'Спільний розрахунок',
          editDebt: '✏️ Коригувати',
          editDebtTitle: 'Коригувати актуальний борг',
          editDebtHint: 'Введіть бажану суму (+ якщо винна вам, − якщо винні ви).',
          lastEdited: (d: string) => `Остання правка: ${d.split('-').reverse().join('.')}`,
          resetAdj: 'Скинути правку',
          adjSaved: 'Борг оновлено',
          historyTitle: 'Історія розрахунків',
          historyEmpty: 'Ще немає проведених розрахунків.',
          namesTitle: 'Імена учасників',
          meLabel: 'Моє ім’я',
          partnerLabel: 'Ім’я партнерки',
          saveNames: 'Зберегти імена',
          namesSaved: 'Імена збережено',
          copyReport: '📋 Скопіювати для нотаток',
          saveTxt: '📄 Зберегти .txt',
          copiedToast: 'Текст скопійовано',
        }
      : lang === 'pl'
        ? {
            title: '🤝 Wspólne rozliczenie',
            all: 'Cały czas',
            month: 'Miesiąc',
            settled: 'Wszystko rozliczone',
            owesMe: (who: string) => `${who} jest mi winna`,
            iOwe: (who: string) => `Jestem winien: ${who}`,
            settle: '✓ Rozlicz',
            settleTitle: 'Rozliczenie długu',
            settleAmount: 'Kwota rozliczenia',
            settleDate: 'Data',
            settleNote: 'Notatka',
            settleSave: 'Zapisz rozliczenie',
            settledToast: 'Rozliczenie zapisane',
            note: 'Rozliczenie wspólne',
            editDebt: '✏️ Korekta',
            editDebtTitle: 'Koryguj aktualny dług',
            editDebtHint: 'Wpisz docelową kwotę (+ jeśli jest Ci winna, − jeśli Ty jesteś winien).',
            lastEdited: (d: string) => `Ostatnia zmiana: ${d.split('-').reverse().join('.')}`,
            resetAdj: 'Resetuj korektę',
            adjSaved: 'Dług zaktualizowany',
            historyTitle: 'Historia rozliczeń',
            historyEmpty: 'Brak zapisanych rozliczeń.',
            namesTitle: 'Imiona',
            meLabel: 'Moje imię',
            partnerLabel: 'Imię partnerki',
            saveNames: 'Zapisz imiona',
            namesSaved: 'Imiona zapisane',
            copyReport: '📋 Kopiuj do notatek',
            saveTxt: '📄 Zapisz .txt',
            copiedToast: 'Skopiowano tekst',
          }
        : {
            title: '🤝 Shared balance',
            all: 'All time',
            month: 'Month',
            settled: 'All settled up',
            owesMe: (who: string) => `${who} owes me`,
            iOwe: (who: string) => `I owe ${who}`,
            settle: '✓ Settle up',
            settleTitle: 'Settle balance',
            settleAmount: 'Amount',
            settleDate: 'Date',
            settleNote: 'Note',
            settleSave: 'Save settlement',
            settledToast: 'Settlement saved',
            note: 'Shared settlement',
            editDebt: '✏️ Adjust',
            editDebtTitle: 'Adjust current balance',
            editDebtHint: 'Enter target balance (+ if owed to you, − if you owe).',
            lastEdited: (d: string) => `Last edited: ${d.split('-').reverse().join('.')}`,
            resetAdj: 'Reset adjustment',
            adjSaved: 'Balance updated',
            historyTitle: 'Settlement history',
            historyEmpty: 'No settlements recorded yet.',
            namesTitle: 'Names',
            meLabel: 'My name',
            partnerLabel: 'Partner name',
            saveNames: 'Save names',
            namesSaved: 'Names saved',
            copyReport: '📋 Copy for notes',
            saveTxt: '📄 Save .txt',
            copiedToast: 'Copied to clipboard',
          }

  const commitSettle = async () => {
    if (!settleDraft) return
    const amt = parseAmount(settleDraft.amountStr)
    if (!amt || amt <= 0) return
    const now = Date.now()
    const fromName = settleDraft.debt > 0 ? names.partner : names.me
    const toName = settleDraft.debt > 0 ? names.me : names.partner
    await db.transactions.add({
      id: newId(),
      date: settleDraft.date,
      amount: amt,
      categoryId: '',
      note: settleDraft.note.trim() || s.note,
      kind: 'transfer',
      currency: settleDraft.cur,
      account: fromName,
      toAccountName: toName,
      paidBy: settleDraft.debt > 0 ? 'partner' : 'me',
      split: 'full',
      source: 'manual',
      status: 'ok',
      createdAt: now,
      updatedAt: now,
    })
    setSettleDraft(null)
    toast(s.settledToast)
  }

  const commitAdjust = () => {
    if (!editDebtDraft) return
    const target = editDebtDraft.targetStr.trim() === '' ? 0 : parseSignedAmount(editDebtDraft.targetStr)
    if (target === null) return
    const offset = target - editDebtDraft.baseDebt
    const next: AdjustMap = {
      ...adjustments,
      [editDebtDraft.cur]: { offset, updatedAt: todayISO() },
    }
    saveAdjustments(next)
    setAdjustments(next)
    setEditDebtDraft(null)
    toast(s.adjSaved)
  }

  const resetAdjust = (cur: Currency) => {
    const next: AdjustMap = { ...adjustments }
    delete next[cur]
    saveAdjustments(next)
    setAdjustments(next)
    setEditDebtDraft(null)
    toast(s.adjSaved)
  }

  const buildReportText = () => {
    const txs = (allOk ?? [])
      .filter((t) => (scope === 'month' ? t.date.startsWith(month) : true))
      .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    const header =
      scope === 'month'
        ? `📊 ${s.title.replace('🤝 ', '')} — ${formatMonth(month, lang)}`
        : `📊 ${s.title.replace('🤝 ', '')} (${s.all})`
    const fmtTx = (t: Transaction) => {
      const d = t.date.slice(5).split('-').reverse().join('.')
      const tag = t.split === 'half' ? '50/50' : t.split === 'full' ? '100%' : ''
      const note = t.note ? ` · ${t.note}` : ''
      return `${d} · ${formatMoney(t.amount, t.currency ?? 'PLN')}${tag ? ` (${tag})` : ''}${note}`
    }

    const myPaid = txs.filter((t) => t.kind === 'expense' && (t.paidBy ?? 'me') === 'me' && (t.split === 'half' || t.split === 'full'))
    const partnerPaid = txs.filter((t) => t.kind === 'expense' && t.paidBy === 'partner' && (t.split === 'half' || t.split === 'full'))
    const transfers = txs.filter((t) => t.kind === 'transfer' && t.split === 'full')

    const lines: string[] = [header, '']
    if (myPaid.length > 0) {
      lines.push(`— ${names.me}:`)
      for (const t of myPaid) lines.push(fmtTx(t))
      lines.push('')
    }
    if (partnerPaid.length > 0) {
      lines.push(`— ${names.partner}:`)
      for (const t of partnerPaid) lines.push(fmtTx(t))
      lines.push('')
    }
    if (transfers.length > 0) {
      lines.push(`— ${s.historyTitle}:`)
      for (const t of transfers) {
        const d = t.date.slice(5).split('-').reverse().join('.')
        const from = t.account || (t.paidBy === 'partner' ? names.partner : names.me)
        const to = t.toAccountName || (t.paidBy === 'partner' ? names.me : names.partner)
        lines.push(`${d} · ${from} → ${to}: ${formatMoney(t.amount, t.currency ?? 'PLN')}${t.note ? ` (${t.note})` : ''}`)
      }
      lines.push('')
    }
    for (const { cur, debt } of byCurrency) {
      if (debt === 0) lines.push(`${s.settled} (${cur})`)
      else if (debt > 0) lines.push(`${s.owesMe(names.partner)}: ${formatMoney(debt, cur)}`)
      else lines.push(`${s.iOwe(names.partner)}: ${formatMoney(-debt, cur)}`)
    }
    return lines.join('\n')
  }

  const copyReport = async () => {
    const text = buildReportText()
    try {
      await navigator.clipboard.writeText(text)
      toast(s.copiedToast)
    } catch {
      window.prompt('', text)
    }
  }

  const downloadReport = async () => {
    const text = buildReportText()
    const name = scope === 'month' ? `rozliczenie-${month}.txt` : `rozliczenie-${todayISO()}.txt`
    const file = new File([text], name, { type: 'text/plain;charset=utf-8' })
    await deliverFile(file)
  }

  const saveNames = () => {
    const next = {
      me: meDraft.trim() || names.me,
      partner: partnerDraft.trim() || names.partner,
    }
    setSharedNames(next)
    setNames(next)
    setMeDraft(next.me)
    setPartnerDraft(next.partner)
    toast(s.namesSaved)
  }

  return (
    <div className="screen">
      {scope === 'month' && <MonthSwitcher month={month} onChange={setMonth} />}

      <section className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="row gap center-v">
          <h3 className="grow" style={{ margin: 0 }}>
            {s.title}
          </h3>
          <div className="segmented" style={{ width: 'auto', fontSize: 11.5 }}>
            <button type="button" className={scope === 'all' ? 'active' : ''} onClick={() => setScope('all')}>
              {s.all}
            </button>
            <button type="button" className={scope === 'month' ? 'active' : ''} onClick={() => setScope('month')}>
              {s.month}
            </button>
          </div>
        </div>

        {byCurrency.map(({ cur, baseDebt, debt, updatedAt }) => (
          <div key={cur} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div className="row gap center-v">
              <div className="grow">
                {debt === 0 ? (
                  <div className="muted" style={{ fontWeight: 600 }}>
                    {s.settled} ({cur})
                  </div>
                ) : debt > 0 ? (
                  <>
                    <div className="muted small">{s.owesMe(names.partner)}</div>
                    <div className="income" style={{ fontSize: 20, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      +{formatMoney(debt, cur)}
                    </div>
                  </>
                ) : (
                  <>
                    <div className="muted small">{s.iOwe(names.partner)}</div>
                    <div className="expense" style={{ fontSize: 20, fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}>
                      −{formatMoney(-debt, cur)}
                    </div>
                  </>
                )}
                {updatedAt && <div className="muted small">{s.lastEdited(updatedAt)}</div>}
              </div>
              <div className="row gap" style={{ gap: 6 }}>
                {scope === 'all' && (
                  <button
                    className="btn small"
                    onClick={() =>
                      setEditDebtDraft({
                        cur,
                        baseDebt,
                        targetStr: formatPlain(debt).replace(/,00$/, ''),
                      })
                    }
                  >
                    {s.editDebt}
                  </button>
                )}
                {debt !== 0 && (
                  <button
                    className="btn small primary"
                    onClick={() =>
                      setSettleDraft({
                        cur,
                        debt,
                        amountStr: formatPlain(Math.abs(debt)).replace(/,00$/, ''),
                        date: todayISO(),
                        note: s.note,
                      })
                    }
                  >
                    {s.settle}
                  </button>
                )}
              </div>
            </div>
          </div>
        ))}
        <div className="row gap" style={{ marginTop: 4 }}>
          <button className="btn small grow" onClick={() => void copyReport()}>
            {s.copyReport}
          </button>
          <button className="btn small" onClick={() => void downloadReport()}>
            {s.saveTxt}
          </button>
        </div>
      </section>

      <section className="card">
        <h3>{s.historyTitle}</h3>
        {history.length === 0 ? (
          <p className="hint">{s.historyEmpty}</p>
        ) : (
          <div className="stack" style={{ gap: 6 }}>
            {history.map((tx) => {
              const from = tx.account || (tx.paidBy === 'partner' ? names.partner : names.me)
              const to = tx.toAccountName || (tx.paidBy === 'partner' ? names.me : names.partner)
              return (
                <button key={tx.id} className="cat-row cat-row-main" onClick={() => setEditingTx(tx)}>
                  <div className="grow" style={{ textAlign: 'left', minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>
                      {from} → {to}
                    </div>
                    <div className="muted small">
                      {tx.date.split('-').reverse().join('.')}
                      {tx.note ? ` · ${tx.note}` : ''}
                    </div>
                  </div>
                  <span style={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>
                    {formatMoney(tx.amount, tx.currency ?? 'PLN')}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </section>

      <section className="card">
        <h3>{s.namesTitle}</h3>
        <div className="stack">
          <label className="field">
            <span>{s.meLabel}</span>
            <input value={meDraft} onChange={(e) => setMeDraft(e.target.value)} />
          </label>
          <label className="field">
            <span>{s.partnerLabel}</span>
            <input value={partnerDraft} onChange={(e) => setPartnerDraft(e.target.value)} />
          </label>
          <button className="btn primary" onClick={saveNames}>
            {s.saveNames}
          </button>
        </div>
      </section>

      {settleDraft && (
        <Sheet title={`${s.settleTitle} (${settleDraft.cur})`} onClose={() => setSettleDraft(null)}>
          <div className="stack">
            <label className="field">
              <span>{s.settleAmount}</span>
              <input
                inputMode="decimal"
                value={settleDraft.amountStr}
                onChange={(e) => setSettleDraft({ ...settleDraft, amountStr: e.target.value })}
                autoFocus
              />
            </label>
            <label className="field">
              <span>{s.settleDate}</span>
              <input type="date" value={settleDraft.date} onChange={(e) => setSettleDraft({ ...settleDraft, date: e.target.value })} />
            </label>
            <label className="field">
              <span>{s.settleNote}</span>
              <input value={settleDraft.note} onChange={(e) => setSettleDraft({ ...settleDraft, note: e.target.value })} />
            </label>
            <button className="btn primary" onClick={() => void commitSettle()} disabled={!parseAmount(settleDraft.amountStr)}>
              {s.settleSave}
            </button>
          </div>
        </Sheet>
      )}

      {editDebtDraft && (
        <Sheet title={`${s.editDebtTitle} (${editDebtDraft.cur})`} onClose={() => setEditDebtDraft(null)}>
          <p className="hint">{s.editDebtHint}</p>
          <div className="stack">
            <input
              inputMode="decimal"
              value={editDebtDraft.targetStr}
              onChange={(e) => setEditDebtDraft({ ...editDebtDraft, targetStr: e.target.value })}
              autoFocus
            />
            <div className="row gap">
              {adjustments[editDebtDraft.cur] && (
                <button className="btn danger" onClick={() => resetAdjust(editDebtDraft.cur)}>
                  {s.resetAdj}
                </button>
              )}
              <button className="btn primary grow" onClick={commitAdjust}>
                {s.saveNames.replace(s.namesTitle, '') ? (lang === 'uk' ? 'Зберегти' : lang === 'pl' ? 'Zapisz' : 'Save') : 'Save'}
              </button>
            </div>
          </div>
        </Sheet>
      )}

      {editingTx && <TransactionEditor tx={editingTx} onClose={() => setEditingTx(null)} />}
    </div>
  )
}
