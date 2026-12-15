# Scoring loop

Three outside scorers measure whether agents can use your product: afdocs, Mintlify Agent Score and isitagentready. This file says what each one measures, how to run the loop of scoring, fixing and rescoring until a target holds and how to keep one deterministic checker as the CI gate.

## Contents

- Rules
- Build it: the loop
- Formats
- Mapping failing checks to fixes
- Tests that fail the build
- Gotchas

## Rules

1. Score with all three, because each measures a different surface. afdocs runs 28 checks of the Agent-Friendly Documentation Spec: can an agent find the docs, read them as markdown and fit them into context. Mintlify Agent Score checks similar content quality plus agent skills and MCP server availability, across 10 categories. isitagentready checks the protocol surface: robots and sitemap, markdown negotiation, bot rules, API catalog, MCP server card, agent skills, auth.md and the A2A card, then ranks the site on levels 0 to 5.

2. Expect the scorers to disagree and fix toward all of them. Measured across a dozen docs sites, Mintlify weighs content quality while isitagentready weighs protocol surface. One site held 93/100 on Mintlify and sat at Level 2 on isitagentready; another held 100/100 and stopped at Level 4 because its protocol discovery failed. No single score is the whole picture.

3. Keep check.mjs as the one deterministic gate. It runs in CI against the preview URL and fails the build on any FAIL. The scorers give the outside view. They run by hand or on a schedule against a preview and their failing checks tell you what to build next.

4. Set internal budgets tighter than the scorer thresholds, on purpose. afdocs passes llms.txt under 50,000 characters and fails above 100,000. A 15,500-character internal budget keeps the file a briefing an agent reads whole and the build fails long before the outside scorer would. The 100,000-character page budget sits at the point where WebFetch truncates a fetched page, so any markdown an agent reads fits whole.

5. Keep one deterministic checker in the repo and no persona or LLM judges in CI. Judges run shell text a model wrote and grade answers against a second copy of the product truth. Persona research runs occasionally outside CI: a fresh empty directory, facts scored against the built site and a report for a person.

6. Score the preview and ship to production only when the target holds. score.mjs sends the URL to a public scanner, so score a preview only when it is publicly reachable without an access key in the URL. The loop runs against the preview URL. A production deploy needs the human's yes.

7. Treat a scorer that is down, times out or changed its rubric as unknown, never as a fail. Name it in the report, judge the target on the scorers that answered and rerun it later.

8. Optionally, measure real agent traffic by user agent. Count fetches from tracked agent user agents, keep user classes apart from crawler classes and store no IPs, emails or other personal data. It tells you which surfaces agents actually read, which no scorer can.

## Build it: the loop

1. Baseline. Run `node scripts/check.mjs <preview-url>` and `node scripts/score.mjs <preview-url>` against the current preview and keep both outputs for the report.
2. Fix the failures area by area with the mapping table below. One area per commit.
3. Deploy the preview.
4. Score again. afdocs and isitagentready answer against the preview URL right away. Mintlify takes about 5 minutes for a fresh scan, so submit once and rerun `score.mjs` with `--mintlify-slug <slug>`.
5. Repeat steps 2 to 4 until every score meets the target agreed in the question round and check.mjs passes with zero FAILs.
6. Wire check.mjs into CI so drift cannot ship.

```yaml
# .github/workflows/agent-surface.yml
name: agent-surface
on: pull_request
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - run: node scripts/agent-check.mjs "$PREVIEW_URL"
        env:
          PREVIEW_URL: ${{ vars.AGENT_SURFACE_PREVIEW_URL }}
```

Copy check.mjs into the repo as `scripts/agent-check.mjs` so CI doesn't depend on the skill being installed and point PREVIEW_URL at your deploy preview host. The job fails on any FAIL line check.mjs prints and WARN lines stay visible without blocking the merge.

## Formats

afdocs runs locally and checks 28 items:

```
npx -y afdocs@0.24.0 check <url> --format json --score
```

score.mjs pins the afdocs version so two runs score the same site the same way. Bump it on purpose and take a new baseline.

The overall score (0 to 100) and grade are only in the JSON output, under `scoring.overall` and `scoring.grade`; the text output lists checks without a number. The checks group into seven categories: content-discoverability, markdown-availability, page-size, content-structure, url-stability, observability and authentication. Score both the site root and the docs root, since afdocs samples different pages from each. score.mjs runs the JSON form and prints every failing and warning check.

score.mjs wraps all three and prints one table row per scorer:

```
node score.mjs <url> [--target 98] [--level 4] [--mintlify-slug <slug>]
```

`--target` is the numeric score afdocs and Mintlify must reach, `--level` the isitagentready level they must reach and `--mintlify-slug` reads the cached Mintlify result instead of printing the submit instructions. The script exits 1 when any available score is below its target. It sends your URL to isitagentready and runs afdocs locally; nothing else leaves the machine.

isitagentready is one public POST with no account:

```
POST https://isitagentready.com/api/scan
{"url": "<url>"}
```

The response carries `level` (0 to 5), `levelName` and per-check results under `checks`, grouped into discoverability, content accessibility, bot access control, protocol discovery and commerce. Level names observed: 1 Basic Web Presence, 2 Bot-Aware, 4 Agent-Integrated, 5 Agent-Native. Under its current rubric Level 5 needs auth.md and an A2A agent card. The scanner follows redirects and scans the final target.

Mintlify Agent Score has no public API. Submit the URL at https://www.mintlify.com/score; a fresh scan takes about 5 minutes. The result lands as markdown at `https://www.mintlify.com/score/<slug>.md` with an overall score out of 100, a grade and one section per category: Content Discoverability, Markdown Availability, Page Size and Truncation Risk, Content Structure, URL Stability and Redirects, Observability and Content Health, Authentication and Access, Full Content Discoverability, Agent Skills and MCP Server. score.mjs reads that file when you pass `--mintlify-slug <slug>`.

## Mapping failing checks to fixes

| Failing check (any scorer) | Fix per |
| --- | --- |
| .md URL missing, negotiation answers HTML, mirror not advertised | references/markdown-mirrors.md |
| llms.txt missing, over budget, no briefing heading, links not markdown | references/llms-txt.md |
| llms-full.txt missing or truncated | references/llms-txt.md |
| robots Content-Signal, sitemap lastmod, agent skills index, MCP server card, API catalog, openapi, docs MCP server, auth.md, A2A card | references/discovery-files.md |
| MCP server answers 401 to scanners, or its tools drift from the API | references/api-mcp.md |
| prompt.md missing, or no pointer where a person starts | references/onboarding.md |
| CLI lacks --json, exit codes or remedies | references/cli.md |
| Agent changes invisible without a refresh, or no copy-prompt hand-off | references/console.md |
| Agents cannot request access or report a problem through one endpoint | references/support.md |

## Tests that fail the build

- check.mjs exits 1 on any FAIL and CI runs it against the preview URL on every pull request.
- The llms.txt generator throws past the internal budget, so an oversized index cannot merge.
- The skill index digest is recomputed from the served bytes; a mismatch fails the check and the `npx skills add` client rejects the file itself.
- Every service-desc href in the API catalog answers 200, so a moved spec fails the build.
- Negotiation is asserted with both real agent headers, the bare `text/markdown` and Claude Code's `text/markdown, text/html, */*` and with a browser header that must still get HTML.

## Gotchas

- A product MCP server behind a sign-in scores zero on every "is there an MCP server?" check, because scanners only count unauthenticated answers. Publish an open read-only docs server at the site's /mcp path next to it.
- Claude Code's WebFetch sends `Accept: text/markdown, text/html, */*`. A tie-break that favours HTML means the most used coding agent never gets a page's markdown.
- isitagentready follows redirects, so a docs host that redirects scores on its final target. Submit the URL the scanner ends on, not the one you typed.
- Mintlify results are cached per slug. After a fix, wait for the rescan before judging the change.
- The rubrics move. Under isitagentready's current rubric, Level 5 needs auth.md and an A2A card. When a score stalls, re-read the rubric before rebuilding anything.
