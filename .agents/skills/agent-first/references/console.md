# Console: the human's view of the agent's work

The human watches your console while their agent works through the CLI or MCP. Every change the agent's commands make should appear without a refresh and every resource page should hand the human a ready prompt their coding agent can run.

## Contents

- Rules
- Build it
- Formats
- Tests that fail the build
- Gotchas

## Rules

Sync engine.

1. **Let a sync engine keep the console live.** Changes made through the CLI, MCP or API appear in the console without a refresh. Zero by Rocicorp, ElectricSQL or any logical-replication sync works the same way. The console never polls the API for state.

2. **One database, one publication.** Every write path lands in the database your sync engine replicates. Replicate an explicit column list, so credentials and other internal columns never reach the client cache. Secret values never rest in the replicated database at all.

3. **Mirror permissions and filter every query.** Mirror the permission store into the replicated tables and filter every query by user, so row-level visibility is enforced in queries and not in the client. A stale permission mirror answers forbidden until it is fresh again.

4. **Console writes replay through the public API.** Every write from the console replays through the public API as the caller, so the API handler stays the only writer. The replayed call carries the caller's credential and an idempotency key derived from the client mutation id, so the same work never runs twice across retries. Run the replay outside the sync transaction.

5. **One client per session that never gives up.** Create the sync client once and let it survive reconnects, token expiry and backend restarts. Retries double from 1 s to 30 s and an expired token resumes with the renewed session without a toast.

6. **Skeletons before live, a notice after a drop.** Every query reads "not loaded yet" until the client exists and each component shows its usual loading state. After the first connection, a drop is a persistent "Syncing…" toast and never a blank page. A start failure or a first connection over 10 s raises the toast too.

Copy prompt hand-offs.

7. **Build every prompt in one module.** One module owns the shared preamble (the install line, the sign-in check, the docs pointer) and each builder adds only that resource's genuinely specific facts. Prompts never restate commands the docs own.

8. **The docs pointer is conditional.** It appears only when a docs URL is configured for the deployment, so a prompt never tells an agent to consult docs it cannot cite.

9. **The access probe is a real runnable command.** Bake in the resource name so failure surfaces before the task starts and the agent imitates an example rather than filling a template.

10. **Never print secrets.** Mask the password segment on screen with a run of bullet characters while the copied value stays real. When the platform does not track the password, the prompt tells the agent to ask for it and pass it out of band, never in the URI.

11. **Deep links copy first, then open.** Write the prompt to the clipboard before opening the agent app, because some clients do not honor prefill. When the clipboard is blocked the link still carries the prompt. A prompt that holds a credential, such as a database URI with its password, goes to the clipboard only and never into a link, because links end up in browser history and logs.

12. **Offer the hand-off where the user has nothing yet.** Empty states and the CLI sign-in landing carry the same onboarding pointer as resource pages. Phrase it as the user's own request: "Onboard me onto X: fetch <prompt URL> and follow it."

13. **The contact dialog defaults to the agent path.** "Let my agent handle it" is the default tab and the endpoint is printed in plain text in the DOM for an agent reading the page.

14. **Tests pin the anti-patterns.** No `<placeholder>` text in a prompt, no raw resource ids (name the resource the way the CLI does) and every prompt ends on the task.

## Build it

1. Pick a sync engine and point it at the one database every write path lands in.
2. Define the publication with its explicit column list and mirror the permission tables.
3. Replay console writes through the public API with an idempotency key derived from the client mutation id.
4. Build one sync-client provider that never gives up, with skeletons before live and a "Syncing…" toast after a drop.
5. Build the prompt module with its conditional docs pointer and real access probes.
6. Wire deep links that copy first and open second and offer the onboarding pointer on empty states.
7. Add the anti-pattern tests for every prompt.

## Formats

The shared preamble, stated once:

```
Use the acme CLI. If it is missing, install it with `curl -fsSL https://get.example.com | sh`.
Check sign-in with `acme whoami`; if a login is needed, run `acme login` and ask me to complete it.
The docs are at <docs URL>; read them if you need more about the CLI.
```

The access probe, with the resource name baked in:

```
Confirm access by running:
acme get my-app --workspace default
```

The database prompt, real text:

```
Connect to this Postgres database over TLS. Confirm the connection works by
running select version(), then do what I ask. Never print the password back
to me. The connection URI is postgresql://...
```

Masked display, real copy: the screen shows `postgres://user:••••••••@host` while the clipboard carries the real URI.

Deep links, copy first then open:

| Agent | Link |
| --- | --- |
| Claude | `claude://code/new?q=<prompt>` |
| Cursor | `cursor://anysphere.cursor-deeplink/prompt?text=<prompt>` |
| Codex | `https://chatgpt.com/codex?prompt=<prompt>` |
| Gemini | `https://gemini.google.com/app?q=<prompt>` |

```ts
async function openInAgent(agent, prompt, { hasSecret = false } = {}) {
  try { await navigator.clipboard.writeText(prompt); } catch { if (hasSecret) return; /* else the link carries it */ }
  window.open(agent.href(hasSecret ? "" : prompt), "_blank", "noopener,noreferrer");
}
```

Sync client behavior: retries double from 1 s to 30 s; `needs-auth` resumes at once with the renewed session and no toast; a start failure or a first connection over 10 s raises the "Syncing…" toast.

## Tests that fail the build

- The publication column list contains no credential, secret or idempotency-response column.
- No deep link carries a prompt that holds a credential.
- Every sync query filters by user; a query from a stale permission mirror answers forbidden.
- Two retries of one console mutation share one idempotency key derived from the client mutation id.
- The sync client reconnects after a backend restart and an expired token resumes without a toast.
- Every prompt test asserts: no `<placeholder>`, no raw resource id, ends on the task.
- The docs pointer line appears only when a docs URL is configured.

## Gotchas

- **The engine does not notice `ALTER PUBLICATION`.** Hash the replicated columns and roll the cache when the hash changes, because a publication-shape change would otherwise ship silently.
- **Replays run outside the transaction.** Ten concurrent pushes inside one transaction would hang the API; the transaction records the result and the handler runs after it.
- **Vendored copies drift.** When the site and console live in separate repos, shared components get copied across repos and drift. Ship shared UI as a package or keep both in one repo.
