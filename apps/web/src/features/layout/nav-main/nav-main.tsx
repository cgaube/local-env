import { Link, useRouterState } from '@tanstack/react-router'
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
} from '#ui/components/ui/sidebar'
import { useLiveData } from '#ui/features/live-data/live-data-provider'
import { NAV_GROUPS, NAVIGATION } from '#ui/features/layout/navigation.ts'
import { pickedProfiles } from '#ui/features/tools/tools.ts'

// What the Profiles item says of your picks: the first one, and how many more
const profilesNote = (labels: string[]) =>
  labels.length
    ? { first: labels[0]!, more: labels.length > 1 ? labels.length - 1 : 0 }
    : null

// sidebar-07's main groups, without their folding sections: one link a page.
// A section with pages links to its first one. Collapsed, a tooltip names
// each icon.
export function NavMain() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const { tools } = useLiveData()
  const picked = tools ? pickedProfiles(tools).map(({ label }) => label) : []
  const note = profilesNote(picked)

  return (
    <>
      {NAV_GROUPS.map((group) => (
        <SidebarGroup key={group}>
          {/* Collapsed, the label is hidden and pulled up over the link above:
              it must not catch its clicks */}
          <SidebarGroupLabel className="group-data-[collapsible=icon]:pointer-events-none">
            {group}
          </SidebarGroupLabel>
          <SidebarMenu>
            {NAVIGATION.filter(
              (section) =>
                section.group === group && section.inSidebar !== false,
            ).map((section) => (
              <SidebarMenuItem key={section.title}>
                <SidebarMenuButton
                  tooltip={
                    section.to === '/profiles' && note
                      ? `${section.title}: ${picked.join(', ')}`
                      : section.title
                  }
                  isActive={pathname === section.to}
                  className="data-active:text-primary"
                  render={
                    <Link
                      to={section.to ?? section.items[0]?.to ?? '/'}
                      // The pill ignores the mouse (it sits over the link):
                      // the whole row says the full names
                      title={
                        section.to === '/profiles' && note
                          ? `${section.title}: ${picked.join(', ')}`
                          : undefined
                      }
                    />
                  }
                >
                  <section.icon />
                  <span>{section.title}</span>
                </SidebarMenuButton>
                {section.to === '/profiles' && note ? (
                  // A pill: a long name is cut with "…", "+N" stays whole
                  <SidebarMenuBadge className="bg-sidebar-accent text-sidebar-accent-foreground max-w-28 justify-end gap-1 rounded-full px-2">
                    <span className="truncate">{note.first}</span>
                    {note.more ? (
                      <span className="shrink-0">+{note.more}</span>
                    ) : null}
                  </SidebarMenuBadge>
                ) : null}
                {section.items ? (
                  <SidebarMenuSub>
                    {section.items.map((item) => (
                      <SidebarMenuSubItem key={item.to}>
                        <SidebarMenuSubButton
                          isActive={pathname === item.to}
                          className="data-active:text-primary"
                          render={<Link to={item.to} />}
                        >
                          <span>{item.title}</span>
                        </SidebarMenuSubButton>
                      </SidebarMenuSubItem>
                    ))}
                  </SidebarMenuSub>
                ) : null}
              </SidebarMenuItem>
            ))}
          </SidebarMenu>
        </SidebarGroup>
      ))}
    </>
  )
}
