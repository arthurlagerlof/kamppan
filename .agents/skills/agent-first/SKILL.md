---
name: agent-first
description: Use when someone wants their product, site, docs, CLI, API or MCP server to be agent-ready, agent-friendly or agent-first, asks about llms.txt or markdown for agents, wants a better agent readiness score, or says "make our product work for agents". Audits what exists, asks one round of questions, then builds and scores the website, docs, onboarding, interfaces and support for AI agents as users. Not for SEO or general copywriting.
license: Apache-2.0
metadata:
  author: Aaro Isosaari, Nevia by Aiven
  homepage: https://github.com/aaroi/agent-first
  version: "0.2.0"
---

# Agent-first

This skill makes a product's website, docs, onboarding, interfaces and support work for AI agents. Its rules come from building Nevia by Aiven (https://nevia.cloud), which scores afdocs 100, Mintlify Agent Score 100 and isitagentready Level 5, so its site is one place to fetch a working example of each file.

Agents read the web as plain text, top to bottom, with a size limit and often through a small summarizing model. They can't click, they rarely have a terminal a human watches and they act on whatever the first screen of a file tells them.

## Workflow

Work in four phases and write no code before phase 3. Copy this checklist into your reply and tick it off as you go:

```
- [ ] 1. Audit (read-only)
- [ ] 2. One question round
- [ ] 3. Build, one area at a time
- [ ] 4. Verify and score until the target holds
```

### 1. Audit, read-only

Find out what exists before asking anything. If the working directory isn't the product's repo and you can't find its live URL, ask for both in one question first. Don't read .env files, credentials or shell history. Work on what the user named and no more: "our site" means the website areas, "our CLI" means the CLI. List gaps you notice elsewhere in the report instead of fixing them.

Most products already have part of this: an llms.txt, a `--json` flag, an MCP server, a docs platform that serves markdown. Treat what exists as the starting point and grade each area against the "Done when" column in phase 3: done, partial or missing. Grade from what you ran, never from what the code or docs say. A guard is done only once you have seen it fire: grow llms.txt past its budget in a temporary copy, never the working tree, and confirm the build fails, request a page with Claude Code's Accept header and confirm markdown comes back, run the tests the reference lists.

- Map the product: site framework, where page copy lives, the docs source and the host production deploys to with the way it runs request code (for example Cloudflare Pages Functions in `functions/`, Vercel or Next.js middleware, Netlify edge functions, a Worker or your own server). Then check whether there is a CLI, an API spec, an MCP server, a web console and a contact channel.
- If the site is live, take a baseline with both scripts and keep the output for the report. check.mjs only reads your site. score.mjs sends the URL to the public isitagentready scanner and runs afdocs through npx, so give it public URLs only, never a preview that carries an access key:
  ```bash
  node scripts/check.mjs https://example.com
  node scripts/score.mjs https://example.com
  ```
- If there is a CLI, run `node scripts/check-cli.mjs <binary>` for its machine contract.

Paths are relative to this skill's folder. The scripts need Node 18 or later and nothing else.

### 2. One question round

Show a table with one row per area from the map below: its grade (done, partial or missing) with the evidence, your recommendation (build, improve, skip or later) and why in one line. Recommend work only where an area falls short and name the rule it misses. Then ask everything you need in a single round, each question with your recommendation. If you have a multiple-choice question tool, use it. Typical questions:

- Which areas to build now. Recommend the website areas first, since they are the cheapest to build and the scorers measure them.
- Where previews deploy, so the score loop can run against a real URL.
- Content signals: whether AI tools may use the content for search, answers and training. Ask about each signal separately when the site carries a blog, pricing or licensed content.
- Where agent messages should land (Slack channel, email, ticket queue) and who approves replies.

Skip any question the audit already answered. Don't ask again later about things this round settled. When no one can answer, such as in a subagent or a scheduled run, take your recommended answers, list them at the top of the report and still don't push or deploy.

### 3. Build, one area at a time

Read the area's reference before touching code, adapt it to the stack you found and keep each area a separate commit.

Extend what exists. Keep its framework, file layout, naming and conventions, including a docs platform or MCP framework the team chose. Change a working piece only when it breaks a rule in the reference and say which rule. For an area that is already done, add only the missing build-time checks that keep it done. The references give the rule and the exact headers and formats.

| Area | Read | Done when |
| --- | --- | --- |
| Markdown version of every page | [markdown-mirrors.md](references/markdown-mirrors.md) | Every page answers at its URL plus `.md`, `Accept: text/markdown` gets markdown with both real agent headers, every HTML page links its mirror |
| llms.txt and llms-full.txt | [llms-txt.md](references/llms-txt.md) | llms.txt opens with an agent briefing, fits its budget and the build fails past it; llms-full.txt carries every page |
| Files agents look for | [discovery-files.md](references/discovery-files.md) | robots.txt Content-Signal, SKILL.md and its well-known index, MCP server card, API catalog, openapi.yaml, sitemap with real dates, open docs MCP server, auth.md, A2A card where true |
| Scoring loop | [scoring.md](references/scoring.md) | check.mjs passes and every scorer meets the agreed target on a preview |
| Onboarding | [onboarding.md](references/onboarding.md) | `/prompt.md` is served, a one-line pointer to it appears everywhere a person starts |
| CLI | [cli.md](references/cli.md) | `--json` on every command, one exit code per failure class, no prompts without a terminal, errors carry `remedy` and `report` |
| API and MCP | [api-mcp.md](references/api-mcp.md) | One error envelope with stable codes, idempotent retries, MCP tools that mirror the API routes and fail a test when they drift |
| Console | [console.md](references/console.md) | Agent changes show up without a refresh, every resource page has a Copy prompt hand-off |
| Support | [support.md](references/support.md) | Agents can request access and report problems through one endpoint and CLI command, a human approves every reply |

Build order when the user picks several: markdown mirrors, llms.txt, discovery files, scoring, onboarding, then the interfaces and support. The later areas link to files the earlier ones create.

Before building any area, read [principles.md](references/principles.md) once. It holds the rules every area shares, such as one source for every word and putting what an agent must act on first.

### 4. Verify and score

Run `node scripts/check.mjs` against a preview after each area. Without a preview, run the host's own local emulator (`wrangler pages dev`, `vercel dev`, `netlify dev`) so the check exercises the request code production runs, not a stand-in server. When the website areas are in, run the loop from [scoring.md](references/scoring.md): score the preview, fix what fails, deploy again and score again until every score meets the target agreed in phase 2. Then, if you can start a fresh agent with no context, give it only the onboarding pointer and see whether it gets started on its own. No scorer checks that. Don't push, deploy to production or open a pull request without the user's yes.

## Hand-offs to the human

Do everything you can yourself. Hand the human only these:

- Sign-ins, account creation and anything typed into a browser.
- Approving a message before it goes out, such as an access request or a problem report.
- Deploys to production, DNS changes and pushes.
- Product decisions the audit can't answer, such as what the product doesn't do well (it belongs in the briefing).

## Report

End with a short report the human can act on:

```
| Area | Before | After | Evidence |
| --- | --- | --- | --- |
| Markdown mirrors | 0 of 40 pages | 40 of 40 | check.mjs: negotiation PASS on 4 pages x 2 headers |
...

Scores: afdocs 71 -> 98, Agent Score 64 -> 97, isitagentready Level 1 -> 4
Not done: <what and why>
Needs you: <each hand-off, one line>
```

List what you skipped and what failed. Claim nothing check.mjs or a scorer didn't confirm.
