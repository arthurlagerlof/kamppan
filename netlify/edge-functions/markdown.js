export function prefersMarkdown(accept = '') {
  const entries = accept.split(',').map((part, index) => {
    const [type, ...parameters] = part.trim().toLowerCase().split(';')
    const quality = parameters.find((parameter) => parameter.trim().startsWith('q='))
    const value = quality ? quality.trim().slice(2) : '1'
    const q = /^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(value) ? Number(value) : 0
    return { type: type.trim(), q, index }
  })
  const best = (types) => entries
    .filter((entry) => types.includes(entry.type))
    .sort((a, b) => b.q - a.q || a.index - b.index)[0]

  const markdown = best(['text/markdown', 'text/x-markdown'])
  if (!markdown || markdown.q === 0) return false
  const html = best(['text/html'])
  const other = html || best(['text/*']) || best(['*/*'])
  if (!other) return true
  if (markdown.q !== other.q) return markdown.q > other.q
  return !html || markdown.index < html.index
}

export default async function markdown(request, context) {
  const useMarkdown = ['GET', 'HEAD'].includes(request.method) &&
    prefersMarkdown(request.headers.get('accept') || '')
  const response = useMarkdown
    ? await fetch(new URL('/index.md', request.url), { method: request.method })
    : await context.next()
  const headers = new Headers(response.headers)
  headers.append('Vary', 'Accept')
  headers.append('Link', '</index.md>; rel="alternate"; type="text/markdown", </llms.txt>; rel="describedby"')
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}
