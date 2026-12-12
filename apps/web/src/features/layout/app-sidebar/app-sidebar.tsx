import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarRail,
} from '#ui/components/ui/sidebar'
import { NavApps } from '#ui/features/layout/nav-apps'
import { NavInstall } from '#ui/features/layout/nav-install'
import { NavMain } from '#ui/features/layout/nav-main'
import { NavProfile } from '#ui/features/layout/nav-profile'
import { NavUpdate } from '#ui/features/layout/nav-update'
import { NavVersion } from '#ui/features/layout/nav-version'
import { SidebarBrand } from '#ui/features/layout/sidebar-brand'

// sidebar-07: the logo on top, then your profile, which decides what the
// pages show, then the pages and the apps. At the bottom, the actions:
// Install, Update, then the version, at the very bottom. Collapses to its icons (the
// rail or the trigger).
export function AppSidebar() {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarBrand />
      </SidebarHeader>
      <SidebarContent>
        <NavProfile />
        <NavMain />
        <NavApps />
      </SidebarContent>
      <SidebarFooter>
        <NavInstall />
        <NavUpdate />
        <NavVersion />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
