import { useCallback } from 'react'
import {
  Link as RouterLink, type LinkProps, NavLink as RouterNavLink, type NavLinkProps,
  Navigate as Redirect, type NavigateOptions, type NavigateProps, parsePath, useNavigate as useRouterNavigate,
} from 'react-router'
import { usePlatform } from './Platform'

function destination(to:string,platform:string) {
  if (platform === 'google') return to
  const path = parsePath(to)
  const params = new URLSearchParams(path.search)
  if (params.has('platform')) return to
  params.set('platform',platform)
  return {...path,search:`?${params}`}
}

export function Link({to,...props}:LinkProps & {to:string}) {
  return <RouterLink {...props} to={destination(to,usePlatform().platform.id)} />
}

export function NavLink({to,...props}:NavLinkProps & {to:string}) {
  return <RouterNavLink {...props} to={destination(to,usePlatform().platform.id)} />
}

export function Navigate({to,...props}:NavigateProps & {to:string}) {
  return <Redirect {...props} to={destination(to,usePlatform().platform.id)} />
}

export function useNavigate() {
  const navigate = useRouterNavigate()
  const {platform} = usePlatform()
  return useCallback((to:string,options?:NavigateOptions) => navigate(destination(to,platform.id),options),[navigate,platform.id])
}
