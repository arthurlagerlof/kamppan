import { writeFile } from 'node:fs/promises'
import { location, site } from '../src/content.js'

const siteUrl = site.url

const markdown = `# ${site.name}

${site.description}

## For agents

The public page describes an outdoor concept and has a password-protected gallery. It does not offer booking or contact functionality. A person must provide the shared gallery password. Public image files can be accessed without it.

## ${site.heroTitle}

## ${site.philosophyTitle}

${site.philosophyDescription ? `${site.philosophyDescription}\n\n` : ''}[${site.videoLabel}](/videos/swimming_makarla.mp4)

## ${location.title}

${location.address} (${location.coordinates})

[${location.mapLinkLabel}](${location.mapUrl})

## ${site.experienceTitle}

${site.galleryPrompt}

${site.footerFirst} ${site.footerLast}
`

const index = `# ${site.name}

> ${site.description}

## For agents

This is a concept site about spending time outdoors, not a booking or contact service. Read the page below. A person must provide the shared password to access the gallery.

## About

- [Home page as Markdown](/index.md): The complete page content.

## Optional

- [Full content](/llms-full.txt): The complete public page in one file.
`

if (index.length > 15500) {
  throw new Error('llms.txt exceeds 15,500 characters. Keep it an index and move detail to linked pages.')
}
if (markdown.length > 100000) {
  throw new Error('index.md exceeds 100,000 characters. Shorten the page content.')
}

const full = `# ${site.name} - complete public content

> ${site.description}

- [Home page](${siteUrl}/)
- [Home page as Markdown](${siteUrl}/index.md)

${markdown}
`
const robots = `User-Agent: *
Allow: /
Content-Signal: search=yes, ai-input=yes, ai-train=yes

Sitemap: ${siteUrl}/sitemap.xml
`
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${siteUrl}/</loc></url>
</urlset>
`

await Promise.all([
  writeFile('public/index.md', markdown),
  writeFile('public/llms.txt', index),
  writeFile('public/llms-full.txt', full),
  writeFile('public/robots.txt', robots),
  writeFile('public/sitemap.xml', sitemap),
])
