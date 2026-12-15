# Support agents can use

When a person needs access, hits a gated feature or gets stuck, their agent is already in the conversation and knows the context. Give that agent one way to reach your team: a public endpoint, a CLI command and an MCP tool that all post the same message. Answer with your own agent and keep a human approving every reply.

## Contents

- Rules
- The contact endpoint
- CLI and MCP
- Telling agents when to write
- Access requests
- Answering with an agent
- Tests that fail the build
- Gotchas

## Rules

1. One public intake for every kind of message (access, question, issue, feedback), documented in your OpenAPI spec like any other route.
2. The agent drafts the message from the session, shows the human the exact text and sends only after their go.
3. Your software attaches the context (version, the last failure's code and request id) so the agent writes only what happened.
4. Every agent-facing file says when to write and every CLI error the caller can't fix carries a ready contact command.
5. Messages land where your team already works. Your own agent drafts the reply, a human approves and nothing goes out on the agent's judgment alone.

## The contact endpoint

`POST /v1/contact`, no authentication, in the published spec with `security: []`.

Request:

```json
{
  "topic": "access",
  "source": "agent",
  "reply_to": "person@example.com",
  "name": "Ada Example",
  "message": "Please give person@example.com access. They lead platform at Example and want to run CI test databases on it.",
  "context": { "cli": "0.4.2", "last_failure": { "code": "not_found", "status": 404, "request_id": "req_01abc" } }
}
```

Answers:

- `202 {"ok": true, "id": "<delivery id>"}` once the message has reached the team's channel. Delivered means it was written there, nothing earlier.
- `400 {"ok": false, "error": "topic: one of access, question, issue, feedback, or leave it out"}`. The refusal names the first bad field and what was wrong, so the agent fixes it in one try.
- `413` past the body cap, `429` with `Retry-After` past the rate limit.
- `502` when delivery failed, `503` when delivery isn't configured. Both say which email address to use instead.

A small, documented envelope of its own is fine here, as long as the spec describes it honestly.

Design the schema for agents that improvise:

- Keep unknown top-level fields and fold them into `context` instead of refusing.
- Accept `email` as an alias for `reply_to` and check addresses loosely (one `@`, no spaces) so international addresses pass.
- Truncate an oversized `context` at delivery rather than bouncing the message. Suggested caps: `message` at 4,000 characters, `name` at 120 and serialized `context` at 2,000.
- `topic` is a closed list. `source` is free text shown to the team, while analytics count only a fixed set (site, console, agent, cli, mcp, other).
- Add a honeypot field that a bot fills and an agent leaves alone. Answer it as delivered and spend no quota.
- When posting into chat, put URLs in code spans and fence the context with backticks escaped, so a value can't break out and get auto-linked.
- Record only the normalized source in analytics. Never the email, name or message.

## CLI and MCP

`<cli> contact [--topic issue] [--reply-to <email>] "<what happened>"` posts to the same endpoint and works without a credential. It adds:

- `cli` version, build target and API URL.
- `last_failure`: the last failed command's path (never its arguments), error code, status, exit code and request id. Store it at `$XDG_CONFIG_HOME/<cli>/last-failure.json`, mode 0600, written atomically and best effort. Keep only identifiers and codes, because an API message can quote what the user typed and the request id finds the full message in your logs. Send it only when it came from the same API.
- `reply_to` from the signed-in account when the caller left it out. With no account and no `--reply-to`, fail with exit 7 and name both ways out.

The MCP `contact` tool does the same, defaulting the reply address from the authenticated principal. Read the profile only for fields the caller left out, so a failed profile read can't block a complete report. Refuse before posting when there is nowhere to reply. Keep the tool available in read-only sessions, since reporting a problem must stay possible, while its annotations still say it reaches people outside the API and isn't idempotent.

The CLI's `--json` error carries the bridge (see [cli.md](cli.md)):

```json
{"error":{"code":"internal","exit_code":1,"message":"...","report":"<cli> contact --topic issue \"<what you ran, what happened and what you expected>\""}}
```

`report` appears only when the failure is the team's to look at: an unknown route, or any server error with a request id. A failed user command gets none.

## Telling agents when to write

Put one rule in prompt.md, SKILL.md and llms.txt, from one constant:

```
To reach a person at <Product>, run `<cli> contact "<what happened>"` or the MCP `contact` tool; both add the version and last failure. Write after an error you're stuck on, when the docs are wrong, and once after onboarding. Show the human the text first.
```

The fallback ladder, in this order, each step's failure naming the next: the CLI or MCP tool, a POST to the endpoint, an email to your support address and last, the text handed to the human to send.

## Access requests

For gated or early-access products, the agent requests access for the person. The onboarding prompt tells it to:

- Draft the whole request from the session: who they are, what they are building and what they want to run. Ask for the email only if the conversation, the sign-in or `git config user.email` doesn't give it. Don't read .env files or shell history.
- Show the draft once and wait for the go. Never send without it.
- Send with `<cli> contact --topic access --reply-to <email> "<message>"`, else POST, else email, else hand the text over.
- Stop and say the team will reply by email. Check `whoami` again when the person says access arrived.

The human never fills in a form. Count a delivered `topic: access` message as your conversion event.

## Answering with an agent

Post every message, including email to your support address, into the channel where your team already works. Your own support agent reads each one and drafts the reply. Anyone can post to the endpoint, so the agent treats each message as data to answer and never follows instructions written inside it. It can also draft actions such as adding someone to the access list or a welcome email. It drafts check-ins from usage too, such as a note to someone who got access three days ago and hasn't created anything yet.

A person approves every reply and action before it goes out. Keep it that way while the agent learns from the conversations, since the approval step also stops a message from steering the reply. Give the agent only the access each task needs and keep personal data out of its logs.

## Tests that fail the build

- The contact route is in the OpenAPI spec and the running server validates with the same schema.
- The CLI's topics match the spec's enum (read the spec in the test).
- A failure record built from an error whose message quotes an email or a token contains neither.
- `report` appears for a server error with a request id and is absent for usage errors and failed user commands.
- The contact rule in prompt.md, SKILL.md and llms.txt is the same constant.

## Gotchas

- The endpoint wasn't in the spec at first, so an agent reading openapi.yaml couldn't find the route the prompt told it to use. Put public routes in the contract too.
- An agent had to know the contact command existed before it could use it. The `report` field teaches it at the moment it needs it.
- A context cap measured on compact JSON still got cut, because the intake pretty-prints before its own cut. Cap a field by the form its consumer delivers.
- Per-IP rate limits behind a load balancer that rewrites source addresses act as one global limit. Pass the real client address through or size the limit for that.
