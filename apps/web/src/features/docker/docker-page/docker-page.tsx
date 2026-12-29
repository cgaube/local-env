import { ExternalLinkIcon } from 'lucide-react'
import { useDomain } from '#ui/features/config/use-domain.ts'
import { ButtonLink } from '#ui/features/links/button-link'
import { TemplatesPanel } from '#ui/features/docker/templates-panel'
import { PageHeader } from '#ui/features/page-header/page-header'
import { RunButton } from '#ui/features/terminal/run-button'

// The Docker page: the templates of the sources, to deploy, each with whether
// it runs and its address. The other apps behind the proxy are on Routes.
export function DockerPage() {
  const domain = useDomain()
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Apps"
        description="Docker apps from your sources. Deploy one, then open it."
      >
        <div className="flex items-center gap-2">
          <RunButton command="apps" />
          {domain ? (
            <ButtonLink
              href={`https://docker.${domain}/stacks`}
              variant="outline"
            >
              <ExternalLinkIcon data-icon="inline-start" />
              View in Dockhand
            </ButtonLink>
          ) : null}
        </div>
      </PageHeader>
      <TemplatesPanel />
    </div>
  )
}
