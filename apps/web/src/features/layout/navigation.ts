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

// The sidebar's groups: your setup and what runs, then the catalog of what
// your sources offer
export type NavGroup = 'Your setup' | 'Catalog'
export const NAV_GROUPS: NavGroup[] = ['Your setup', 'Catalog']

export type NavSection = {
  title: string
  icon: LucideIcon
  group: NavGroup
  // Not in the sidebar's list of pages: another item of the sidebar opens it
  inSidebar?: false
} & ({ to: string; items?: never } | { to?: never; items: NavLink[] })

// The sidebar. Each path is a file of routes/. One word for each kind of
// content, here, in the CLI and in the docs: apps (Docker), tools (Ansible
// roles), skills, MCP servers.
export const NAVIGATION: NavSection[] = [
  {
    title: 'Overview',
    icon: LayoutDashboardIcon,
    group: 'Your setup',
    to: '/',
  },
  // A set of apps, tools, skills and MCP servers: first-class, not a kind of
  // tool. The sidebar shows the profile you picked beside it (nav-main).
  {
    title: 'Profiles',
    icon: LayersIcon,
    group: 'Your setup',
    to: '/profiles',
  },
  { title: 'Routes', icon: RouteIcon, group: 'Your setup', to: '/routes' },
  { title: 'Apps', icon: ContainerIcon, group: 'Catalog', to: '/apps' },
  { title: 'Tools', icon: WrenchIcon, group: 'Catalog', to: '/tools' },
  { title: 'Skills', icon: SparklesIcon, group: 'Catalog', to: '/skills' },
  { title: 'MCP servers', icon: PlugIcon, group: 'Catalog', to: '/mcp' },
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
