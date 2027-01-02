# Providers, part two: accounts, every computer, and proof of who answered

## Four things in every record

|          | Example                             | Where it stands                                         |
| -------- | ----------------------------------- | ------------------------------------------------------- |
| Harness  | OpenCode                            | the agent of a chat, worker, bot or Team choice, as now |
| Account  | `routerplus--k7f3q2`                | the part before the first slash of the model            |
| Provider | RouterPlus                          | follows from the account                                |
| Model    | `deepseek/deepseek-v4.1-flash-1214` | the rest, exactly as the provider spells it             |

The account is the provider id OpenCode sees. So everything that already names a model (chat options,
workers, bots, Team, usage) also names the account, and nothing old is rewritten or counted twice.
`relace` and `vercel-token-pass` are the first accounts of those providers and keep their saved key.
Later accounts get a mark of six characters. The name you give is kept beside the key and stays
after the key is removed, so old use keeps its name.

`routerplus` without a mark stays the setup you made in OpenCode. Bloom never touches it; an
account of Bloom stands beside it.

## The four providers

|                   | Exact id                               | Says who answered                                                    | Free check                                                               | Cost                             |
| ----------------- | -------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------ | -------------------------------- |
| Relace            | `deepseek-ai/DeepSeek-V4.1-Flash-1214` | only `model` in the answer; undocumented whether that is an echo     | usage page of the key, also says what is left                            | from the price list, an estimate |
| Vercel Token Pass | `deepseek/deepseek-v4.1-flash-1214`    | yes: provider and model in the routing details                       | credits page; a key made only for the pass may not be allowed to read it | reported                         |
| RouterPlus        | `deepseek/deepseek-v4.1-flash-1214`    | yes, in headers; `model` in the answer is an echo and does not count | key page, with limit and rest                                            | reported                         |
| Fireworks Nexus   | `deepseek-v4p1-flash-1214`             | `model` in the answer, documented as the model used                  | key check and model list                                                 | from the price list, an estimate |

**Fireworks.** A Nexus plan works straight from OpenCode with a key; its own program is not needed.
The account the key was made in decides what pays: one from nexus.fireworks.ai is paid by the plan,
one from the ordinary platform by credits. Both start with `fw_` and no answer says which of the two
it was. So Bloom links to the Nexus key page and says this, but cannot prove it. A used-up plan
answers 402. Going on with credits after that is not documented.

## The relay: chosen

**Reading it from OpenCode.** No new part, and a chat survives a restart of Bloom. But OpenCode drops
the headers and routing details, so RouterPlus and Vercel could never be confirmed. The agent holds
the key. A title or a helper agent is only kept right by settings.

**A relay in Bloom's own server.** OpenCode talks to 127.0.0.1 and Bloom adds the key. It costs one
more stop (under a few milliseconds), a piece of code through which every answer streams, and this:
**a chat on these four does not work on while Bloom restarts.** It goes on with your next message.
Chats on other providers keep running as now.

The relay is chosen, because it is the only way to read what really answered and the only one in
which the agent never has the key.

- It listens only on 127.0.0.1, on a port the system picks.
- Each start of OpenCode gets a random token for one account. It lives in memory only and ends with
  that OpenCode. Another program of the same user could read it from the agent's memory, but it only
  opens this one model on this one account, and only while the chat runs. It is never the key.
- Only the chat call and the model list exist, only the exact model passes, and Bloom writes the
  routing itself. Fields that could name other models or providers are refused.
- Answers stream through. When the agent stops, the request at the provider stops too.
- "Different" cuts the answer off and closes that start: nothing more is sent.

Three outcomes per request: **confirmed** (the provider said so), **not reported**, **different**.
What Bloom asked for never counts as proof. Records hold address, account, ids, outcome, counts and
cost. Never words of a chat.

## Project settings stay off

With the relay the key is out of reach, which was one of two reasons. The other remains: a project's
settings are read after Bloom's and can name another provider, and its plugins are code that can ask
anyone. So they stay off on these four; AGENTS.md is still handed over. Tool servers and commands of
a project could later be read by Bloom and handed over one by one, like AGENTS.md.

## Settings, Providers

One card per provider, accounts under it, computers under those. A key goes over the paired,
encrypted connection, and Bloom on each computer seals it. Each computer says what it lacks: no or too old
OpenCode, a Bloom that is too old, not connected. Opening the page does free checks. "Test on all
computers" first says how many paid requests it sends. Nothing paid is ever sent by itself.

A lost computer: Bloom says that only a new key helps, with a link to the key page.

## Limits, use and cost

Per account. Limits only from what the provider says, with the time it was read. Every request counts
once, in the book that already exists. A used-up account stops with a plain line, and Bloom
never takes the next account.

## Order

1. Accounts, names and keys on each computer, and the calls for them.
2. The relay with its proof, and the start of OpenCode through it.
3. Free checks, the test, limits and cost.
4. Names and logos in chat, Team, bots, workers and usage; RouterPlus in OpenCode that switches is shown.
5. Attack tests, a real OpenCode against stand-ins, notes and bundle.
