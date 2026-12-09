import { useContext } from 'react'
import { AuthCtx, type AuthContextValue } from './authCtx'

export function useAuth(): AuthContextValue {
  const v = useContext(AuthCtx)
  if (!v) throw new Error('useAuth must be used inside AuthProvider')
  return v
}
