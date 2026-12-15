export default async function markdownNotFound(request, context) {
  const response = await context.next()
  if (response.status !== 404) return response
  const body = 'This page does not exist.\n\nStart from the index at /llms.txt.\n'
  return new Response(request.method === 'HEAD' ? null : body, {
    status: 404,
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}
