#!/usr/bin/env node
/**
 * check.mjs: the deterministic agent-surface check for a live site.
 *
 *   node check.mjs <url> [--json]
 *
 * Node 18 or later, no dependencies (global fetch and node:crypto only).
 * Prints one line per check as `STATUS  id  detail` where STATUS is
 * PASS, FAIL, WARN or SKIP, then a summary. Exits 1 on any FAIL. With
 * --json it prints one JSON document instead of the lines.
 *
 * Network: the script sends GET requests to the site you name and to the
 * URLs that site's own discovery files reference, plus the JSON-RPC POSTs
 * (initialize, tools/list) that the site's /mcp and /docs/mcp paths receive
 * from any MCP client. It sends nothing to a scanner or analytics service. Every request has a 15 s timeout and follows
 * redirects. A missing precondition becomes SKIP or WARN, never a crash.
 *
 * The thresholds mirror what the outside scorers measure, with the
 * internal numbers deliberately tighter (see references/scoring.md).
 */
import { createHash } from "node:crypto";

const TIMEOUT_MS = 15_000;

// llms.txt size bands. The afdocs scorer passes a file under 50,000 chars,
// warns to 100,000 and fails above; an internal budget far below that keeps
// the file a briefing an agent reads whole instead of a corpus, so drift is
// caught here long before the outside scorer would fail it. Above 50,000 the
// file is too big for most agents' first read even by the scorer's own bar.
const LLMS_TXT_BUDGET = 15_500;
const LLMS_TXT_CEILING = 50_000;
// 100,000 chars is where Claude Code's WebFetch truncates a fetched page, so
// every markdown page an agent reads should fit whole. Full corpora
// (llms-full.txt, openapi specs) are exempt: they are fetched in parts.
const PAGE_BUDGET = 100_000;
// What an agent must act on goes in the first screen of a file.
const BRIEFING_WINDOW = 2_000;
const SAMPLE_PAGES = 5;
// Accept headers real agents send: the bare type, and Claude Code's WebFetch.
const AGENT_ACCEPTS = ["text/markdown", "text/markdown, text/html, */*"];
const BROWSER_ACCEPT = "text/html,application/xhtml+xml,*/*;q=0.8";

const argv = process.argv.slice(2);
const jsonMode = argv.includes("--json");
const urlArg = argv.find((a) => !a.startsWith("--"));
const parses = (u) => { try { new URL(u); return true; } catch { return false; } };
if (!urlArg || !/^https?:\/\/[^/]/.test(urlArg) || !parses(urlArg)) {
  console.error("usage: node check.mjs <url> [--json]");
  process.exit(2);
}
const origin = new URL(urlArg).origin;

const results = [];
function done(status, id, detail) {
  results.push({ status, id, detail });
  if (!jsonMode) console.log(`${status}  ${id}  ${detail}`);
}

async function get(url, init) {
  try {
    const res = await fetch(url, { redirect: "follow", signal: AbortSignal.timeout(TIMEOUT_MS), ...init });
    const text = await res.text().catch(() => "");
    return { status: res.status, ct: (res.headers.get("content-type") ?? "").toLowerCase(), headers: res.headers, text };
  } catch (err) {
    return { status: 0, ct: "", headers: new Headers(), text: "", error: err?.message ?? String(err) };
  }
}
const isMarkdown = (ct) => ct.includes("text/markdown") || ct.includes("text/x-markdown");
const why = (r) => (r.status ? `${r.status} ${r.ct || "(no content-type)"}` : `unreachable (${r.error})`);

/** Page paths sampled from llms.txt links, or the homepage's <a href>s. */
function pagePaths(text, fromHtml) {
  const pages = new Set();
  const re = fromHtml
    ? /<a\b[^>]*href="([^"]+)"/gi
    : /\]\((https?:\/\/[^)\s]+|\/[^)\s]*)\)/g;
  for (const m of text.matchAll(re)) {
    let u;
    try { u = new URL(m[1], origin); } catch { continue; }
    if (u.origin !== origin) continue;
    let p = u.pathname;
    if (p.endsWith(".md")) p = p.slice(0, -3);
    else if (/\.[a-z0-9]+$/i.test(p)) continue; // a file, not a page
    p = p.replace(/\/+$/, "");
    if (p && p !== "") pages.add(p);
  }
  return [...pages].slice(0, SAMPLE_PAGES);
}

function checkBudget(path, text) {
  const ok = text.length <= PAGE_BUDGET;
  done(ok ? "PASS" : "FAIL", `page-budget ${path}`,
    `${text.length} chars against the ${PAGE_BUDGET} truncation budget`);
}

async function main() {
  if (!jsonMode) console.log(`agent surface check: ${origin}\n`);

  // llms.txt: the index every agent reads first.
  const llms = await get(`${origin}/llms.txt`);
  if (llms.status !== 200) {
    done("FAIL", "llms-txt", `GET /llms.txt ${why(llms)}`);
  } else {
    const typeOk = llms.ct.includes("text/plain") || llms.ct.includes("text/markdown");
    done(typeOk ? "PASS" : "FAIL", "llms-txt",
      `GET /llms.txt answered ${why(llms)}${typeOk ? "" : "; expected text/plain or text/markdown"}`);
    const len = llms.text.length;
    if (len <= LLMS_TXT_BUDGET) done("PASS", "llms-txt-size", `${len} chars, within the ${LLMS_TXT_BUDGET} budget`);
    else if (len <= LLMS_TXT_CEILING) done("WARN", "llms-txt-size", `${len} chars, over the ${LLMS_TXT_BUDGET} budget, under the ${LLMS_TXT_CEILING} ceiling`);
    else done("FAIL", "llms-txt-size", `${len} chars, over the ${LLMS_TXT_CEILING} ceiling`);
    done(/^#\s/m.test(llms.text.trimStart()) ? "PASS" : "WARN", "llms-txt-h1",
      /^#\s/.test(llms.text.trimStart()) ? "opens with an H1" : "does not open with an H1");
    const win = llms.text.slice(0, BRIEFING_WINDOW);
    done(/^##[^\n]*agent[^\n]*$/im.test(win) ? "PASS" : "WARN", "llms-txt-agents-heading",
      /^##[^\n]*agent[^\n]*$/im.test(win)
        ? `an agent H2 within the first ${BRIEFING_WINDOW} chars`
        : `no "## For agents" (or any H2 containing "agent") within the first ${BRIEFING_WINDOW} chars`);
  }

  // llms-full.txt: the whole corpus in one file. Exempt from page budgets.
  const full = await get(`${origin}/llms-full.txt`);
  done(full.status === 200 ? "PASS" : "WARN", "llms-full",
    full.status === 200 ? `GET /llms-full.txt answered 200 (${full.text.length} chars)` : `GET /llms-full.txt ${why(full)}`);

  // Sample pages: the root plus up to 5 same-origin pages. A link to a
  // standalone file (SKILL.md, prompt.md) is not a page: keep only
  // candidates whose HTML actually answers 200.
  let candidates = llms.status === 200 ? pagePaths(llms.text, false) : [];
  if (!candidates.length) {
    const home = await get(`${origin}/`);
    candidates = home.status === 200 ? pagePaths(home.text, true) : [];
  }
  const sample = ["/"];
  const sampledMirrors = new Set(["/index.md"]);
  const htmlOf = new Map();
  for (const p of candidates) {
    if (sample.length > SAMPLE_PAGES) break;
    const mirrorPath = `${p}.md`;
    if (sampledMirrors.has(mirrorPath)) continue; // "/index" mirrors the root
    const html = await get(origin + p);
    htmlOf.set(p, html);
    if (html.status === 200) { sample.push(p); sampledMirrors.add(mirrorPath); }
  }

  // Markdown mirrors and their advertisement in the HTML.
  for (const page of sample) {
    const mirrorPath = page === "/" ? "/index.md" : `${page}.md`;
    const mirror = await get(origin + mirrorPath);
    const ok = mirror.status === 200 && isMarkdown(mirror.ct);
    done(ok ? "PASS" : "FAIL", `mirror ${mirrorPath}`, ok ? `200 ${mirror.ct}` : why(mirror));
    if (ok) checkBudget(mirrorPath, mirror.text);

    const html = htmlOf.get(page) ?? await get(origin + page);
    const link = html.headers.get("link") ?? "";
    const advertised =
      /<link\b[^>]*rel="alternate"[^>]*type="text\/markdown"/i.test(html.text) ||
      /<link\b[^>]*type="text\/markdown"[^>]*rel="alternate"/i.test(html.text) ||
      (/rel="?alternate"?/i.test(link) && /text\/markdown/i.test(link));
    done(advertised ? "PASS" : "WARN", `mirror-advertised ${page}`,
      advertised ? "the HTML page points agents at its markdown mirror" : `${page} has no rel="alternate" type="text/markdown" link tag or Link header`);
  }

  // Negotiation: agents get markdown, browsers keep HTML, Vary says so.
  for (const page of sample) {
    const bad = [];
    let varyMissing = false;
    for (const accept of AGENT_ACCEPTS) {
      const r = await get(origin + page, { headers: { accept } });
      if (!isMarkdown(r.ct)) bad.push(`Accept: ${accept} answered ${r.ct || r.status || "error"}`);
      else if (!/accept/i.test(r.headers.get("vary") ?? "")) varyMissing = true;
    }
    done(bad.length ? "FAIL" : "PASS", `negotiation ${page}`,
      bad.length ? bad.join("; ") : "both agent Accept headers answer text/markdown");
    const browser = await get(origin + page, { headers: { accept: BROWSER_ACCEPT } });
    done(browser.ct.includes("text/html") ? "PASS" : "FAIL", `browser-html ${page}`,
      browser.ct.includes("text/html") ? "a browser Accept still answers text/html" : `browser Accept answered ${browser.ct || browser.status || "error"}`);
    if (varyMissing) done("WARN", `negotiation-vary ${page}`, "a negotiated answer does not carry Vary: Accept");
  }

  // A missing markdown page 404s as markdown, not as HTML or a redirect.
  // Probe the root and /docs, since many sites answer markdown 404s only under the docs.
  const slug = `this-page-does-not-exist-${Math.random().toString(36).slice(2, 10)}`;
  const ghosts = [await get(`${origin}/docs/${slug}.md`), await get(`${origin}/${slug}.md`)];
  const ghost = ghosts.find((g) => g.status === 404 && isMarkdown(g.ct)) ?? ghosts[0];
  const ghostOk = ghost.status === 404 && isMarkdown(ghost.ct);
  done(ghostOk ? "PASS" : "WARN", "markdown-404",
    ghostOk ? "a missing .md page answers 404 with text/markdown" : `missing .md page answered ${why(ghost)}; expected 404 with text/markdown`);

  // robots.txt: Content-Signal inside the User-Agent: * group, plus a sitemap.
  const robots = await get(`${origin}/robots.txt`);
  if (robots.status !== 200) {
    done("FAIL", "robots", `GET /robots.txt ${why(robots)}`);
  } else {
    const signal = /User-Agent: \*\n(?:[^\n]+\n)*Content-Signal: [^\n]+/i.test(robots.text);
    done(signal ? "PASS" : "WARN", "robots-content-signal",
      signal ? "Content-Signal stated inside the User-Agent: * group" : "no Content-Signal line inside the User-Agent: * group");
    const sitemap = /^Sitemap:/im.test(robots.text);
    done(sitemap ? "PASS" : "WARN", "robots-sitemap",
      sitemap ? "states a Sitemap line" : "no Sitemap line");
  }

  // sitemap.xml: real dates a polling agent can trust.
  const sm = await get(`${origin}/sitemap.xml`);
  if (sm.status !== 200) {
    done("WARN", "sitemap", `GET /sitemap.xml ${why(sm)}`);
  } else {
    const parsed = /<urlset|<sitemapindex/i.test(sm.text);
    const urls = (sm.text.match(/<loc>/gi) ?? []).length;
    done(parsed ? "PASS" : "WARN", "sitemap",
      parsed ? `parses as a sitemap with ${urls} URL(s)` : "no <urlset or <sitemapindex found");
    if (parsed && !/<lastmod/i.test(sm.text)) done("WARN", "sitemap-lastmod", "no <lastmod> dates; a polling agent has no recency signal");
  }

  // Agent Skills: the discovery index and byte-exact skill files.
  const idx = await get(`${origin}/.well-known/agent-skills/index.json`);
  if (idx.status !== 200) {
    done("WARN", "agent-skills", `GET /.well-known/agent-skills/index.json ${why(idx)}`);
  } else {
    let data = null;
    try { data = JSON.parse(idx.text); } catch { /* reported below */ }
    const skills = Array.isArray(data?.skills) ? data.skills : [];
    if (!skills.length) {
      done("FAIL", "agent-skills", "index.json parsed but has no skills[] entries (or does not parse)");
    } else {
      for (const s of skills) {
        const fieldsOk = s && typeof s.name === "string" && s.type && typeof s.url === "string" && typeof s.digest === "string";
        if (!fieldsOk) { done("FAIL", `agent-skill ${s?.name ?? "?"}`, "entry is missing name, type, url or digest"); continue; }
        let served = "unreachable";
        try {
          const res = await fetch(new URL(s.url, origin), { signal: AbortSignal.timeout(TIMEOUT_MS) });
          if (res.status === 200) {
            const bytes = new Uint8Array(await res.arrayBuffer());
            served = `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
          } else served = `${res.status}`;
        } catch { /* stays "unreachable" */ }
        done(served === s.digest ? "PASS" : "FAIL", `agent-skill ${s.name}`,
          served === s.digest ? `${s.url} bytes match the index digest` : `${s.url} digest is ${s.digest}, served bytes hash to ${served}`);
      }
    }
  }
  const skillMd = await get(`${origin}/SKILL.md`);
  done(skillMd.status === 200 ? "PASS" : "WARN", "skill-md",
    skillMd.status === 200 ? "GET /SKILL.md answered 200" : `GET /SKILL.md ${why(skillMd)}`);

  // MCP server card: identity, remotes and the CORS header discovery needs.
  const card = await get(`${origin}/.well-known/mcp/server-card.json`);
  if (card.status !== 200) {
    done("WARN", "mcp-server-card", `GET /.well-known/mcp/server-card.json ${why(card)}`);
  } else {
    let data = null;
    try { data = JSON.parse(card.text); } catch { /* reported below */ }
    const fieldsOk = data && typeof data.name === "string" && typeof data.version === "string" && typeof data.description === "string";
    const remotes = Array.isArray(data?.remotes) ? data.remotes : [];
    const remotesOk = remotes.length > 0 && remotes.every((r) => typeof r?.url === "string" && r?.type);
    // Some publishers use a top-level url and transport instead of remotes[]: warn, don't fail.
    const legacyOk = !remotesOk && typeof data?.url === "string";
    done(fieldsOk && remotesOk ? "PASS" : fieldsOk && legacyOk ? "WARN" : "FAIL", "mcp-server-card",
      fieldsOk && remotesOk ? "carries name, version, description and remotes[] with url and type"
        : !fieldsOk ? "is missing name, version or description (or does not parse)"
          : legacyOk ? "uses a top-level url instead of remotes[] with url and type (SEP-2127 shape)"
            : "remotes[] is missing or an entry lacks url or type");
    const cors = card.headers.get("access-control-allow-origin");
    done(cors ? "PASS" : "WARN", "mcp-server-card-cors",
      cors ? `access-control-allow-origin: ${cors}` : "no access-control-allow-origin header; cross-origin discovery clients are blocked");
  }

  // RFC 9727 API catalog: linkset JSON whose service-desc links resolve.
  const cat = await get(`${origin}/.well-known/api-catalog`);
  if (cat.status !== 200) {
    done("WARN", "api-catalog", `GET /.well-known/api-catalog ${why(cat)}`);
  } else {
    done(cat.ct.includes("application/linkset+json") ? "PASS" : "WARN", "api-catalog-type",
      cat.ct.includes("application/linkset+json") ? `content-type ${cat.ct}` : `content-type is ${cat.ct || "(none)"}; expected application/linkset+json`);
    let data = null;
    try { data = JSON.parse(cat.text); } catch { /* reported below */ }
    const hrefs = [];
    for (const entry of Array.isArray(data?.linkset) ? data.linkset : [])
      for (const links of Object.values(entry))
        if (Array.isArray(links)) for (const l of links) if (l?.href) hrefs.push(l.href);
    if (!hrefs.length) {
      done("WARN", "api-catalog", "linkset parsed but carries no service-desc hrefs (or does not parse)");
    } else {
      for (const href of hrefs) {
        const r = await get(href);
        done(r.status === 200 ? "PASS" : "FAIL", `api-catalog service-desc ${href}`,
          r.status === 200 ? "answers 200" : why(r));
      }
    }
  }

  // OpenAPI spec at the root.
  let openapi = null;
  for (const p of ["/openapi.yaml", "/openapi.json"]) {
    const r = await get(origin + p);
    if (r.status === 200) { openapi = p; break; }
  }
  done(openapi ? "PASS" : "WARN", "openapi",
    openapi ? `${openapi} answers 200` : "neither /openapi.yaml nor /openapi.json answers 200");

  // Docs MCP server: open (no sign-in) JSON-RPC at the paths scanners probe.
  const rpc = async (url, method, params) => {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const text = await res.text().catch(() => "");
      let json = null;
      try { json = JSON.parse(text); } catch {
        const sse = text.split("\n").find((l) => l.startsWith("data:"));
        if (sse) { try { json = JSON.parse(sse.slice(5).trim()); } catch { /* not JSON */ } }
      }
      return { status: res.status, json };
    } catch (err) {
      return { status: 0, json: null, error: err?.message };
    }
  };
  const attempts = [];
  for (const path of ["/mcp", "/docs/mcp"]) {
    const init = await rpc(origin + path, "initialize", {
      protocolVersion: "2025-06-18", capabilities: {},
      clientInfo: { name: "agent-first-check", version: "0.1.0" },
    });
    attempts.push({ path, ...init });
  }
  const open = attempts.find((a) => a.status === 200 && a.json?.result);
  if (open) {
    const tools = await rpc(origin + open.path, "tools/list", {});
    const list = tools.json?.result?.tools;
    done(Array.isArray(list) && list.length > 0 ? "PASS" : "FAIL", "docs-mcp",
      Array.isArray(list) && list.length
        ? `${open.path} answers initialize and lists ${list.length} tool(s) without a sign-in`
        : `${open.path} answers initialize but tools/list returned no tools`);
  } else if (attempts.some((a) => a.status === 401 || a.status === 403)) {
    const walled = attempts.find((a) => a.status === 401 || a.status === 403);
    done("FAIL", "docs-mcp", `POST ${walled.path} answered ${walled.status}; authenticated MCP servers score 0; add an open read-only docs server`);
  } else {
    done("FAIL", "docs-mcp", "no open docs MCP server answered initialize at /mcp or /docs/mcp; add an open read-only docs server");
  }

  // auth.md: how agents get credentials, opening with its H1.
  const auth = await get(`${origin}/auth.md`);
  const authH1 = /^#\s/.test(auth.text.trimStart());
  done(auth.status === 200 && authH1 ? "PASS" : "WARN", "auth-md",
    auth.status !== 200 ? `GET /auth.md ${why(auth)}` : authH1 ? "answers 200 and opens with an H1" : "answers 200 but does not open with an H1");

  // A2A agent card: optional, but complete when published.
  const a2a = await get(`${origin}/.well-known/agent-card.json`);
  if (a2a.status !== 200) {
    done("SKIP", "a2a", "agent card absent; A2A is optional, publish it only with a real agent");
  } else {
    let data = null;
    try { data = JSON.parse(a2a.text); } catch { /* reported below */ }
    const ok = data && typeof data.name === "string" && typeof data.description === "string"
      && (Array.isArray(data.supportedInterfaces) ? data.supportedInterfaces.length > 0 : typeof data.url === "string")
      && Array.isArray(data.skills) && data.skills.length > 0;
    done(ok ? "PASS" : "FAIL", "a2a",
      ok ? "carries name, description, an interface or url, and skills" : "is missing name, description, an interface or url, or skills (or does not parse)");
  }

  // prompt.md: the onboarding prompt agents start from.
  const prompt = await get(`${origin}/prompt.md`);
  done(prompt.status === 200 ? "PASS" : "WARN", "prompt-md",
    prompt.status === 200 ? "GET /prompt.md answered 200" : `GET /prompt.md ${why(prompt)}`);
}

try {
  await main();
} catch (err) {
  done("FAIL", "internal", `the check itself failed: ${err?.message ?? err}`);
}

const count = (s) => results.filter((r) => r.status === s).length;
const summary = { pass: count("PASS"), fail: count("FAIL"), warn: count("WARN"), skip: count("SKIP") };
if (jsonMode) {
  console.log(JSON.stringify({ url: origin, generatedAt: new Date().toISOString(), checks: results, summary }, null, 2));
} else {
  console.log(`\nsummary  PASS ${summary.pass}  FAIL ${summary.fail}  WARN ${summary.warn}  SKIP ${summary.skip}`);
}
process.exit(summary.fail ? 1 : 0);