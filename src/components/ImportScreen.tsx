import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useRef, useState } from 'react'
import { db, type Rule, type Transaction } from '../db'
import { useCategories } from '../lib/categories'
import { formatPLN, newId } from '../lib/format'
import { importPdfFile } from '../lib/importPdf'
import { matchRule, suggestPattern } from '../lib/rules'
import { useToast } from './Toast'
import { SwipeRow } from './SwipeRow'
import { CategorySelect } from './TransactionEditor'

function reviewRank(t: Transaction): number {
  if (t.suggestedAction === 'ignore') return 2
  if (t.categoryId) return 1
  return 0
}

function NoteInput({ tx }: { tx: Transaction }) {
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
      placeholder="Komentarz / opis…"
      aria-label="Komentarz"
    />
  )
}

export function ImportScreen() {
  const toast = useToast()
  const { path } = useCategories()
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [showRules, setShowRules] = useState(false)
  const [ruleDraft, setRuleDraft] = useState<{ txId: string; pattern: string; categoryId: string } | null>(null)

  const reviewRaw = useLiveQuery(() => db.transactions.where('status').equals('review').toArray(), [])
  const rules = useLiveQuery(() => db.rules.toArray(), []) ?? []

  const queue = useMemo(() => {
    const list = [...(reviewRaw ?? [])]
    list.sort((a, b) => reviewRank(a) - reviewRank(b) || b.date.localeCompare(a.date))
    return list
  }, [reviewRaw])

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
        const res = await importPdfFile(file)
        totalAdded += res.added
        totalDup += res.duplicates
        banks.add(res.bank)
      }
      toast(`Zaimportowano ${totalAdded} z ${[...banks].join(', ')}${totalDup > 0 ? ` (pominięto duplikaty: ${totalDup})` : ''}`)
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
    toast(`Zatwierdzono ${readyItems.length} pozycji`)
  }

  const approveOne = async (tx: Transaction) => {
    if (!tx.categoryId) return
    await db.transactions.update(tx.id, { status: 'ok', updatedAt: Date.now() })
    if (ruleDraft?.txId === tx.id) setRuleDraft(null)
    toast('Zatwierdzono transakcję')
  }

  const ignoreOne = async (tx: Transaction) => {
    await db.transactions.update(tx.id, { status: 'ignored', updatedAt: Date.now() })
    if (ruleDraft?.txId === tx.id) setRuleDraft(null)
    toast('Pominięto transakcję', { label: 'Cofnij', run: () => db.transactions.update(tx.id, { status: 'review' }) })
  }

  const onCategoryChange = async (tx: Transaction, categoryId: string) => {
    await db.transactions.update(tx.id, {
      categoryId,
      suggestedAction: 'ok',
      matchedRule: 'Zmieniono ręcznie',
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
          matchedRule: `Reguła: „${hit.pattern}”`,
          updatedAt: Date.now(),
        })
      }
    }
    if (updates.length > 0) await db.transactions.bulkPut(updates)
    setRuleDraft(null)
    toast(`Zapisano regułę „${pattern}”${updates.length > 0 ? ` (dopasowano jeszcze ${updates.length})` : ''}`)
  }

  return (
    <div className="screen">
      <section className="card">
        <h3>Import wyciągu PDF</h3>
        <p className="hint">Obsługiwane formaty: Bank Millennium oraz Trade Republic. Przetwarzanie odbywa się lokalnie na Twoim urządzeniu.</p>
        <button className="btn primary" disabled={busy} onClick={() => fileRef.current?.click()}>
          {busy ? 'Przetwarzanie PDF…' : '📥 Wybierz pliki PDF'}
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
                onClick={() => navigator.clipboard?.writeText(errorMsg).then(() => toast('Skopiowano treść błędu'))}
              >
                Kopiuj
              </button>
              <button className="btn small" onClick={() => setErrorMsg(null)}>
                Zamknij
              </button>
            </div>
          </div>
        )}
      </section>

      <section className="stack">
        <div className="row gap center-v">
          <h3 className="grow" style={{ marginBottom: 0 }}>
            Do sprawdzenia ({queue.length})
          </h3>
          {queue.length > 0 && (
            <button
              className="btn small danger"
              onClick={async () => {
                if (!window.confirm(`Usunąć wszystkie ${queue.length} pozycji z kolejki „Do sprawdzenia”?`)) return
                await db.transactions.where('status').equals('review').delete()
                toast('Wyczyszczono kolejkę')
              }}
            >
              Wyczyść kolejkę
            </button>
          )}
          {readyItems.length > 0 && (
            <button className="btn small primary" onClick={approveAllReady}>
              Zatwierdź dopasowane ({readyItems.length})
            </button>
          )}
        </div>

        {reviewRaw !== undefined && queue.length === 0 && (
          <p className="empty">Kolejka jest pusta. Zaimportuj wyciąg PDF powyżej.</p>
        )}

        {queue.map((tx) => {
          const isIgnore = tx.suggestedAction === 'ignore'
          const noRule = !tx.categoryId && !isIgnore
          const draftOpen = ruleDraft?.txId === tx.id
          return (
            <SwipeRow
              key={tx.id}
              className="swipe-card-wrap"
              rightLabel="✓ Zatwierdź"
              leftLabel="Pomiń"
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
                  {tx.matchedRule ?? 'Brak reguły — wybierz kategorię'}
                </span>
              </div>

              <div className="row gap center-v">
                <div className="grow">
                  <CategorySelect kind={tx.kind} value={tx.categoryId} onChange={(id) => onCategoryChange(tx, id)} />
                </div>
                <button className="btn small" onClick={() => ignoreOne(tx)}>
                  Pomiń
                </button>
                <button className="btn small primary" disabled={!tx.categoryId} onClick={() => approveOne(tx)}>
                  Zatwierdź
                </button>
              </div>

              {draftOpen && (
                <div className="rule-prompt">
                  <span className="small muted">Zapamiętać regułę dla podobnych?</span>
                  <div className="row gap">
                    <input
                      value={ruleDraft.pattern}
                      onChange={(e) => setRuleDraft({ ...ruleDraft, pattern: e.target.value })}
                      placeholder="Słowo kluczowe"
                    />
                    <button className="btn small primary" onClick={saveRuleFromDraft}>
                      Zapamiętaj
                    </button>
                  </div>
                </div>
              )}
              </div>
            </SwipeRow>
          )
        })}
      </section>

      <section className="card">
        <button className="day-header" onClick={() => setShowRules((s) => !s)} style={{ width: '100%' }}>
          <span>Reguły kategoryzacji ({rules.length})</span>
          <span className="muted">{showRules ? '▾' : '▸'}</span>
        </button>
        {showRules && (
          <div className="stack" style={{ marginTop: 8 }}>
            {rules.map((r) => (
              <div key={r.id} className="row gap center-v rule-row">
                <div className="grow small">
                  <strong>„{r.pattern}”</strong> → {r.action === 'ignore' ? <span className="muted">Pomiń (transfer)</span> : path(r.categoryId)}
                </div>
                <button className="icon-btn small" onClick={() => db.rules.delete(r.id)} aria-label="Usuń regułę">
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
