import { ExternalLinkIcon } from 'lucide-react'
import { useDomain } from '#ui/features/config/use-domain.ts'
import { ButtonLink } from '#ui/features/links/button-link'
import { OtherApps } from '#ui/features/docker/other-apps'
import { TemplatesPanel } from '#ui/features/docker/templates-panel'
import { PageHeader } from '#ui/features/page-header/page-header'

// The Docker page: the templates of the sources, to deploy, each with whether
// it runs and its address, then the other apps behind the proxy
export function DockerPage() {
  const domain = useDomain()
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Docker"
        description="Deploy the apps of your sources, and reach what runs"
      >
        {domain ? (
          <ButtonLink
            href={`https://docker.${domain}/stacks`}
            variant="outline"
          >
            <ExternalLinkIcon data-icon="inline-start" />
            View in Dockhand
          </ButtonLink>
        ) : null}
      </PageHeader>
      <TemplatesPanel />
      <OtherApps />
    </div>
  )
}
