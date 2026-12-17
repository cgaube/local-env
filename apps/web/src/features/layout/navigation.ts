import {
  ContainerIcon,
  LayersIcon,
  LayoutDashboardIcon,
  PlugIcon,
  RouteIcon,
  SparklesIcon,
  WrenchIcon,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export type NavLink = { title: string; to: string }

export type NavSection = {
  title: string
  icon: LucideIcon
  // Not in the sidebar's list of pages: another item of the sidebar opens it
  inSidebar?: false
} & ({ to: string; items?: never } | { to?: never; items: NavLink[] })

// The sidebar. Each path is a file of routes/.
export const NAVIGATION: NavSection[] = [
  { title: 'Overview', icon: LayoutDashboardIcon, to: '/' },
  // A set of tools and the stacks they need: first-class, not a kind of tool.
  // Your profile, at the top of the sidebar, opens it (nav-profile).
  { title: 'Profiles', icon: LayersIcon, to: '/profiles', inSidebar: false },
  { title: 'Tools', icon: WrenchIcon, to: '/tools' },
  { title: 'Docker', icon: ContainerIcon, to: '/docker' },
  { title: 'Routes', icon: RouteIcon, to: '/routes' },
  { title: 'Skills', icon: SparklesIcon, to: '/skills' },
  { title: 'MCP', icon: PlugIcon, to: '/mcp' },
]

// The section and page of a path, for the breadcrumb
export const findPage = (pathname: string) => {
  for (const section of NAVIGATION) {
    if (section.to === pathname) return { section: null, page: section.title }
    const item = section.items?.find((link) => link.to === pathname)
    if (item) return { section: section.title, page: item.title }
  }
  return null
}
