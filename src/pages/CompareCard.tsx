import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useApp } from '../context/useApp'
import { useT } from '../i18n'
import { ErrorState } from '../components/LoadState'
import { TranslationToggle } from '../components/TranslationToggle'
import { cardById, indonesianCard, localizeCard } from '../lib/comparisonService'
import { loadQuestionsByIds } from '../lib/questionService'
import { startSession } from '../lib/reviewSession'
import type { ComparisonCard, ComparisonCardText } from '../types/comparison'
import type { Question } from '../types/question'

const LETTERS = 'ABCDEFGH'

/*
 * Section labels in both languages, so the Indonesian view has no English headings mixed in.
 * The rest of the app chrome (nav, buttons outside this page) stays English.
 */
const L = {
  en: {
    back: 'All comparisons',
    glance: 'At a glance',
    pickWhen: 'Pick it when',
    keywords: 'Exam keywords',
    quiz: 'Which one?',
    quizIntro: 'Read the situation and pick the service. The reason shows right away.',
    quizCount: (i: number, n: number) => `Scenario ${i} of ${n}`,
    correct: 'Correct',
    wrong: (a: string) => `Not quite. The answer is ${a}.`,
    next: 'Next scenario',
    finish: 'See result',
    done: (c: number, n: number) => `You got ${c} of ${n} right.`,
    restart: 'Try again',
    grid: 'Side by side',
    aspect: 'Aspect',
    myths: 'Myth vs fact',
    myth: 'Myth',
    fact: 'Fact',
    tips: 'Exam tips',
    practice: 'Practice questions',
    practiceIntro: 'Exam-style questions where these services appear as answer choices.',
    practiceBtn: 'Practice',
    sources: 'Sources',
    checked: (d: string) => `Checked against AWS documentation on ${d}.`,
    langNote: '',
  },
  id: {
    back: 'Semua perbandingan',
    glance: 'Sekilas',
    pickWhen: 'Pilih saat',
    keywords: 'Kata kunci di soal',
    quiz: 'Yang mana?',
    quizIntro: 'Baca situasinya lalu pilih layanannya. Alasannya langsung muncul.',
    quizCount: (i: number, n: number) => `Skenario ${i} dari ${n}`,
    correct: 'Benar',
    wrong: (a: string) => `Belum tepat. Jawabannya ${a}.`,
    next: 'Skenario berikutnya',
    finish: 'Lihat hasil',
    done: (c: number, n: number) => `Benar ${c} dari ${n}.`,
    restart: 'Coba lagi',
    grid: 'Berdampingan',
    aspect: 'Aspek',
    myths: 'Mitos vs fakta',
    myth: 'Mitos',
    fact: 'Fakta',
    tips: 'Tips ujian',
    practice: 'Latihan soal',
    practiceIntro: 'Soal bergaya ujian (berbahasa Inggris, seperti ujian aslinya) dengan layanan ini sebagai pilihan jawaban.',
    practiceBtn: 'Latih',
    sources: 'Sumber',
    checked: (d: string) => `Dicek terhadap dokumentasi AWS pada ${d}.`,
    langNote: 'Versi Bahasa Indonesia. Nama layanan dan kata kunci soal tetap dalam bahasa Inggris, seperti di ujian.',
  },
}
type Labels = (typeof L)['en']

function SvcTile({ i }: { i: number }) {
  return (
    <span className={`svc-${(i % 7) + 1} svc-tile`} aria-hidden="true">
      {LETTERS[i]}
    </span>
  )
}

function Glance({ card, l }: { card: ComparisonCard; l: Labels }) {
  const cols = card.services.length >= 4 ? 'xl:grid-cols-4' : card.services.length === 3 ? 'xl:grid-cols-3' : ''
  return (
    <section aria-labelledby="cmp-glance" className="grid gap-4">
      <h2 id="cmp-glance" className="h2">{l.glance}</h2>
      <ul className={`grid list-none gap-4 p-0 md:grid-cols-2 ${cols}`}>
        {card.services.map((s, i) => (
          <li key={s.name} className={`svc-${(i % 7) + 1} svc-card flex flex-col gap-3 p-5`}>
            <div className="flex items-center gap-3">
              <SvcTile i={i} />
              <h3 className="svc-name text-base font-bold leading-tight">{s.name}</h3>
            </div>
            <p className="font-[family-name:var(--font-display)] text-xl font-bold leading-snug text-[var(--color-forest-ink)]">
              {s.role}
            </p>
            <p className="text-[15px] leading-relaxed text-[var(--text-secondary)]">{s.tagline}</p>
            <div>
              <p className="mb-1.5 text-sm font-semibold text-[var(--muted)]">{l.keywords}</p>
              <ul className="flex list-none flex-wrap gap-1.5 p-0" lang="en">
                {s.keywords.map((k) => (
                  <li key={k} className="kw">{k}</li>
                ))}
              </ul>
            </div>
            <div className="mt-auto border-t border-[var(--border-subtle)] pt-3">
              <p className="mb-1 text-sm font-semibold text-[var(--muted)]">{l.pickWhen}</p>
              <ul className="grid list-none gap-1.5 p-0 text-[15px] leading-snug">
                {s.useWhen.map((u) => (
                  <li key={u} className="flex gap-2">
                    <span aria-hidden="true" className="svc-name font-bold">›</span>
                    <span>{u}</span>
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Quiz({ card, l }: { card: ComparisonCard; l: Labels }) {
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState<string | null>(null)
  const [score, setScore] = useState(0)
  const [done, setDone] = useState(false)
  const total = card.scenarios.length
  const sc = card.scenarios[index]

  const pick = (name: string) => {
    if (picked) return
    setPicked(name)
    if (name === sc.answer) setScore((n) => n + 1)
  }
  const next = () => {
    if (index + 1 >= total) return setDone(true)
    setIndex(index + 1)
    setPicked(null)
  }
  const restart = () => {
    setIndex(0)
    setPicked(null)
    setScore(0)
    setDone(false)
  }

  return (
    <section aria-labelledby="cmp-quiz" className="card grid gap-5 !p-6 sm:!p-7">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="cmp-quiz" className="h2">{l.quiz}</h2>
        {!done && <span className="chip font-mono">{l.quizCount(index + 1, total)}</span>}
      </div>

      {done ? (
        <div className="grid justify-items-start gap-3" role="status">
          <p className="num text-3xl font-bold text-[var(--color-forest-ink)]">{l.done(score, total)}</p>
          <button type="button" className="btn-primary" onClick={restart}>{l.restart}</button>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] lg:items-start">
          <div className="grid gap-3">
            <p className="text-sm text-[var(--muted)]">{l.quizIntro}</p>
            <p className="q-stem">{sc.prompt}</p>
            {picked && (
              <div
                role="status"
                className={`rounded-lg border p-4 ${picked === sc.answer ? 'border-[var(--good-border)] bg-[var(--good-bg)] text-[var(--good-text)]' : 'border-[var(--bad-border)] bg-[var(--bad-bg)] text-[var(--bad-text)]'}`}
              >
                <p className="font-bold">{picked === sc.answer ? l.correct : l.wrong(sc.answer)}</p>
                <p className="mt-1 leading-relaxed">{sc.why}</p>
              </div>
            )}
          </div>
          <div className="grid gap-2">
            {card.services.map((s, i) => {
              const state = !picked ? '' : s.name === sc.answer ? 'is-correct' : s.name === picked ? 'is-wrong' : ''
              return (
                <button
                  key={s.name}
                  type="button"
                  className={`svc-${(i % 7) + 1} pick ${state}`}
                  disabled={!!picked}
                  aria-pressed={picked === s.name}
                  onClick={() => pick(s.name)}
                >
                  <SvcTile i={i} />
                  <span className="min-w-0 flex-1">{s.name}</span>
                </button>
              )
            })}
            {picked && (
              <button type="button" className="btn-primary mt-1 justify-self-start" onClick={next} autoFocus>
                {index + 1 >= total ? l.finish : l.next}
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

function Grid({ card, l }: { card: ComparisonCard; l: Labels }) {
  return (
    <section aria-labelledby="cmp-grid" className="grid gap-4">
      <h2 id="cmp-grid" className="h2">{l.grid}</h2>

      {/* Desktop and tablet: a real grid, aspects as rows, services as colored columns */}
      <div role="region" aria-labelledby="cmp-grid" tabIndex={0} className="card hidden overflow-x-auto !p-0 md:block">
        <table className="w-full border-collapse text-left" style={{ minWidth: `${10 + card.services.length * (card.services.length > 4 ? 8 : 11)}rem` }}>
          <thead>
            <tr>
              <th scope="col" className={`sticky left-0 z-10 bg-[var(--surface-2)] px-4 py-3 text-sm font-semibold text-[var(--muted)] ${card.services.length > 4 ? 'w-32' : 'w-44'}`}>
                {l.aspect}
              </th>
              {card.services.map((s, i) => (
                <th key={s.name} scope="col" className={`svc-${(i % 7) + 1} svc-soft border-l border-[var(--border-subtle)] px-4 py-3 align-bottom`}>
                  <span className="flex items-center gap-2">
                    <SvcTile i={i} />
                    <span className="svc-name text-[15px] font-bold leading-tight">{s.name}</span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {card.dimensions.map((d, r) => (
              <tr key={d.label} className={r % 2 ? 'bg-[var(--surface-2)]/40' : ''}>
                <th scope="row" className="sticky left-0 z-10 border-t border-[var(--border-subtle)] bg-[var(--surface)] px-4 py-3 align-top text-[15px] font-bold text-[var(--color-forest-ink)]">
                  {d.label}
                </th>
                {card.services.map((s) => (
                  <td key={s.name} className="border-l border-t border-[var(--border-subtle)] px-4 py-3 align-top text-[15px] leading-snug">
                    {d.values[s.name]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phone: one block per aspect, so nothing scrolls sideways */}
      <div className="grid gap-3 md:hidden">
        {card.dimensions.map((d) => (
          <article key={d.label} className="card grid gap-2 !p-4">
            <h3 className="font-bold text-[var(--color-forest-ink)]">{d.label}</h3>
            <dl className="m-0 grid gap-2">
              {card.services.map((s, i) => (
                <div key={s.name} className={`svc-${(i % 7) + 1} flex items-start gap-2.5`}>
                  <dt className="shrink-0">
                    <SvcTile i={i} />
                    <span className="sr-only">{s.name}</span>
                  </dt>
                  <dd className="m-0 leading-snug">
                    <span className="svc-name block text-sm font-bold">{s.name}</span>
                    {d.values[s.name]}
                  </dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </div>
    </section>
  )
}

function Myths({ card, l }: { card: ComparisonCard; l: Labels }) {
  return (
    <section aria-labelledby="cmp-myths" className="grid gap-4">
      <h2 id="cmp-myths" className="h2">{l.myths}</h2>
      <ul className="grid list-none gap-3 p-0 lg:grid-cols-2">
        {card.mistakes.map((m) => (
          <li key={m.myth} className="grid overflow-hidden rounded-[var(--radius-cards)] border border-[var(--border)] sm:grid-cols-2">
            <div className="bg-[var(--bad-bg)] p-4 text-[var(--bad-text)]">
              <p className="text-sm font-bold">✗ {l.myth}</p>
              <p className="mt-1 leading-snug line-through decoration-1">{m.myth}</p>
            </div>
            <div className="bg-[var(--good-bg)] p-4 text-[var(--good-text)]">
              <p className="text-sm font-bold">✓ {l.fact}</p>
              <p className="mt-1 leading-snug">{m.fact}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

type RelatedState = { status: 'loading' } | { status: 'error' } | { status: 'ready'; questions: Question[] }

function Related({ ids, l }: { ids: string[]; l: Labels }) {
  const { t } = useT()
  const { setActivePractice } = useApp()
  const navigate = useNavigate()
  const [state, setState] = useState<RelatedState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const key = ids.join(',')

  useEffect(() => {
    let cancelled = false
    loadQuestionsByIds(key.split(',')).then(
      (questions) => !cancelled && setState({ status: 'ready', questions }),
      () => !cancelled && setState({ status: 'error' }),
    )
    return () => {
      cancelled = true
    }
  }, [key, attempt])

  return (
    <section className="card grid content-start gap-3" aria-labelledby="cmp-related">
      <h2 id="cmp-related" className="h2">{l.practice}</h2>
      <p className="text-sm text-[var(--muted)]">{l.practiceIntro}</p>
      {state.status === 'loading' && <p role="status" className="muted text-sm">{t('compare.relatedLoading')}</p>}
      {state.status === 'error' && (
        <div role="alert" className="flex flex-wrap items-center gap-3">
          <p className="text-sm">{t('compare.relatedError')}</p>
          <button type="button" className="btn btn-sm" onClick={() => { setState({ status: 'loading' }); setAttempt((n) => n + 1) }}>
            {t('load.retry')}
          </button>
        </div>
      )}
      {state.status === 'ready' && (
        <ul className="grid list-none gap-1 p-0">
          {state.questions.map((q) => (
            <li key={q.id} className="flex items-center gap-3 border-t border-[var(--border-subtle)] py-2.5 first:border-t-0">
              <p className="line-clamp-2 min-w-0 flex-1 text-[15px] leading-snug" lang="en">{q.question}</p>
              <button
                type="button"
                className="btn btn-sm shrink-0"
                aria-label={t('compare.relatedStartLabel', { id: q.id })}
                onClick={() => startSession([q.id], { setActivePractice, navigate })}
              >
                {l.practiceBtn}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function CardDetail({ card: base }: { card: ComparisonCard }) {
  const { data } = useApp()
  const wantId = data.settings.showIndonesian
  const [text, setText] = useState<{ id: string; value: ComparisonCardText | undefined } | null>(null)

  useEffect(() => {
    if (!wantId) return
    let cancelled = false
    indonesianCard(base.id).then(
      (value) => !cancelled && setText({ id: base.id, value }),
      () => !cancelled && setText({ id: base.id, value: undefined }),
    )
    return () => {
      cancelled = true
    }
  }, [wantId, base.id])

  const overlay = wantId && text?.id === base.id ? text.value : undefined
  const lang = overlay ? 'id' : 'en'
  const card = useMemo(() => localizeCard(base, overlay), [base, overlay])
  const l = L[lang]

  return (
    <div className="grid gap-10" lang={lang}>
      <header className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
        <div className="grid gap-3">
          <div>
            <Link to="/compare" className="btn btn-sm no-underline">{l.back}</Link>
          </div>
          <h1 className="h1">{card.title}</h1>
          <p className="prose-read text-[var(--text-secondary)]">{card.summary}</p>
          {overlay && <p className="text-sm text-[var(--muted)]">{l.langNote}</p>}
        </div>
        <div lang="id">
          <TranslationToggle />
        </div>
      </header>

      <Glance card={card} l={l} />
      <Quiz key={`${card.id}-${lang}`} card={card} l={l} />
      <Grid card={card} l={l} />
      <Myths card={card} l={l} />

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section className="card grid content-start gap-3" aria-labelledby="cmp-tips">
          <h2 id="cmp-tips" className="h2">{l.tips}</h2>
          <ul className="grid list-none gap-3 p-0">
            {card.tips.map((x, i) => (
              <li key={x} className="flex gap-3 leading-relaxed">
                <span className="num grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[var(--surface-2)] text-sm font-bold">{i + 1}</span>
                <span>{x}</span>
              </li>
            ))}
          </ul>
        </section>
        <Related ids={card.relatedQuestionIds} l={l} />
      </div>

      <details className="card !py-4">
        <summary className="font-semibold text-[var(--text-secondary)]">{l.sources} ({card.sources.length})</summary>
        <ul className="mt-3 grid gap-1 pl-5" lang="en">
          {card.sources.map((s) => (
            <li key={s.url}>
              <a href={s.url} target="_blank" rel="noopener noreferrer">
                {s.title}
                <span className="sr-only"> (opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
        <p className="mt-2 text-sm text-[var(--muted)]">{l.checked(card.verifiedAt)}</p>
      </details>
    </div>
  )
}

function NotFoundCard() {
  const { t } = useT()
  return (
    <section className="card grid justify-items-center gap-3 py-10 text-center" aria-labelledby="cmp-nf">
      <h1 id="cmp-nf" className="h1">{t('compare.notFoundTitle')}</h1>
      <p className="muted max-w-prose">{t('compare.notFoundBody')}</p>
      <Link to="/compare" className="btn-primary no-underline">{t('compare.notFoundAction')}</Link>
    </section>
  )
}

type State = { status: 'loading' } | { status: 'error'; error: unknown } | { status: 'ready'; card: ComparisonCard | undefined }

export default function CompareCardPage() {
  const { id = '' } = useParams()
  const [state, setState] = useState<State>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const { t } = useT()

  useEffect(() => {
    let cancelled = false
    cardById(id).then(
      (card) => !cancelled && setState({ status: 'ready', card }),
      (error: unknown) => !cancelled && setState({ status: 'error', error }),
    )
    return () => {
      cancelled = true
    }
  }, [id, attempt])

  if (state.status === 'loading') {
    return <div role="status" aria-live="polite" className="card muted py-10 text-center text-sm">{t('compare.loading')}</div>
  }
  if (state.status === 'error') {
    return <ErrorState error={state.error} onRetry={() => { setState({ status: 'loading' }); setAttempt((n) => n + 1) }} />
  }
  if (!state.card) return <NotFoundCard />
  return <CardDetail key={state.card.id} card={state.card} />
}
