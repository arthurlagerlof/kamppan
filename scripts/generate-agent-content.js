import { writeFile } from 'node:fs/promises'
import { site } from '../src/content.js'

const markdown = `# ${site.name}

${site.description}

## ${site.heroTitle}

## ${site.philosophyTitle}

${site.philosophyDescription}

## The experience

The gallery is password-protected and available in the experience section.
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
