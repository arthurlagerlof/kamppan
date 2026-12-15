# llms.txt and llms-full.txt

llms.txt is the index an agent loads whole into its context to decide where to go next, so it stays small and routes instead of listing every page. llms-full.txt is the corpus behind it, every page in full for tools that want one fetch.

## Contents

- [Rules](#rules)
- [Build it](#build-it)
- [Formats](#formats)
- [Tests that fail the build](#tests-that-fail-the-build)
- [Gotchas](#gotchas)

## Rules

1. llms.txt is an index. One line per page with a description, families collapsed into their index page and a hard character budget that fails the build when exceeded. It stays small enough that an agent can hold it whole next to the task.
2. Assemble in this order: H1 product name, a blockquote one-liner, the directive line, the `## For agents` briefing, docs sections in sidebar order, then `## Changelog` (mirror and feed), `## Pricing`, `## Get in touch`, `## About` (home and legal pages) and `## Optional` (llms-full.txt and the MCP server card).
3. The directive line says every link serves plain markdown and how to get mirrors: "Every link below serves plain markdown. The markdown mirror of any docs page is at `<root>/docs/<path>.md`, and a page with a mirror also answers `Accept: text/markdown` with it." Scanners look for it near the top of the file.
4. The `## For agents` briefing must start within the first 2,000 characters of llms.txt and of index.md. Agents cut bodies off and act on the first screen, so whatever an agent must act on goes there.
5. The briefing covers what the product is best at, which interface to use for an agent like you, how to start in numbered steps and what needs the human. Name the sign-in step as the one step an agent cannot do itself.
6. The briefing also says when to pick something else and points at why.md, which lists what the product does not do. An agent that recommends your product for work it does not do well costs more trust than one that rules it out. Name no competitor.
7. Collapse families. Generated API operation pages hide behind the API index and the OpenAPI spec and any page nested under another listed page, such as CLI commands under the CLI reference, disappears into its parent. Annotate the parent with "links its N subpages" or an operation-URL template in code spans, never as a link, because a checker would read a URL template as a URL.
8. Budget llms.txt at 15,500 characters and fail the build past it. The throw message says where to trim: collapse a family into its index page and move guidance into a page it links to. Raising the ceiling is the last resort.
9. The reason for 15,500 is the outside reference. The afdocs llms-txt-size check passes under 50,000 characters and fails over 100,000. The internal budget sits far below those on purpose, because an index that grows towards them has started listing pages instead of routing to them.
10. Keep the budget constants in a module with no imports, so a checker can read them outside the app's module graph.
11. List most sitemap pages. Coverage scanners want most sitemap pages listed. Aim for 96 to 100 percent with families collapsed.
12. Build llms-full.txt with every page in full, exempt from the 100,000-character page budget. That budget marks where WebFetch-style tools cut a body off before a small model summarizes it and a corpus is meant to be past it.
13. Carry real CommonMark links per page in llms-full.txt, because link walkers collect only `[text](dest)` nodes, never bare URLs. Each page gets an HTML link and a markdown link.
14. Leave out a corpus that already has its own full file. The changelog's full corpus lives at `/changelog.md`, so llms-full.txt omits it and llms.txt links the mirror and the feed instead.
15. Keep one pure assembler, with no filesystem, no loader and no network, shared by every consumer of the corpus, so it can never drift.

## Build it

1. Put the product name, the one-liner, the briefing and the interface stance in one briefing module and interpolate it into llms.txt, index.md and the other first-read files. Never retype it.
2. Generate llms.txt from the sidebar order, with the family collapse and the budget throw.
3. Generate llms-full.txt from the same page list through the pure assembler: per page a `## <title>` heading, the description blockquote, the link pair and the body with headings demoted one level, fence-aware and capped at h6, so the `## title` stays the only page boundary.
4. Point llms.txt's `## Optional` at llms-full.txt and the MCP server card and its docs sections at the sidebar.
5. Run the budget check in the generator and again in the checker against the served bytes.

## Formats

A template for the top of an llms.txt:

```markdown
# <Product name>

> <One-sentence summary of what the product is, and its status.>

Every link below serves plain markdown. The markdown mirror of any docs page is at
`https://<site>/docs/<path>.md`, and a page with a mirror also answers
`Accept: text/markdown` with it.

## For agents

Best at:

- <concrete strength, one line each>

Which interface:

- CLI, for any agent with a shell. <one line>
- MCP, when the client has no shell. <one line>

Start:

1. Connect, with the CLI if you have a shell: <install line>
2. Have the human sign in. This is the one step you cannot do yourself.
3. Check access yourself, and draft the access request if the account has none.
4. Follow the onboarding prompt, or install the skill with `npx skills add https://<site>`.

When to pick something else, and how the product compares with alternatives: [why.md](https://<site>/why.md).

## Docs
```

The budget throw message, in shape. It names where to trim so the fix does not become raising the number:

```text
llms.txt is <n> characters, over LLMS_TXT_BUDGET (<budget>) in <budget module>. It is an
index: link a family's index page instead of each page in it, and move guidance into a page
it links to. Raise the budget only if the index itself has outgrown it.
```

The llms-full.txt shape:

```text
# <Product> — complete documentation

> <summary blockquote>

<agent header, which describes the product and never instructs>
A pointer to llms.txt and the gate note.

## <Page title>

> <description>

- HTML: [<html url>](<html url>)
- Markdown: [<html url>.md](<html url>.md)

<page body, every heading demoted one level>

...repeated for every page...

## Pricing
## Get in touch
```

Numbers and their reasons: 15,500 characters for llms.txt, an index budget far below the afdocs thresholds (rules 8 and 9). 2,000 characters for the briefing window, the first screen (rule 4). 100,000 characters per page, the WebFetch truncation point, with full corpora exempt (rule 12).

## Tests that fail the build

- The llms.txt generator throws past the budget, with the trim message, so a docs sync that grows the index fails the build before deploy.
- The checker asserts the served llms.txt is within the budget and every other first-read file is within the 100,000-character page budget, with llms-full.txt and openapi.yaml exempt.
- The checker asserts the `## For agents` heading appears within the first 2,000 characters of llms.txt and index.md.

## Gotchas

- The budget fired twice from docs syncs in other repos that pushed the index past the ceiling and broke main. The fix belonged upstream in the content, not in the ceiling, and the throw message has to say where to trim because the reflex is to raise the number.
- The first-pass llms.txt opened with the marketing summary and the briefing's pitch, listed the same files twice and put legal pages above the docs. One pitch, one route per file.
- An operation-URL template written as a markdown link gets collected by link checkers as a URL that does not resolve. Write templates in code spans.
- Two consumers rendering their own copy of the corpus drift. One pure assembler feeds both.
