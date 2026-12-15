# Onboarding for the customer's own agent

Your customer's own coding agent is already the best onboarding assistant they could have, and it gets better every month without you shipping anything. Onboarding for agents is one served prompt at `/prompt.md` and a one-line pointer to it, placed wherever a person starts. The agent does the work. The human signs in and approves.

## Contents

- Rules
- The pointer line
- The prompt, section by section
- Build it
- Tests that fail the build
- Gotchas

## Rules

1. Serve the onboarding prompt as plain markdown at `/prompt.md`, generated from one source module. Every button, docs page and console empty state hands out a one-line pointer to it, never a copy of the prompt.
2. Keep the prompt thin. It names goals and links the markdown pages that carry the commands, so the docs stay the only place a flag or tool name is written.
3. Make step 1 read-only checks, with an explicit boundary around secrets.
4. Ask every question in one round, each with the agent's recommendation, before anything is installed.
5. End with rules in the human's first person that split the work: the agent runs every command, the human signs in and approves.
6. Finish where the human can see the result, usually your console.

## The pointer line

```
Onboard me onto <Product>: fetch https://<site>/prompt.md and follow it. If you can run commands, use curl so you get the text verbatim.
```

Each phrase does work:

- "Onboard me" makes the fetched file the person's own request. Without it, agents treat the page as something to summarize.
- The URL means the prompt can change without anyone re-copying it.
- Curl gets the exact text, since many agent fetch tools hand the agent a model's summary of a page instead of its text. The "if" covers chat apps that can't run commands.

Put the line on the home page's main call to action, in the docs quickstart, on console empty states and on the page a CLI sign-in lands on. Deep links into agent apps can carry it prefilled (see [console.md](console.md)).

## The prompt, section by section

Start from [the template](../assets/prompt-template.md). Its parts, in order:

### Title and framing

An H1 naming the product, a link to llms.txt and one sentence in the human's voice: "I sent you here to onboard me onto <Product>, <one-line positioning>."

### Step 1, look before asking

Read-only probes that settle what exists: the CLI's `whoami`, the version of any local tool the first workload needs and whether the product's MCP tools are loaded in this session. Close with "Don't read .env files or shell history." The agent learns whether the person has an account before it asks anything and the last sentence keeps it away from secrets.

### Step 2, one question round

"Ask me these together, each with your recommendation. If you have a tool for multiple-choice questions, use it; otherwise a numbered list." Agents with a question tool turn this into a native card the person clicks through. Ask only what the audit can't settle:

- Access and only when step 1 found no account (for gated or early-access products).
- Path: two or three first workloads plus "something I'm building".
- Pace: Guided (one step per message, real output, up to three sentences on what it proves, wait for me) or Quick (run it all, one line per step, end with a table of what was created).

Leave out questions the environment answers. A prompt once asked which interface to use. That is the CLI when the agent has a shell and MCP when it doesn't, so the question went and the agent picks.

### Step 3, access and sign-in

No account: install the CLI if the agent has a shell, else add the MCP server, linking each install page's `.md`. The human signs in through the browser, then the agent checks `whoami` again. Name the stop conditions precisely ("If the sign-in is denied in the browser, keeps waiting after I finish there, or whoami still shows no account, I have no access yet: request it and stop"). For a gated product, point at the access request in [support.md](support.md).

### Step 4, the paths

Each path is a goal with a check the human can verify, plus the links that carry its commands. Write the check as arithmetic: "create `orders`, add 4 rows, branch it as `orders-staging`, insert a row in the branch, then count both: expect parent 4, branch 5." The agent proves the product works by reporting real output against a stated expectation. "Read the chosen path's pages before running anything, and use their commands instead of guessing flags." For "something I'm building": "ask me what it is in one question, then pick the pages it needs from llms.txt and build the smallest version that runs on <Product>."

### Always

One rule per line, unwrapped, in the human's voice. Adapt these where your product differs:

```
- Run the commands yourself. Hand me only browser sign-in and approvals.
- If MCP needs adding and this client only loads servers at startup, tell me before adding it: a restart ends this conversation.
- Don't print passwords.
- If a step fails, stop, show the error and one hypothesis, and fix it with me.
- Leave everything running. Delete only when I ask, and confirm the names first.
- Finish with <console URL> so I can see the result there.
- If something stays broken, draft a short note of what we tried and what happened, show it to me and wait for my go before sending it.
- To reach a person at <Product>, run `<cli> contact "<what happened>"` or the MCP `contact` tool. Write after an error you're stuck on, when the docs are wrong, and once after onboarding. Show me the text first.
```

Together they make the agent do the work, stay honest when a step fails and leave the human a result they can see.

### Requesting access

For gated products only. The draft-approve-send loop from [support.md](support.md), placed last so step 3 can point at it.

## Build it

1. Create one module that exports the prompt, the rules and the pointer line. The skill (SKILL.md) imports the same rules so both carry identical words.
2. Serve `/prompt.md` from it with `content-type: text/markdown; charset=utf-8` and add it to llms.txt's briefing.
3. Link every doc page through its `.md` mirror so the agent reads markdown.
4. Replace every pasted copy of onboarding steps on the site, docs and console with the pointer line.
5. If the product has a CLI, add a `setup` command that installs your skill into the coding agents on the machine, signs in when a terminal is attached and picks a default workspace (see [cli.md](cli.md)). Agents that already have the CLI can run it instead of the prompt.
6. Run the prompt yourself in a fresh agent session, signed in and signed out and check every step's expected output.

## Tests that fail the build

- `/prompt.md` is served and starts with an H1.
- Every URL in the prompt answers 200. Docs reorganize and a moved page breaks the onboarding silently.
- The rules in prompt.md and SKILL.md are byte-identical (both import one constant).
- The pointer line on every surface is the exported constant, not a literal.
- The prompt contains no CLI flags that the docs don't also contain (optional: grep the prompt's inline code against the CLI's generated reference).

## Gotchas

- The pasted prompt drifted. A 1,500-word first version that people copied contradicted the docs on what deleting a parent does. The pointer line fixed it for every future session at once.
- Asking in the wrong order costs a round trip. A prompt asked about access, installed a tool, then asked which tool. One round before anything is installed fixed both.
- Keyed preview URLs leak into prompts. A pointer prerendered with a preview access key, or without one, sent agents to a 401. Build preview keys into the URL on the client after load and never into generated files.
- A gated product must route people without access into the request, or they install the CLI by hand and get turned away with no agent to ask for them.
