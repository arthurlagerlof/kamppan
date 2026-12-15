# Discovery files agents look for

Agents, their tools, registries and scanners check a few known paths: robots signals, skill indexes, MCP server cards, API catalogs, sitemaps and auth docs. Ship the ones a published spec or a real client reads and generate every file from the same constants as the rest of the site.

## Contents

- [Rules](#rules)
- [Build it](#build-it)
- [Formats](#formats)
  - [robots.txt](#robotstxt)
  - [Skills index and SKILL.md](#skills-index-and-skillmd)
  - [MCP server card](#mcp-server-card)
  - [API catalog (RFC 9727)](#api-catalog-rfc-9727)
  - [Sitemap](#sitemap)
  - [Docs MCP server](#docs-mcp-server)
  - [auth.md](#authmd)
  - [A2A agent card and agent](#a2a-agent-card-and-agent)
- [Tests that fail the build](#tests-that-fail-the-build)
- [Gotchas](#gotchas)

## Rules

1. Ship a discovery file only when a published spec or a real client reads it. Draft proposals wait. A draft AI-catalog file was dropped once because nothing stable read it, while the skills index survived because the skills CLI reads it and the API catalog because RFC 9727 names it.
2. Generate every file from the same constants as the rest of the site: URLs, names and versions in one module every generator imports, so a domain move follows without an edit in each file.
3. Write dot-folder files with a post-build step when the framework can't route them. Many routers reject a leading-period segment, so build to a normal path and copy into `/.well-known/` after the build.
4. robots.txt allows everything, states the site's AI preferences as a Content-Signal line inside the `User-Agent: *` group and points at the sitemap.
5. Publish an installable SKILL.md for the product plus a discovery index at `/.well-known/agent-skills/index.json` whose sha256 digest is computed from the exact served bytes.
6. Publish an MCP server card at `/.well-known/mcp/server-card.json` in the SEP-2127 shape. List no tools; the schema leaves them to runtime listing and a hand-copied list drifts.
7. Publish an RFC 9727 API catalog at `/.well-known/api-catalog` as a linkset, one entry per API.
8. Serve openapi.yaml at the site root.
9. The sitemap lists every page the site means to be found with absolute canonical URLs and gives `lastModified` only where a real date exists. Omit it rather than fake it.
10. Serve an open, read-only docs MCP server at `/mcp` and `/docs/mcp`. Scanners POST an initialize and a tools/list there unauthenticated and count only a 200 MCP answer, so an auth-walled product server scores 0.
11. The docs MCP server reads only what the build already publishes: llms.txt and the `.md` mirrors. No second copy of the docs and no search backend. Its instructions point agents at the authenticated product server for anything that acts on an account.
12. Publish auth.md: how a person signs in, how a script or CI gets a credential and how to request access. Reuse the skill's words so the files never disagree.
13. Publish an A2A agent card at `/.well-known/agent-card.json` only when a real read-only agent answers at the advertised URL.

## Build it

1. Put URLs, names and versions in one constants module and import it everywhere.
2. Generate the well-known JSON files in a post-build script that fails when openapi.yaml or the SKILL.md output is missing. The skills step copies SKILL.md into the dot-folder and writes the index with a digest from the copied bytes.
3. Add route shims for `/mcp`, `/docs/mcp` and `/a2a` in the production host's request code (for example `functions/mcp.ts` on Cloudflare Pages): two lines each pointing at one shared handler, so the framework makes no route of the handler module itself. A handler that only runs in a local server doesn't exist for scanners.
4. Add the middleware that sets the api-catalog media type and Link header and the CORS headers on both cards.
5. Generate robots.txt and sitemap.xml from the site's route list. Use the content signal values the user chose in the question round.
6. Run the checker against the build and against production.

## Formats

### robots.txt

```text
User-Agent: *
Allow: /
Content-Signal: search=yes, ai-input=yes, ai-train=yes

Sitemap: https://example.com/sitemap.xml
```

The Content-Signal line goes inside the `User-Agent: *` group, which the Content Signals spec requires and the checker checks. The regex:

```ts
/User-Agent: \*\n(?:[^\n]+\n)*Content-Signal: [^\n]+/i
```

A noindex'd page stays crawlable on purpose, because its `X-Robots-Tag` only works if a crawler may fetch it.

### Skills index and SKILL.md

The index at `/.well-known/agent-skills/index.json` follows the agentskills.io discovery schema 0.2.0:

```json
{
  "$schema": "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
  "skills": [{
    "name": "acme",
    "type": "skill-md",
    "description": "<1 to 1024 chars, from the file's YAML frontmatter>",
    "url": "/.well-known/agent-skills/acme/SKILL.md",
    "digest": "sha256:<hex of the copied file's bytes>"
  }]
}
```

The name matches `/^[a-z0-9]+(-[a-z0-9]+)*$/` and is at most 64 chars. Name and description parse from SKILL.md's own frontmatter and the build fails if either is invalid. The digest comes from the copied file's bytes and the checker re-hashes the served bytes and compares. The install line agents read is `npx skills add https://<site>`.

The SKILL.md itself carries frontmatter with a name and a description of trigger words, then a short procedural runbook: check what's there read-only, connect, the human signs in, check or request access, then the first workload. All words come from the shared briefing modules, never retyped.

### MCP server card

At `/.well-known/mcp/server-card.json`, SEP-2127 shape:

```json
{
  "$schema": "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json",
  "name": "com.example/acme",
  "version": "<openapi info.version>",
  "description": "<at most 100 chars>",
  "remotes": [{ "type": "streamable-http", "url": "https://api.example.com/mcp" }],
  "_meta": {
    "com.example/authorization": {
      "type": "oauth2",
      "protectedResourceMetadata": "https://api.example.com/.well-known/oauth-protected-resource/mcp",
      "authorizationServer": "https://api.example.com"
    }
  }
}
```

The `$schema` URL is the form SEP-2127 mandates. The server card extension is still experimental and the hosted schema may not answer yet, so validate against the extension repository's schema until it does. The name is the reversed hostname plus the product. The version comes from the synced OpenAPI spec's `info.version` and the build fails without it. The schema has no auth field, so the OAuth facts go under a namespaced `_meta` key. The metadata URL is the one the server names in its 401 `WWW-Authenticate`, checked by hand against the live server. The card's discovery doc requires CORS, so both cards answer with `access-control-allow-origin: *`, allow-methods GET, allow-headers `Content-Type, If-None-Match` and expose-headers ETag.

### API catalog (RFC 9727)

```json
{
  "linkset": [{
    "anchor": "https://api.example.com",
    "service-desc": [{ "href": "https://example.com/openapi.yaml", "type": "application/yaml" }],
    "service-doc": [{ "href": "https://example.com/docs/reference/api", "type": "text/html" }]
  }]
}
```

The anchor is the API endpoint, `service-desc` is the OpenAPI spec and `service-doc` is the human docs. A static export can't type an extension-less file, so set on every answer:

```text
Content-Type: application/linkset+json; profile="https://www.rfc-editor.org/info/rfc9727"
Link: <https://example.com/.well-known/api-catalog>; rel="api-catalog"
```

The Link header goes on GET and HEAD and HTML pages carry `rel="api-catalog"` in their Link header too. Every URL comes from the shared constants.

### Sitemap

Absolute canonical URLs, deduped by route. Give `lastModified` only where a real date exists. The changelog index carries the newest entry's updated-or-published date and each entry its own, which is the recency signal a polling agent needs. Docs pages come from the same source the docs routes render, so a synced page is listed the build it appears.

### Docs MCP server

Stateless Streamable HTTP on MCP protocol version 2025-06-18:

- Every POST is one JSON-RPC message answered as JSON. No session, no GET stream. Non-POST gets `405` with `Allow: POST`.
- Accept the protocol versions `2025-06-18`, `2025-03-26` and `2024-11-05`. An unknown asked version gets the newest.
- Two tools, both `annotations: { readOnlyHint: true, openWorldHint: false }`: `search_docs(query, limit<=8)` and `read_doc(path)`. Tool errors are `isError: true` text results, not JSON-RPC errors and "no match" is a plain answer, not an error.
- Search runs over the served llms.txt: parse its `- [Title](...md): summary` lines, score title hits above summary and path hits, filter short words and stop-words, cap at 8 results and 12 terms. The A2A agent shares this one index and ranking.
- Validate the `read_doc` path against `^[a-z0-9][a-z0-9/_-]*$` with no `//`, so the fetch stays inside /docs.
- Notifications (no id) get `202` with no body.
- `instructions` names the product server: this server is read-only and needs no sign-in and to act on an account use the product MCP server at its URL.

### auth.md

- H1 `<product> auth.md`. The checker asserts the H1 names auth.md.
- One line saying there is no anonymous or self-service registration, or naming every credential path: every credential traces back to a person with access.
- `## Act as a person`: the browser sign-in steps, shared with the skill, plus the OAuth flow from a 401 to the protected-resource metadata.
- `## Act as yourself`: the private-key principal for scripts and CI, added by an admin.
- `## Request access`: the shared access-request text, shown to the human once before it goes out.
- A pointer to SKILL.md.

### A2A agent card and agent

The card at `/.well-known/agent-card.json` carries `name`, a `description` that says read-only, no sign-in and where to act instead, `supportedInterfaces` with the agent URL and `protocolBinding: "JSONRPC"` and `protocolVersion: "1.0"`, `provider`, `version`, `documentationUrl`, `iconUrl`, `capabilities: { streaming: false, pushNotifications: false }`, `defaultInputModes` and `defaultOutputModes` of `["text/plain"]` and one `skills` entry with tags and example questions.

The agent is a JSON-RPC binding of A2A 1.0, one message per POST answered as a Message, never a Task, because every answer is immediate. Accept both the 0.3 `message/send` reply shape and the 1.0 `SendMessage` shape, so older clients work. Cap question text at 1,024 chars. `ListTasks` answers with an empty list and task-ish methods get -32001. It has no model and no state and answers with the same docs search as the MCP server, five results, plus next steps pointing at SKILL.md and auth.md.

## Tests that fail the build

- The skills post-build script fails on a missing SKILL.md, unparseable frontmatter, a name that is not lowercase kebab or over 64 chars, or a description outside 1 to 1,024 chars.
- The well-known generator fails on a missing openapi.yaml, a missing `info.version` or a card description over 100 chars.
- The checker verifies discovery JSON parses, the skill digest matches the served bytes, the server card's remote is exactly the MCP URL the briefing installs over streamable-http and the api-catalog media type and Link header on GET and HEAD against production.
- Both cards carry `access-control-allow-origin: *` in production.
- The checker POSTs a real message to the A2A agent and requires a docs link in the reply.
- Unit tests pin the docs MCP protocol versions, `202` on notifications, `405` on GET, the JSON-RPC error codes and the "no match is an answer, not an error" rule.

## Gotchas

- Mintlify's Agent Score POSTs initialize and tools/list to `<site>/mcp` and `<site>/docs/mcp` unauthenticated and counts only a 200 MCP answer. A product server that answers 401 scores 0 in the MCP category. A separate read-only docs server fixes the category without opening the product surface. Any "is there an MCP server?" check that counts only unauthenticated answers needs a public read-only endpoint or a scored zero.
- The skills CLI refuses a SKILL.md whose bytes don't match the index digest, so the digest must come from the exact served bytes and both files must be served byte-exact.
- A gated pre-launch site gated its sitemap too. When the site goes public, the sitemap goes public with it.
