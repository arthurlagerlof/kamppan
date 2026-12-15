import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import markdown, { prefersMarkdown } from '../netlify/edge-functions/markdown.js'
import markdownNotFound from '../netlify/edge-functions/markdown-not-found.js'

test('negotiates markdown only when preferred over HTML', () => {
  const cases = [
    ['text/markdown', true],
    ['TEXT/MARKDOWN', true],
    ['text/x-markdown', true],
    ['text/markdown, text/html, */*', true],
    ['text/html, text/markdown', false],
    ['text/markdown, */*', true],
    ['text/markdown;q=0.9, text/html;q=0.8', true],
    ['', false],
    ['text/html,application/xhtml+xml,*/*;q=0.8', false],
    ['*/*', false],
    ['text/markdown;q=0', false],
    ['text/markdown;q=0.5, text/*;q=0.8', false],
  ]
  for (const [accept, expected] of cases) assert.equal(prefersMarkdown(accept), expected, accept)
})

test('missing Markdown gets an uncached Markdown 404', async () => {
  const request = new Request('https://example.test/missing.md')
  const response = await markdownNotFound(request, { next: async () => new Response('Not found', { status: 404 }) })
  assert.equal(response.status, 404)
  assert.match(response.headers.get('content-type'), /text\/markdown/)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.match(await response.text(), /\/llms\.txt/)

  const existing = new Response('# Home', { status: 200 })
  assert.equal(await markdownNotFound(request, { next: async () => existing }), existing)
})

test('serves the mirror for agents and preserves HTML for browsers', async () => {
  const originalFetch = globalThis.fetch
  const requests = []
  globalThis.fetch = async (url, options) => {
    requests.push([url.pathname, options.method])
    if (options.method === 'HEAD') return new Response(null, { status: 404 })
    return new Response('# Home', { headers: { 'content-type': 'text/markdown' } })
  }
  try {
    const context = { next: async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }) }
    const agent = await markdown(new Request('https://example.test/', {
      headers: { accept: 'text/markdown, text/html, */*' },
    }), context)
    assert.equal(await agent.text(), '# Home')
    assert.match(agent.headers.get('content-type'), /text\/markdown/)
    assert.match(agent.headers.get('vary'), /Accept/i)
    assert.deepEqual(requests, [['/index.md', 'GET']])

    const browser = await markdown(new Request('https://example.test/', {
      headers: { accept: 'text/html' },
    }), context)
    assert.equal(await browser.text(), '<html></html>')
    assert.match(browser.headers.get('vary'), /Accept/i)
    assert.equal(requests.length, 1)

    const missing = await markdown(new Request('https://example.test/', {
      method: 'HEAD',
      headers: { accept: 'text/markdown' },
    }), context)
    assert.equal(missing.status, 404)
    assert.deepEqual(requests[1], ['/index.md', 'HEAD'])
  } finally {
    globalThis.fetch = originalFetch
  }
})
