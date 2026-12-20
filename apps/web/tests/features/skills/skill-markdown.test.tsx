import { render, screen } from '@testing-library/react'
import { SkillMarkdown } from '#ui/features/skills/skill-markdown'

const SOURCE = `---
name: pdf
description: Reads PDFs
---
# Reading PDFs

Use **pdftotext**:

\`\`\`sh
pdftotext in.pdf
\`\`\`

- first
- second
`

describe('SkillMarkdown', () => {
  test('formats the text and keeps the front matter apart', () => {
    render(<SkillMarkdown source={SOURCE} />)
    expect(
      screen.getByRole('heading', { name: 'Reading PDFs' }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByText('pdftotext in.pdf')).toBeInTheDocument()
    expect(screen.getByText(/description: Reads PDFs/)).toBeInTheDocument()
  })
})
