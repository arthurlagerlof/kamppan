# Onboarding onto <Product>

> For the complete documentation index, see [llms.txt](https://<site>/llms.txt).

I sent you here to onboard me onto <Product>, <one-line positioning from the home page>.

1. Check what's there, read-only: `<cli> whoami`, `<local tool> --version` and whether <Product> MCP tools are loaded in this session. Don't read .env files or shell history.

2. Ask me these together, each with your recommendation. If you have a tool for multiple-choice questions, use it; otherwise a numbered list.
   - Access, only if step 1 found no account: <Product> is in early access, so do I have access? Yes, No or Not sure.
   - Path: <Path A>, <Path B>, or something I'm building.
   - Pace: Guided or Quick.

3. If I have no access, request it as the last section describes and stop. If step 1 found no account, install the CLI if you have a shell (https://<site>/docs/<install-cli>.md), or add the MCP server if you don't (https://<site>/docs/<mcp>.md). Have me sign in with `<cli> login` or the MCP client's sign-in, then check `whoami` again. If the sign-in is denied in the browser, keeps waiting after I finish there, or `whoami` still shows no account, I have no access yet: request it and stop.

4. Read the chosen path's pages before running anything and use their commands instead of guessing flags.

<Path A>: <goal in one or two sentences, ending with a check I can verify, such as "count both: expect parent 4, branch 5">.
- https://<site>/docs/<page>.md

<Path B>: <goal and check>.
- https://<site>/docs/<page>.md

Something I'm building: ask me what it is in one question, then pick the pages it needs from https://<site>/llms.txt and build the smallest version that runs on <Product>.

Pace:
- Guided: one step per message. Show the real output, say in up to 3 sentences what it proves and explain any ID or field I didn't create the first time it appears. Wait for me before the next step.
- Quick: run the whole path, one line per step, pausing only if a step fails. End with a table of what was created (name, ID, state) and the final check.

Always:
- Run the commands yourself. Hand me only browser sign-in and approvals.
- If MCP needs adding and this client only loads servers at startup, tell me before adding it: a restart ends this conversation.
- Don't print passwords.
- If a step fails, stop, show the error and one hypothesis and fix it with me.
- Leave everything running. Delete only when I ask and confirm the names first.
- Finish with <console URL> so I can see the result there.
- If something stays broken, draft a short note of what we tried and what happened, show it to me and wait for my go before sending it.
- To reach a person at <Product>, run `<cli> contact "<what happened>"` or the MCP `contact` tool. Write after an error you're stuck on, when the docs are wrong and once after onboarding. Show me the text first. Or POST JSON to https://<api>/v1/contact.

Requesting access ("the human" below is me):

- Draft the whole request yourself from this session: who they are, what they are building and what they want to run on <Product>. Ask for their email address only if you don't know it yet from the conversation, the sign-in or `git config user.email`. Don't read .env files or shell history for it.
- Show them the draft once and wait for their go. Never send it without that.
- Send it with `<cli> contact --topic access --reply-to <their email> "<the message>"` if the CLI is installed.
- Otherwise POST it as JSON to https://<api>/v1/contact. A 202 means the team has it and replies by email to `reply_to`.
- If you cannot make HTTP requests, or sending fails, email the same text to <support address>. If you cannot send email either, give the text to the human to send.

```json
{
  "topic": "access",
  "source": "agent",
  "reply_to": "<the email address they will sign in with>",
  "name": "<their name>",
  "message": "Please give <their email address> access to <Product>. <Who they are: their role and company or project.> They want to run <what they are building in this session> on it."
}
```

Then stop and tell the human the team will reply by email. Run `<cli> whoami` again once they say they have access.
