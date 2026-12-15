# A CLI an agent can run alone

An agent's shell is a different caller from a human's terminal. It has no TTY, it hands the command a stdin that may never close and it acts on the first document a command prints. A CLI that holds these rules can be run by an agent alone, with a human watching nowhere.

## Contents

- Rules
- Build it
- Formats
- Tests that fail the build
- Gotchas

## Rules

1. **`--json` on every command.** Under `--json`, stdout carries exactly one JSON document per invocation and nothing else. On failure stdout is empty and the last line of stderr is a one-line JSON error document. Human diagnostics never contaminate machine output.

2. **One funnel for output.** Every command prints results through a single output function. Human renderers are never called under `--json` (an assert in debug builds, a silent return in release), so a leaked human line cannot break the document.

3. **Streaming is NDJSON.** A following command is the one exception to one document. `logs --follow` prints NDJSON, one record per line, each as the API sent it.

4. **Exit codes are a closed contract.** Define a small enum of failure classes, not raw HTTP statuses and map every transport and API outcome onto it. Agents branch on the exit code alone.

5. **The numbers never move.** A new failure mode joins an existing class and existing exit numbers keep their meaning forever. A command that relays a remote command (`exec`, `shell`) exits with the remote status or 128+signal and says so in its help, so a script reads the remote result directly.

6. **Help lists every class.** A test that matches exhaustively over every enum variant panics until the rendered `--help` lists each one, so a new class added without a help entry fails to compile there.

7. **The error document has a fixed shape.** `code`, `message`, `details`, `exit_code`, plus `status` when an HTTP status exists, `remedy` when there is an actionable way out and `report` when the failure is the team's to look at. Each field appears only when it has something true to say.

8. **`remedy` is the machine twin of the human hint.** It comes from the same table the human hint uses, keyed on the caller. A terminal gets the sign-in command; a caller with no terminal gets the env vars ("Set `ACME_TOKEN` to a bearer token, or `ACME_KEY_FILE` to a private key file"). No remedy beats a wrong one, so the field is absent when there is no way out.

9. **`report` appears only when the failure is the team's.** It carries a ready `acme contact --topic issue "..."` command with the topic set and the message left for the agent. It appears for failures the caller cannot fix on its side (the server does not support the command, or any error carrying a request id) and never for a remote command's own failure.

10. **Partial results keep the work.** When a command did its work and a later request failed, the error document adds `partial: true`, `recovery` (the command that finishes it) and `result` (what it produced). The exit status stays the source's. Without it the agent's obvious move is to re-run the create and make a second resource.

11. **Derive interactivity once, per invocation.** One policy comes from `--json` and the terminal status of stdin and stderr. `--json` or no terminal disables prompts and browser sign-in. Commands ask the policy; they never decide interactivity ad hoc.

12. **`--yes` belongs to one command.** It approves that one documented destructive confirmation and nothing else and it is never global. A free-input question is never approved by `--yes`; it is asked only when prompts are allowed.

13. **Refuse before any request.** A command that needs a terminal or a browser refuses up front with exit 7 and the exact remedy naming the automation path (for an interactive shell: the exact flag to use instead). Nothing leaves the process.

14. **Skip a silent socket on stdin.** Agent shells, Claude Code's Bash tool among them, hand commands a socket stdin that never writes and never closes. Skip a socket stdin that sends nothing for 500 ms and cap buffered piped stdin (1 MiB, usage error above that). Real piped input is still read.

15. **Env vars are product-prefixed with one job each.** `ACME_TOKEN`, `ACME_KEY_FILE`, `ACME_WORKSPACE` and so on. Resolution order: flag beats env, env beats project file, project file beats user config. An invalid credential is a refusal, never a silent fallback to the next source.

16. **Ship a config command with provenance.** It shows where every resolved value came from, reports credentials as present or absent by kind and never by value and exits 0 with no credential. An agent's first run needs to see the resolution chain, not guess it.

17. **Generate help and docs from the parser's spec.** One grammar definition is both the parser and the machine-readable spec. Generated reference pages are committed and CI fails when they drift. `--json --version` prints `{"version": "..."}`.

18. **Retries live in code with a fixed budget.** 10 s per attempt, one shared 50-second budget across credential refresh and request retries, delays 250 ms, 500 ms, 1 s. The budget stays inside the API's idempotency replay window, so a timed-out call that replays is a replay, not a duplicate.

19. **Never blindly replay an unanswered mutation.** Read the resource or follow the operation to learn what happened. A command that relays a remote command is never relaunched after possible dispatch.

20. **One setup command from fresh install to ready.** Steps are no-ops when already done and the step needing no credential runs first. It installs the product's skill into the coding agents found on the machine (`~/.claude`, `~/.cursor`, `~/.gemini`, `~/.codex`), names each directory it writes in its output and takes a flag to skip the step. It installs from the site's well-known skills index, verifies the bytes against the index's digest and follows https-only redirects. It signs in only with a terminal; without one it reports who must sign in and exits 8 with a partial result.

## Build it

1. Define the exit-code enum and one mapping function from every status and transport outcome onto it.
2. Build one output funnel and one error-document serializer. Every command prints through them, under `--json` and without.
3. Derive the policy once from the global flags and the terminal status of stdin and stderr.
4. Add stdin detection: skip a silent socket after 500 ms, cap buffered piped input.
5. Add the config command with provenance and the setup command with its skill install.
6. Generate reference docs from the spec and fail CI on drift.
7. Run `node scripts/check-cli.mjs <binary>` against the built binary and fix what it flags.

## Formats

Exit codes, one per class of failure, with or without `--json`:

| Exit | Class | Maps from |
| --- | --- | --- |
| 0 | ok | success |
| 1 | error | a failed operation or an unexpected response |
| 2 | unauthorized | 401: sign in again |
| 3 | not found | 404: absent, or outside the caller's access (byte-identical by design) |
| 4 | forbidden | 403: the role does not allow it |
| 5 | conflict | 409: reconcile state, do not retry blindly |
| 6 | retryable | 423/429, other 5xx, or no response at all |
| 7 | client error | 400/422 or bad flags: fix the request |
| 8 | state | no credential or configuration, before any request |

Error document fields:

```
error.code        always, a stable machine code ("state", "usage", "forbidden", ...)
error.message     always, one human sentence; the cause only, no guidance
error.details     always, may be an empty object
error.exit_code   always, the class from the table
error.status      only when an HTTP status exists
error.remedy      only when there is an actionable way out, keyed on the caller
error.report      only when the failure is the team's to look at
```

A captured failure with no credential, exit 8:

```json
{"error":{"code":"state","details":{},"exit_code":8,"message":"Not logged in to https://api.example.com","remedy":"Set ACME_TOKEN to a bearer token, or ACME_KEY_FILE to a private key file"}}
```

A failure the caller cannot fix carries the ready report command:

```json
{"error":{"code":"forbidden","message":"...","details":{"permission":"list"},"exit_code":4,"status":403,"remedy":"Ask a workspace admin to grant the required access.","report":"acme contact --topic issue \"<what you ran, what happened and what you expected>\""}}
```

The setup result, printed through the partial-result contract so the skill step is always reported done before the handoff:

```json
{"setup":{"ready":false,"sign_in":"needed","skill":{"claude-code":"installed"},"skill_url":"https://...","workspace":null}}
```

## Tests that fail the build

- An exhaustive match over every exit class panics until `--help` lists each one; a new class fails to compile there.
- Under `--json` every command prints exactly one JSON document on stdout; on failure stdout is empty and the last stderr line parses as an error document with `code` and `message`.
- The policy table test: `--json` with a TTY still refuses prompts, because a script asked for machine output.
- The remedy keys on the caller: a terminal gets the sign-in command, no terminal gets env vars.
- `report` appears only for failures the caller cannot fix; a remote command's own failure offers no report.
- A silent socket stdin is skipped after 500 ms; real piped input is still read; buffered stdin above the cap is a usage error.
- CI fails when the committed reference pages differ from the generated ones.

## Gotchas

- **The 123-second hang.** An exec command that reads a silent socket stdin to EOF hangs until the calling tool times out, 123 s in one measured run. Telling the agent about the `-n` flag is not a fix; detect the fd shape in the tool.
- **The canned sign-in guidance.** Canned no-credential guidance that says "run `acme login`" hands an agent a command that needs a terminal it doesn't have, and no structured next action with it. The remedy must key on the caller, not on a message.
- **The skill download redirect.** Setup originally fetched the skill through a client that followed any redirect, so an index redirected to plain http could swap the skill and its digest together. The download client follows https-only redirects and the fetch happens after agent detection so a failed download cannot stand between the human and sign-in.
- **Usage errors keep the help page out.** A bare invocation under `--json` ends stderr with the error document (code `usage`, exit 7) and `remedy` points at `acme --help`; the help page itself stays out of the document.
