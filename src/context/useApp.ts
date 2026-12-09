import { useContext } from 'react'
import { Ctx, type AppContextValue } from './appCtx'

export function useApp(): AppContextValue {
  const v = useContext(Ctx)
  if (!v) throw new Error('useApp must be used inside AppProvider')
  return v
}
