import { createContext, useContext, useEffect, useState, type Dispatch } from 'react'
import type { Issue, Workpaper } from './engine.ts'
import type { Action, State } from './state.ts'

export interface Ctx { s: State; dispatch: Dispatch<Action>; wp: Workpaper; issues: Issue[]; open: Issue[]; ready: boolean }
export const AppCtx = createContext<Ctx>(null!)
export const useApp = () => useContext(AppCtx)

export const go = (page: string, arg?: string) => { location.hash = `#/${page}${arg ? `/${encodeURIComponent(arg)}` : ''}` }

export function useRoute(): [string, string | undefined] {
  const read = (): [string, string | undefined] => {
    const [page = '', arg] = location.hash.replace(/^#\/?/, '').split('/')
    return [page || 'cases', arg ? decodeURIComponent(arg) : undefined]
  }
  const [route, set] = useState(read)
  useEffect(() => {
    const on = () => set(read())
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return route
}
