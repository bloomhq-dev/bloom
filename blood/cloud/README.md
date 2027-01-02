# Cloud machines: the proofs

Scripts that start a hidden Bloom of their own. Neither touches the Bloom a person works in.

|          | `real.sh`                                  | `run.sh`                                       |
| -------- | ------------------------------------------ | ---------------------------------------------- |
| For      | the person, on their own computer          | a change to the code, on Linux with Docker     |
| Machines | one real one at InstaBox, twice in a row   | Linux containers behind a stand-in of InstaBox |
| Needs    | a key, which it asks for and keeps nowhere | a test build and `out/orcad-template`          |
| Takes    | about five minutes, 15 at most             | one to two minutes                             |

`real.sh` makes a workspace by hand on InstaBox: choose, agree, open it, leave a file unsaved, sleep, delete.
It ends by asking InstaBox itself what is left of the test, and deletes that, also after Ctrl-C.

`run.sh` lets a bot give parts of a job to workers there:

- `--parts 4`: as many machines at once. `--far 100`: 100 ms each way on every line.
- `--break close`: Bloom closes while it connects and while it works. `--break line`: every line goes away
  four times. `--break key`: the key is taken back.
- `--workspace`: the round of `real.sh`, against the containers. `--serve`: only the stand-in, for `run.sh real`.
- `run.sh off [PICTURES]`, without Docker: Bloom without a key. Nothing shows, runs, is written or is asked, and a bot's
  worker runs here as before. Then a key is connected in Settings and taken away again.
- `run.sh card [PICTURES]`, without Docker: a bot puts the card for the key in its chat; a wrong key, the right one, the
  bot goes on by itself, Claude's steps. Then it looks for the key in the page, the chat, what the agent was given, every
  file Bloom wrote, a crash report.
- `run.sh places [PICTURES]`, without Docker: two stand-in providers, and the list beside "Cloud machines" by pointer,
  click and keys, in a chat, in a bot's settings and for a new workspace.
- `run.sh page [PICTURES]`, without Docker: Claude's three steps and InstaBox's site on one page, in a chat and in
  Settings. `claude`, `npx` and every web page are stand-ins; a made-up token goes the whole way and is then looked for
  as above. `PART=chat` or `PART=settings` runs one half, a minute or so each.
- `run.sh replace [PICTURES]`, without Docker: InstaBox has a token from the start. The card is asked for twice in one
  chat, a refused token is said, and Replace in the chat and in Settings closes only after the third step went well.
- `--refused`: Claude on the machine refuses the token. Bloom learns it from there, and the chat that asked hears it.
- `--pictures FOLDER`: pictures, light and dark. `--keep`: leaves its folder for a look.

The test build: `VITE_EXPOSE_STORE=true node config/scripts/desktop-build/execution/run-electron-vite-build.mjs --mode e2e`,
`node config/scripts/cli-build/build-cli.mjs` and `blood/mac/linux-server.sh`.
