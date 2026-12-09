import { useT } from '../i18n'
import type { DictKey } from '../i18n/en'

export interface BarDatum {
  domain: number
  pct: number | null
  detail?: string
}

export function DomainChart({ data }: { data: BarDatum[] }) {
  const { t } = useT()
  return (
    <ul className="grid gap-4 list-none p-0">
      {data.map((d) => {
        const label = t(`domain.${d.domain}` as DictKey)
        const pct = d.pct ?? 0
        return (
          <li key={d.domain} className={`dom-${d.domain}`}>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
              <span className="flex min-w-0 items-center gap-2 font-semibold text-[var(--color-forest-ink)]"><span className="dom-tile dom-tile-sm" aria-hidden="true">D{d.domain}</span>{label}</span>
              <span className="text-[var(--muted)] text-sm font-mono font-semibold tabular-nums">
                {d.pct === null ? 'N/A' : `${d.pct}%`}
                {d.detail ? ` · ${d.detail}` : ''}
              </span>
            </div>
            <div
              role="meter"
              aria-label={label}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              className="dom-bar"
            >
              <span style={{ width: `${pct}%` }} />
            </div>
          </li>
        )
      })}
    </ul>
  )
}
