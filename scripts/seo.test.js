import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { location, site } from '../src/content.js'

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

test('location is available without JavaScript and in the Markdown mirror', async () => {
  const [html, markdown] = await Promise.all([
    readFile('dist/index.html', 'utf8'),
    readFile('dist/index.md', 'utf8'),
  ])
  for (const content of [html, markdown]) {
    assert.ok(content.includes(location.address))
    assert.ok(content.includes(location.coordinates))
  }
  assert.ok(markdown.includes(location.mapUrl))
  assert.ok(html.includes(`<a href="${location.mapUrl}">${location.mapLinkLabel}</a>`))
  assert.ok(markdown.includes(`[${location.mapLinkLabel}](${location.mapUrl})`))
  const embed = new URL(location.embedUrl)
  const [markerLat, markerLon] = embed.searchParams.get('marker').split(',').map(Number)
  const [left, bottom, right, top] = embed.searchParams.get('bbox').split(',').map(Number)
  assert.ok(left < markerLon && markerLon < right && bottom < markerLat && markerLat < top)
  assert.ok(Math.abs(markerLat - (60 + 25 / 60 + 50.5 / 3600)) < 0.000001)
  assert.ok(Math.abs(markerLon - (22 + 32 / 60 + 58.2 / 3600)) < 0.000001)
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
