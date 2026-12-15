import { writeFile } from 'node:fs/promises'
import { site } from '../src/content.js'

const sections = site.experiences
  .map(({ title, description }) => `### ${title}\n\n${description}`)
  .join('\n\n')

const markdown = `# ${site.name}

${site.description}

## ${site.heroTitle}

${site.heroDescription}

## ${site.philosophyTitle}

${site.philosophyDescription}

## The simple things

${sections}

## ${site.closingTitle}

${site.closingDescription}
`

const index = `# ${site.name}

> ${site.description}

## For agents

This is a concept site about spending time outdoors. Read the page below for its content. It does not provide booking or contact functionality.

## About

- [Home page as Markdown](/index.md): The complete page content.
`

if (index.length > 15500) {
  throw new Error('llms.txt exceeds 15,500 characters. Keep it an index and move detail to linked pages.')
}

await Promise.all([
  writeFile('public/index.md', markdown),
  writeFile('public/llms.txt', index),
])
