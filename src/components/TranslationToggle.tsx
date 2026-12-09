import { useApp } from '../context/useApp'
import { useT } from '../i18n'

/** Toggle button that stores `settings.showIndonesian` (localStorage for guests, Outbox for signed-in users). */
export function TranslationToggle() {
  const { t } = useT()
  const { data, setSettings } = useApp()
  const on = data.settings.showIndonesian
  return (
    <button
      type="button"
      aria-pressed={on}
      className={`btn btn-sm ${on ? 'btn-primary' : ''}`}
      onClick={() => setSettings({ showIndonesian: !on })}
    >
      {t('review.translateToggle')}
    </button>
  )
}
