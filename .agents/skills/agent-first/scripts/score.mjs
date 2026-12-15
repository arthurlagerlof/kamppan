#!/usr/bin/env node
/**
 * score.mjs: runs the three outside agent-readiness scorers against a URL.
 *
 *   node score.mjs <url> [--target 98] [--level 4] [--mintlify-slug <slug>]
 *
 * Node 18 or later, no dependencies. Prints one table row per scorer plus
 * detail, and exits 1 if any available score is below its target:
 *   --target  a numeric score target for afdocs and Mintlify (default 98)
 *   --level   the isitagentready level target (default 4)
 *
 * NOTE: this script sends your URL to two third-party services:
 *   - afdocs runs locally through npx, pinned to AFDOCS below so scores stay
 *     comparable between runs (`npx -y afdocs@0.24.0 check <url> --score`);
 *   - isitagentready receives a POST to https://isitagentready.com/api/scan
 *     with {"url": "<url>"}.
 * Mintlify's Agent Score has no public API. With --mintlify-slug the script
 * only GETs the public result markdown at
 * https://www.mintlify.com/score/<slug>.md.
 */
import { spawn } from "node:child_process";

// Bump on purpose and rescore the baseline, since a new afdocs can move the score.
const AFDOCS = "afdocs@0.24.0";

const argv = process.argv.slice(2);
// The URL is the first positional argument that is not the value of a flag.
const VALUE_FLAGS = new Set(["--target", "--level", "--mintlify-slug"]);
const urlArg = argv.find((a, i) => !a.startsWith("--") && !VALUE_FLAGS.has(argv[i - 1]));
if (!urlArg || !/^https?:\/\/[^/]/.test(urlArg)) {
  console.error("usage: node score.mjs <url> [--target 98] [--level 4] [--mintlify-slug <slug>]");
  process.exit(2);
}
const flag = (name, fallback) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] !== undefined ? argv[i + 1] : fallback;
};
const target = Number.parseInt(flag("--target", "98"), 10);
const levelTarget = Number.parseInt(flag("--level", "4"), 10);
const mintlifySlug = flag("--mintlify-slug", null);

const rows = []; // { scorer, result, target, status }
const below = () => rows.some((r) => r.status === "BELOW");
const row = (scorer, result, targetText, status) => rows.push({ scorer, result, target: targetText, status });

// --- afdocs: local run through npx, capture the output, parse the score ---
async function afdocs(url) {
  const command = `npx -y ${AFDOCS} check ${url} --format json --score`;
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn("npx", ["-y", AFDOCS, "check", url, "--format", "json", "--score"], {
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (err) {
      return resolve({ error: `could not start npx (${err.message})`, command });
    }
    let out = "";
    const kill = setTimeout(() => child.kill("SIGKILL"), 5 * 60_000);
    child.stdout?.on("data", (d) => { out += d; });
    child.stderr?.on("data", () => {});
    child.on("error", (err) => {
      clearTimeout(kill);
      resolve({ error: err.code === "ENOENT" ? "npx is not installed" : err.message, command });
    });
    child.on("close", () => {
      clearTimeout(kill);
      resolve({ output: out });
    });
  });
}

// afdocs prints its score only in JSON mode: scoring.overall, plus per-check results.
function parseAfdocs(text) {
  try {
    const j = JSON.parse(text.slice(text.indexOf("{")));
    const failed = (j.results ?? []).filter((r) => r.status === "fail" || r.status === "warn")
      .map((r) => `${r.status} ${r.id ?? r.check ?? r.name}: ${String(r.message ?? "").slice(0, 100)}`);
    return { score: j.scoring?.overall ?? null, grade: j.scoring?.grade ?? null, failed };
  } catch { return { score: parseScore(text), grade: null, failed: [] }; }
}

function parseScore(text) {
  const labeled = [...text.matchAll(/score[^\d\n]*?(\d{1,3})\s*\/\s*100/gi)];
  const any = [...text.matchAll(/(\d{1,3})\s*\/\s*100\b/g)];
  const m = labeled[0] ?? any[0];
  return m ? Number.parseInt(m[1], 10) : null;
}

// --- isitagentready: one public POST, defensive about the shape ---
async function isitagentready(url) {
  try {
    const res = await fetch("https://isitagentready.com/api/scan", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ url }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) return { error: `POST /api/scan answered ${res.status}` };
    return { data: await res.json().catch(() => null) };
  } catch (err) {
    return { error: err.message };
  }
}

function findLevel(data) {
  for (const node of [data, data?.result, data?.scan, data?.data]) {
    if (node && typeof node.level !== "undefined") {
      return { level: Number(node.level), name: node.levelName ?? node.level_name ?? null };
    }
  }
  return null;
}

/** Walk the scan JSON for entries whose status is fail; the entry's own
 *  name field or the key it sits under is the check name. */
function collectFails(node, out = [], depth = 0, key = null) {
  if (depth > 8 || out.length >= 30) return out;
  if (Array.isArray(node)) { for (const x of node) collectFails(x, out, depth + 1, key); return out; }
  if (node && typeof node === "object") {
    const status = String(node.status ?? node.state ?? "").toLowerCase();
    if (status === "fail" || status === "failed") {
      const name = node.name ?? node.title ?? node.label ?? key ?? "unnamed check";
      out.push(`${name}${node.message ? ` (${String(node.message).slice(0, 80)})` : ""}`);
    } else if (key !== "evidence") {
      for (const [k, v] of Object.entries(node)) collectFails(v, out, depth + 1, k);
    }
  }
  return out;
}

// --- Mintlify Agent Score: no public API, result markdown only ---
async function mintlify(slug) {
  const url = `https://www.mintlify.com/score/${encodeURIComponent(slug)}.md`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(30_000) });
    if (!res.ok) return { error: `GET ${url} answered ${res.status}` };
    return { text: await res.text() };
  } catch (err) {
    return { error: err.message };
  }
}

// The URL goes to a public scanner: refuse what looks like a private or keyed preview.
if (new URL(urlArg).search || /[?&](key|token|auth|sig)=/i.test(urlArg)) {
  console.error("score.mjs sends the URL to isitagentready.com. This one carries a query string, which may hold an access key. Score a public URL without one.");
  process.exit(2);
}
console.log(`scoring ${urlArg} (the URL is sent to isitagentready.com; afdocs runs locally through npx)\n`);

// afdocs
const af = await afdocs(urlArg);
let afdocsScore = null;
if (af.error) {
  row("afdocs", `SKIP: ${af.error}`, String(target), "SKIP");
  console.log(`afdocs: skipped (${af.error}). Run it by hand:\n  ${af.command}`);
} else {
  const parsed = parseAfdocs(af.output ?? "");
  afdocsScore = parsed.score;
  if (afdocsScore !== null) {
    row("afdocs", `${afdocsScore}/100${parsed.grade ? ` ${parsed.grade}` : ""}`, String(target), afdocsScore >= target ? "PASS" : "BELOW");
    console.log(`afdocs: ${afdocsScore}/100`);
    for (const f of parsed.failed) console.log(`  ${f}`);
  } else {
    row("afdocs", "unparsed (see tail)", String(target), "UNKNOWN");
    console.log("afdocs: could not parse an overall score; tail of the output:");
    console.log((af.output ?? "").split("\n").slice(-15).join("\n"));
  }
}

// isitagentready
const isar = await isitagentready(urlArg);
let isarLevel = null;
if (isar.error || !isar.data) {
  row("isitagentready", isar.error ? `SKIP: ${isar.error}` : "SKIP: unparseable response", String(levelTarget), "SKIP");
  console.log(`isitagentready: skipped (${isar.error ?? "no data"})`);
} else {
  const found = findLevel(isar.data);
  const fails = collectFails(isar.data);
  if (found) {
    isarLevel = found.level;
    row("isitagentready", `Level ${found.level}${found.name ? ` (${found.name})` : ""}`, String(levelTarget),
      found.level >= levelTarget ? "PASS" : "BELOW");
    console.log(`isitagentready: Level ${found.level}${found.name ? ` ${found.name}` : ""}`);
  } else {
    row("isitagentready", "SKIP: no level in response", String(levelTarget), "SKIP");
    console.log("isitagentready: response carried no level");
  }
  if (fails.length) console.log(`  failing checks: ${fails.join(", ")}`);
}

// Mintlify Agent Score
if (mintlifySlug) {
  const mf = await mintlify(mintlifySlug);
  if (mf.error) {
    row("mintlify", `SKIP: ${mf.error}`, String(target), "SKIP");
    console.log(`mintlify: skipped (${mf.error})`);
  } else {
    const overall = parseScore(mf.text);
    // Failed checks are the ❌ lines; a component whose Status is fail is
    // also worth one line.
    const failing = mf.text.split("\n")
      .filter((l) => /❌/.test(l) || /\*\*Status:\*\*\s*fail/i.test(l))
      .map((l) => l.replace(/\*\*/g, "").trim())
      .slice(0, 15);
    if (overall !== null) {
      row("mintlify", `${overall}/100`, String(target), overall >= target ? "PASS" : "BELOW");
      console.log(`mintlify Agent Score: ${overall}/100`);
    } else {
      row("mintlify", "unparsed (raw markdown printed)", String(target), "UNKNOWN");
      console.log("mintlify: could not parse an overall score from the result markdown");
    }
    if (failing.length) console.log(`  failing checks:\n${failing.map((l) => `  ${l.trim()}`).join("\n")}`);
  }
} else {
  row("mintlify", "not scanned", "-", "SKIP");
  console.log(`Submit ${urlArg} at https://www.mintlify.com/score, then rerun with --mintlify-slug <slug> (results at https://www.mintlify.com/score/<slug>.md, a fresh scan takes about 5 minutes)`);
}

// Table
console.log("\nScorer           Result                        Target   Status");
for (const r of rows) {
  console.log(`${r.scorer.padEnd(16)} ${r.result.padEnd(29)} ${r.target.padEnd(8)} ${r.status}`);
}
process.exit(below() ? 1 : 0);