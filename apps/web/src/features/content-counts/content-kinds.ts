import {
  ContainerIcon,
  type LucideIcon,
  PlugIcon,
  SparklesIcon,
  WrenchIcon,
} from 'lucide-react'

// What a source offers and a profile installs: one icon, one word and one
// page of the sidebar for each kind, wherever it is counted (the sources of
// the Overview, the profiles table, the card of your profile)
export const CONTENT_KINDS = {
  template: { icon: ContainerIcon, word: 'template', to: '/docker' },
  stack: { icon: ContainerIcon, word: 'stack', to: '/docker' },
  role: { icon: WrenchIcon, word: 'role', to: '/tools' },
  tool: { icon: WrenchIcon, word: 'tool', to: '/tools' },
  skill: { icon: SparklesIcon, word: 'skill', to: '/skills' },
  mcp: { icon: PlugIcon, word: 'MCP server', to: '/mcp' },
} as const satisfies Record<
  string,
  { icon: LucideIcon; word: string; to: string }
>

export type ContentKind = keyof typeof CONTENT_KINDS
