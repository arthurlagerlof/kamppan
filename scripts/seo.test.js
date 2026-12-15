import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { site } from '../src/content.js'

test('built page exposes canonical metadata and content without JavaScript', async () => {
  const html = await readFile('dist/index.html', 'utf8')
  assert.ok(html.includes(`<title>${site.title}</title>`))
  assert.ok(html.includes(`<link rel="canonical" href="${site.url}/"`))
  assert.ok(html.includes(`<meta property="og:url" content="${site.url}/"`))
  assert.ok(html.includes(`<meta name="description" content="${site.description}"`))
  assert.ok(html.includes(`<h1>${site.heroTitle}</h1>`))
  assert.ok(html.includes(`<h2>${site.experienceTitle}</h2>`))
  assert.doesNotMatch(html, /__[A-Z_]+__/)
})

test('robots and sitemap use the canonical public URL', async () => {
  const [robots, sitemap] = await Promise.all([
    readFile('dist/robots.txt', 'utf8'),
    readFile('dist/sitemap.xml', 'utf8'),
  ])
  assert.match(robots, /User-Agent: \*\s+Allow: \//)
  assert.ok(robots.includes(`Sitemap: ${site.url}/sitemap.xml`))
  assert.ok(sitemap.includes(`<loc>${site.url}/</loc>`))
})
