# API and MCP: one contract, two surfaces

An agent reads your OpenAPI spec and your MCP tool list before it acts. Both surfaces must carry the same contract, so an agent that learns one learns both and neither can drift silently.

## Contents

- Rules
- Build it
- Formats
- Tests that fail the build
- Gotchas

## Rules

API.

1. **One error envelope.** Every failure answers `{error: {code, message, details, documentation_url}}`. `code` is a closed server-side vocabulary: open on the wire so clients meet new codes, closed in the server so a code never means two things.

2. **Codes name the failed action.** `creation_failed`, `sleep_failed`, `credentials_read_failed`, never the layer that threw. One source generates both the public error-code page and every error's `documentation_url` and the page tells the caller when retrying helps.

3. **Statuses carry their meaning.** A 401 carries `WWW-Authenticate: Bearer error="invalid_token", error_description="<reason>"`. A failed permission check is HTTP 500, never 403, because a broken permission check must not look like a denial. A 503 carries `Retry-After` and `details.retryable`.

4. **Hidden is missing.** A resource the caller cannot see answers byte-identically to one that does not exist. No existence oracle and repeating will not change the answer.

5. **`Idempotency-Key` required on non-idempotent writes.** A missing key is 400 `validation_failed`. The server reserves the key before any side effect. Same key and same input replays the recorded status and body, including recorded failures. Changed input under the same key is 409 `idempotency_conflict`.

6. **A duplicate still in flight is pending, never done.** Poll the original briefly (every 250 ms up to 10 s), then answer 409 with `details.reason: "request_pending"` and `Retry-After: 1`. With no recorded result, say `outcome_unknown`. Exclude secret values from the request hash so rotating a secret still replays, and publish the replay window in the spec (`x-idempotency: replay_window_seconds: 120`).

7. **Long work is an operation.** Async requests answer 202 with `operations[]` in the envelope and clients poll `GET /v1/operations/{id}`. A conflicting action refuses with 423 naming the operation to poll: "Operation {op} ({type}) is still running on {kind} {id}. Poll GET /v1/operations/{op} until it finishes, then retry."

8. **The spec owns the wire types.** openapi.yaml is the source; every client regenerates from it and a missing field or route is a contract change plus regeneration, never a handwritten type. Every route is in the spec, including public ones like the contact intake (`security: []`). `operationId` on every operation.

9. **RFC 9728 on the 401.** `WWW-Authenticate` carries `resource_metadata="<origin>/.well-known/oauth-protected-resource/<path>"` and the served document names the authorization server. First-time clients register through dynamic client registration. Auth fails closed: a token problem is 401, an unreachable identity provider is 5xx, never a pass.

MCP.

10. **One tool per route.** Named `snake_case(operationId)`, inputs mirror the contract's request schemas field for field and a test fails when a tool and the contract drift. Ship the serializable catalog as a committed file and drift-test it against source. Task-shaped exceptions are deliberate and rare, used only where a route-shaped catalog would make the agent reinvent lookups.

11. **Annotations are structural.** Require them in the type system for every non-read-only tool and default every omitted field to the dangerous case, so a new tool can never be silently marked safe.

```ts
type ToolHints =
  | { readOnlyHint: true; openWorldHint: boolean }
  | { readOnlyHint: false; destructiveHint: boolean; idempotentHint: boolean; openWorldHint: boolean };
```

12. **Descriptions carry the consent and the retries.** A destructive tool's description says "ask the user". The description is the prompt, so it states preconditions, when not to call and what to do after `accepted` (do not call the tool again, follow the operation).

13. **Every tool advertises an `outputSchema`.** Results are pretty JSON text plus `structuredContent` matching the schema, so text-only and structured clients read the same result.

14. **Budget `tools/list`.** It is prompt text a client loads before the agent does anything. Measure the rendered list exactly as sent and fail the build over budget. A genuinely larger surface earns a bigger list only when the documented figure and the test move in the same change. Keep the output schemas and trim the prose; point long semantics at docs that already own them.

15. **`wait` with bounded polling.** A tool whose route answers with an operation takes `wait` (default true) and polls immediately, then 1 s, 2 s, then every 3 s, bounded by a call budget under the client timeout (about 45 s under a 60 s SDK timeout). Outcomes are exhaustive: `completed` re-reads the resource by id, `failed` shapes an isError result from the operation's error and `accepted` names the operation id in `next_steps` and says not to call the tool again. An unanswered mutation returns its timeout error; unknown is never guessed and only a successful response carrying an operation can be `accepted`.

16. **Idempotency keys are internal.** Generated server-side, one per action, retries reuse the key and no tool takes a user-supplied key, because a user-supplied key is a key the agent can reuse to replay or collide. A create tool called again starts a new intent with a fresh key; follow the returned operation instead.

17. **Grants only narrow.** Read-only, category filter and workspace pin are set in the server URL the client is configured with and the model never sees or changes them. Surface restrictions to the model with notice blocks on every remaining tool description and in the whoami output. A grant decides what the session sees; the API decides on every call whether a call is allowed.

18. **No meta-tools, no dynamic growth.** The catalog is constant per grant, which keeps it a cacheable prompt prefix and keeps per-tool permissions and annotations meaningful.

19. **Rewrite errors into tool names.** A recovery hint naming a REST route the agent cannot call becomes the tool that answers it (`GET /v1/secrets?workspace=...` reads `list_secrets (workspace ...)`); unknown routes pass through as the API wrote them.

20. **Bound exec output.** 64 KiB per stream, no split characters, `truncated` flags and the same envelope in text form so text-only clients read `error.details`.

21. **Mount MCP inside the API.** The server is a library the API mounts, handed the API's own request as the client fetch, so every tool call runs the API's own authentication, permission checks and validation in-process. One implementation and no second path to the store.

## Build it

1. Write openapi.yaml first and generate every client's wire types from it.
2. Implement the error envelope and the code table; generate the public error-code page from the same table.
3. Implement the idempotency store: reserve, replay (including failures), conflict, pending.
4. Add operations for long work and put `operations[]` in every resource envelope.
5. Build the MCP tool catalog from the contract and add the drift test.
6. Mount the MCP handler inside the API process.
7. Add `wait`, internal keys, grants and notices.
8. Add the tool-text budget test and measure the rendered `tools/list`.

## Formats

Error envelope:

```json
{"error":{"code":"not_found","message":"...","details":{},"documentation_url":"https://.../docs/reference/errors#not_found"}}
```

Idempotency behavior:

| Situation | Answer |
| --- | --- |
| Missing key on a non-idempotent write | 400 `validation_failed` |
| Same key, same input | replay the recorded status and body, including failures |
| Same key, different input | 409 `idempotency_conflict`, "Use a new key for a new request." |
| Duplicate still in flight, after 10 s of 250 ms polls | 409, `details.reason: "request_pending"`, `Retry-After: 1` |
| In-flight duplicate with no recorded result | `details.reason: "outcome_unknown"` |

Operation flow:

```
POST /v1/computers            -> 202 {"computer": {...}, "operations": ["op_01..."]}
GET  /v1/operations/op_01... -> 200 {"operation": {"state": "succeeded", ...}}
POST while op_01 runs        -> 423 operation_in_progress, names op_01 to poll
```

Wait outcomes on an MCP tool:

| Operation state | Answer |
| --- | --- |
| finished | resource re-read by id, `outcome: "completed"` |
| failed | isError result shaped like the API envelope, from the operation's error |
| still running, or `wait: false` | the row as last seen, `outcome: "accepted"`, `next_steps` naming the operation id and saying not to call the tool again |

Grant URL parameters, set by the operator:

```
https://api.example.com/mcp?readonly=true      # drops every write
https://api.example.com/mcp?category=computers # repeatable; unknown categories -> 400
https://api.example.com/mcp?workspace=<id>     # confines the session to one workspace
```

## Tests that fail the build

- A tool and the contract drift apart: inputs, names and routes match field for field.
- The committed catalog JSON differs from the source definitions.
- The rendered `tools/list` exceeds the character budget, or any tool lacks an `outputSchema`.
- A destructive tool's description does not say "ask the user".
- A replayed failure returns the recorded error; changed input under a used key is 409; a pending duplicate is 409 `request_pending` with `Retry-After`.
- A 401 carries `WWW-Authenticate` with `resource_metadata` and the metadata document is served.
- A hidden resource answers byte-identically to a missing one.
- The 423 message names a concrete operation id to poll.

## Gotchas

- **The metadata must name the lane, not the origin.** The protected-resource document's `resource` must name what the client connects to. Serving it at the API root would swallow `/v1` and `/.well-known`, so the MCP lane needs its own path and a root path is refused at boot.
- **Measure before deleting schema.** Dropping `outputSchema` from `tools/list` saves about 83k characters on one measured server, but it changed nothing in Claude Code, which defers MCP tools, so the first turn was the same size either way. Trim prose, keep the machine-readable contract and measure the saving in the actual client.
- **Wait where the work happens.** Let the API wait on lifecycle operations and replay recorded responses, instead of absorbing 423s in the MCP layer. The tool then shows the operation to the agent.
- **The API wait can outlive the call.** The API may wait up to 120 s for the engine, longer than a client holds a call and an in-process request is not interrupted by an aborted signal. Race the API wait against the call budget so a slow operation answers `accepted` instead of dying mid-call.
