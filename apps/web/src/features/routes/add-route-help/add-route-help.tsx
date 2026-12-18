import { CircleHelpIcon } from 'lucide-react'
import { Button } from '#ui/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#ui/components/ui/dialog'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '#ui/components/ui/tabs'
import { CodeSnippet } from '#ui/features/copy/code-snippet'
import { ExternalLink } from '#ui/features/links/external-link'

// The guide for the Mac, on the docs site
const MAC_GUIDE =
  'https://cgaube.github.io/local-env/user-guide/servers-on-your-computer'

const Code = ({ children }: { children: string }) => (
  <code className="bg-muted rounded px-1 py-0.5 font-mono text-xs">
    {children}
  </code>
)

// A button that opens how to serve something at https://<name>.<domain>: a
// container, or a server running on the Mac
export function AddRouteHelp({ domain = '<domain>' }: { domain?: string }) {
  return (
    <Dialog>
      <DialogTrigger
        render={<Button variant="outline" />}
        aria-label="How to add a route"
      >
        <CircleHelpIcon data-icon="inline-start" />
        Add a route
      </DialogTrigger>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle>Add a route</DialogTitle>
          <DialogDescription>
            Serve a container, or a server on your Mac, at https://&lt;name&gt;.
            {domain}
          </DialogDescription>
        </DialogHeader>
        <Tabs defaultValue="container">
          <TabsList>
            <TabsTrigger value="container">Container</TabsTrigger>
            <TabsTrigger value="mac">Your Mac</TabsTrigger>
          </TabsList>

          <TabsContent
            value="container"
            className="flex flex-col gap-4 text-sm"
          >
            <p>
              Set <Code>VIRTUAL_HOST</Code> on the container, and{' '}
              <Code>VIRTUAL_PORT</Code> if the app doesn't listen on port 80 and
              its image exposes more than one port. The route shows up here a
              second after the container starts.
            </p>
            <h3 className="font-medium">Docker Compose</h3>
            <CodeSnippet
              code={`services:
  app:
    image: my-app
    environment:
      VIRTUAL_HOST: myapp   # https://myapp.${domain}
      VIRTUAL_PORT: 3000    # the port the app listens on`}
            />
            <h3 className="font-medium">docker run</h3>
            <CodeSnippet code="docker run -d --name myapp -e VIRTUAL_HOST=myapp -e VIRTUAL_PORT=3000 my-app" />
            <ul className="text-muted-foreground flex list-disc flex-col gap-2 pl-5">
              <li>
                No <Code>ports</Code> or <Code>networks</Code> needed: local-env
                connects the container to the proxy for you.
              </li>
              <li>
                A short name gets the domain: <Code>myapp</Code> becomes{' '}
                <Code>{`myapp.${domain}`}</Code>. Several hosts: separate them
                with commas.
              </li>
              <li>
                The app must listen on <Code>0.0.0.0</Code>, not{' '}
                <Code>localhost</Code>, so the proxy can reach it.
              </li>
              <li>
                Containers with a route can call each other by container name,
                on the app's own port.
              </li>
            </ul>
          </TabsContent>

          <TabsContent value="mac" className="flex flex-col gap-4 text-sm">
            <p>
              For <Code>rails s</Code>, <Code>npm run dev</Code> and the like.
              Your start script gives local-env the port; the route ends when
              the server does.
            </p>
            <h3 className="font-medium">From a terminal</h3>
            <CodeSnippet
              code={`(local-env proxy add myapp 3000 &)   # https://myapp.${domain}
npm run dev`}
            />
            <ul className="text-muted-foreground flex list-disc flex-col gap-2 pl-5">
              <li>
                <Code>proxy add</Code> waits for the server to listen, so run it
                in the background, in parentheses so your shell prints no job
                lines, and keep the server in the foreground.
              </li>
              <li>
                The server must listen on <Code>127.0.0.1</Code> (or every
                address), not only on <Code>::1</Code>.
              </li>
              <li>
                A container can't use the <Code>{`.${domain}`}</Code> name of a
                server on your Mac: it calls{' '}
                <Code>http://host.docker.internal:3000</Code>.
              </li>
              <li>
                <Code>local-env proxy remove myapp</Code> ends a route early.
              </li>
            </ul>
            <p>
              Vite, Rails and shell examples:{' '}
              <ExternalLink href={MAC_GUIDE}>Servers on your Mac</ExternalLink>
            </p>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  )
}
