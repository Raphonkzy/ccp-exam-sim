import { formatDuration } from '../lib/stats'

export function Timer({ seconds, label }: { seconds: number; label: string }) {
  const low = seconds <= 300
  return (
    <div
      className={`chip ${low ? 'chip-bad' : ''} !px-3 !py-1.5 !text-base font-mono font-bold tabular-nums`}
      role="timer"
      aria-label={`${label}: ${formatDuration(seconds)}`}
    >
      <svg className="h-4 w-4 inline-block -mt-0.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2} aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
      </svg>{' '}
      {formatDuration(seconds)}
    </div>
  )
}
