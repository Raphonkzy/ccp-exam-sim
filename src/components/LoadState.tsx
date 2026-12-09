import { useT } from '../i18n'
import { isStaleChunkError } from '../lib/chunkError'

export function LoadingState() {
  const { t } = useT()
  return (
    <div role="status" aria-live="polite" className="card muted py-10 text-center text-sm">
      {t('load.loading')}
    </div>
  )
}

interface ErrorStateProps {
  onRetry: () => void
  error?: unknown
}

export function ErrorState({ onRetry, error }: ErrorStateProps) {
  const { t } = useT()
  const stale = isStaleChunkError(error)
  return (
    <div role="alert" className="card py-8 text-center">
      <h2 className="h2 mb-1 text-[var(--color-forest-ink)]">{t('load.error')}</h2>
      <p className="muted mb-4 text-sm">{t(stale ? 'load.staleBody' : 'load.errorBody')}</p>
      <div className="flex flex-wrap justify-center gap-2.5">
        <button type="button" className="btn btn-primary font-semibold" onClick={onRetry}>
          {t('load.retry')}
        </button>
        {stale && (
          <button type="button" className="btn font-semibold" onClick={() => window.location.reload()}>
            {t('load.reload')}
          </button>
        )}
      </div>
    </div>
  )
}
