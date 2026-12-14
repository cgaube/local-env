import { createContext, use } from 'react'
import { DetailsButton, NameCell, NoteLine } from '#ui/features/table-cells'

// Opens the details sheet of the server with this id. The columns are built
// once, outside the table's component: they get it from here.
export const OpenServerContext = createContext<(id: string) => void>(() => {})

// A server's name, which opens its details, over the first two lines of its
// description, and the profiles that install it
export function ServerCell({
  id,
  name,
  description,
  profile = null,
}: {
  id: string
  name: string
  description: string
  profile?: string | null
}) {
  const open = use(OpenServerContext)
  return (
    <NameCell
      name={name}
      onOpen={() => open(id)}
      description={description}
      notes={profile ? <NoteLine>{profile}</NoteLine> : null}
    />
  )
}

// The row's way to its details, as on the Profiles page
export function ServerDetailsButton({
  id,
  name,
}: {
  id: string
  name: string
}) {
  const open = use(OpenServerContext)
  return <DetailsButton name={name} onOpen={() => open(id)} />
}
