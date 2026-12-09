import { useT } from '../i18n'
import type { DictKey } from '../i18n/en'

/** Domain marker: colored D-number tile plus the domain name, so color is never the only cue. */
export function DomainTag({ domain, full = false, className = '' }: { domain: number; full?: boolean; className?: string }) {
  const { t } = useT()
  const name = t((full ? `domain.${domain}` : `domain.short.${domain}`) as DictKey)
  return (
    <span className={`dom-${domain} inline-flex min-w-0 items-center gap-2 ${className}`}>
      <span className="dom-tile dom-tile-sm" aria-hidden="true">D{domain}</span>
      <span className="truncate font-semibold">
        <span className="sr-only">Domain {domain}: </span>
        {name}
      </span>
    </span>
  )
}
