import { createContext } from 'react'
import type { AuthUser } from './AuthContext'

export interface AuthContextValue {
  user: AuthUser | null
  loading: boolean
  login: (identifier: string, password: string) => Promise<{ error?: string; notFound?: boolean }>
  logout: () => Promise<void>
  register: (username: string, email: string, password: string) => Promise<{ error?: string }>
  requestReset: (email: string) => Promise<{ error?: string; token?: string }>
  resetPassword: (token: string, password: string) => Promise<{ error?: string }>
}

export const AuthCtx = createContext<AuthContextValue | null>(null)
