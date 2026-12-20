import type { ComponentProps } from 'react'
import Markdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { cn } from '#ui/lib/utils.ts'

// The front matter of a SKILL.md (name, description…), apart from the text
const FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/

export const splitSkill = (source: string) => {
  const match = FRONT_MATTER.exec(source)
  return match
    ? { front: match[1]!, body: source.slice(match[0].length) }
    : { front: null, body: source }
}

// Each element styled with the theme's semantic colors: the page has no
// typography plugin
const components: Components = {
  h1: (props) => (
    <h1 className="mt-6 mb-3 text-xl font-semibold first:mt-0" {...props} />
  ),
  h2: (props) => (
    <h2
      className="mt-6 mb-2 border-b pb-1 text-lg font-semibold first:mt-0"
      {...props}
    />
  ),
  h3: (props) => (
    <h3 className="mt-5 mb-2 text-base font-semibold first:mt-0" {...props} />
  ),
  h4: (props) => (
    <h4 className="mt-4 mb-1 text-sm font-semibold first:mt-0" {...props} />
  ),
  p: (props) => <p className="my-3 leading-relaxed first:mt-0" {...props} />,
  ul: (props) => <ul className="my-3 list-disc pl-6" {...props} />,
  ol: (props) => <ol className="my-3 list-decimal pl-6" {...props} />,
  li: (props) => <li className="my-1 leading-relaxed" {...props} />,
  a: (props) => (
    <a
      className="underline underline-offset-4"
      target="_blank"
      rel="noreferrer"
      {...props}
    />
  ),
  blockquote: (props) => (
    <blockquote
      className="text-muted-foreground my-3 border-l-2 pl-4"
      {...props}
    />
  ),
  hr: () => <hr className="my-4" />,
  // A block of code is a `pre` holding a `code`; inline code has no `pre`
  pre: (props) => (
    <pre
      className="bg-muted my-3 overflow-x-auto rounded-md p-3 font-mono text-xs [&_code]:bg-transparent [&_code]:p-0"
      {...props}
    />
  ),
  code: (props: ComponentProps<'code'>) => (
    <code
      {...props}
      className={cn(
        'bg-muted rounded px-1 py-0.5 font-mono text-[0.85em]',
        props.className,
      )}
    />
  ),
  table: (props) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full border-collapse text-left" {...props} />
    </div>
  ),
  th: (props) => <th className="border-b px-2 py-1.5 font-medium" {...props} />,
  td: (props) => <td className="border-b px-2 py-1.5 align-top" {...props} />,
}

// The text of a SKILL.md as formatted Markdown, with its front matter
// above, as it is written
export function SkillMarkdown({ source }: { source: string }) {
  const { front, body } = splitSkill(source)
  return (
    <div className="text-sm">
      {front ? (
        <pre className="bg-muted text-muted-foreground mb-4 overflow-x-auto rounded-md p-3 font-mono text-xs whitespace-pre-wrap">
          {front}
        </pre>
      ) : null}
      <Markdown remarkPlugins={[remarkGfm]} components={components}>
        {body}
      </Markdown>
    </div>
  )
}
