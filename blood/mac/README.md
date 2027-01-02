# Bloom on a Mac

Bloom is built on Orca, under the MIT License, and runs next to an installed Orca. This page is about building it yourself, and about the DMG.

## Make it

It needs an Apple chip, macOS 14 or newer, Xcode or its command line tools, 15 GB of free space and an internet connection. No sudo. The checkout has to stand in this folder:

```sh
git clone --depth 1 https://github.com/bloomhq-dev/bloom.git ~/Applications/OrcaBlood/code
~/Applications/OrcaBlood/code/blood/mac/build.sh
open ~/Applications/OrcaBlood/Bloom.app
```

The folder, the app ID and the link scheme keep the names of the first copy, which was called Orca Blood. Threads, sign-ins and macOS's permissions hang on those. Its file `Orca Blood.app` becomes `Bloom.app` at the next build. The name in the window is in `src/renderer/src/components/looks/look-app-name.ts`; the one of the app is in `place.sh`.

## Work on it: Bloom Dev

Bloom stays as it is while you work on it. Changes go to **Bloom Dev**, a second app with DEV on its icon and its own folder `~/Applications/BloomDev`, with its own data, home folder, app ID, port and links. Both can be open at the same time. The source is one checkout at `~/bloom`; in Bloom, add that folder as a project.

```sh
git clone ~/Applications/OrcaBlood/code ~/bloom && cd ~/bloom && git remote remove origin && git checkout -b bloom-dev
git fetch --depth 1 --no-tags https://github.com/stablyai/orca.git 5295be1d143c49f3fa2756b27820b05b69a9fdff   # the Orca in it, which `dev` compares with
python3 ~/bloom/blood/mac/bloom.py setup      # makes the commands in ~/.local/bin, and lets nothing be pushed from ~/bloom
```

| Command        | What it does                                                                                                                                                                                                                                                                                       |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dev`          | Builds `~/bloom` into Bloom Dev, opens it without a window to see that it opens well, runs types, lint, format and tests, and closes it again. `dev --open` leaves it open. A new Bloom Dev starts with the look of Bloom: only named look settings are read there, no threads, accounts or paths. |
| `promote`      | Puts exactly the build that is in Bloom Dev into Bloom. It shows what changes and asks first.                                                                                                                                                                                                      |
| `rollback`     | Puts the version before back into Bloom. It asks first.                                                                                                                                                                                                                                            |
| `bloom status` | Says what is in both, and how the last promote or rollback ended.                                                                                                                                                                                                                                  |

**Bloom Dev closes by itself.** Only its icon in the Dock shows while the checks run; click that to see the window. It stays open, and `dev` says why, when you went to it, when an agent runs in it, or when it was open before. Look at it later with `open "$HOME/Applications/BloomDev/Bloom Dev.app"`. `promote` takes the build, so Bloom Dev does not have to be open for it.

`promote` refuses a build with changes that were not committed, a build whose checks failed, and refuses while an agent works in Bloom. It can be started in Bloom itself: the rest runs apart, waits until no agent works in Bloom, closes it, keeps the old version, and opens the new one. If that does not open well, the old version, its threads and its settings come back by themselves. If the Mac stops halfway, `rollback` puts back what was there. Terminals in Bloom end, as at every update; chats stay.

**Threads after a rollback.** Before each promote and rollback, the threads and settings are copied to `~/Applications/OrcaBlood/saved-data`; the last five copies stay. `rollback` puts back the app and the code, and keeps today's threads, also those made after the promote. An older version can fail to read what a newer one wrote; if it does not open, the newer one comes back. `rollback --data` also puts back the threads and settings of that moment: threads made since then are then no longer in Bloom, only in that folder. Projects, files and the agents' sign-ins are in `home`; neither command changes or copies that folder. A version from before the page Services lets every bot use all its services without asking; the choices are kept and count again after the next promote, except with `--data`.

## Try things in a test copy

`blood/mac/build.sh --test ~/.cache/orca-blood-test` makes "Bloom Test" from any checkout, with its own folders and app ID. `blood/tools/app/mac.mjs` starts it without showing a window. `blood/mac/undo.sh --test ~/.cache/orca-blood-test` removes it.

## The icon

The flower of the owner's brand kit, on a white tile in light mode and a navy one in dark mode. `icon-source` holds the vectors of the kit; `icon-source/make-icons.sh` makes all other files from them. It needs Xcode 26 or newer, a build does not run it. The flower is 84% as wide as the tile, larger than in the kit, so it is as big as its neighbours in the Dock; with a label it is a little smaller.

| File, also with `-dev` and `-test` | For                                                                                           |
| ---------------------------------- | --------------------------------------------------------------------------------------------- |
| `icon.car`                         | macOS 26 and newer; goes into the app as `Assets.car`, with `CFBundleIconName` set to `bloom` |
| `icon.icns`                        | older systems and disk images: the light icon, with a larger tile at 16 and 32 pixels         |
| `icon-light.png`, `icon-dark.png`  | what an open app hands to the Dock itself, light or dark; go into the app's `Resources`       |

What the app shows inside is in `resources/bloom`, and these come straight from `icon-source`:

- `flower-light.svg`, `flower-dark.svg`: the flower beside the name in the top bar.
- `tile-name-light.svg`, `tile-name-dark.svg`: the tile with the word Bloom in it, for the start page and other places of 96 pixels or more. Never for the Dock, Finder, the menu bar or the top bar.

The helper apps inside Bloom are called "Bloom Helper" (in Bloom Dev "Bloom Dev Helper", as Electron looks for the app's own name) and carry the icon; `helpers.cjs` does that, for the app on your Mac and for the DMG.

`pnpm check:bloom-icons` fails when a picture of Orca, or the old red icon, comes back. It knows them by their fingerprint, listed in `config/scripts/static-analysis/bloom-icons/old-pictures.json`.

`docs/bloom/social-preview.png` is the picture for sharing the project on GitHub, made with `tile-name-light.svg`; the owner sets it there by hand.

macOS draws the dark icon by itself, in Finder and for a closed app too, when System Settings > Appearance > Icon & widget style is Dark with Auto. With the style Default it keeps every icon light; Bloom then shows the dark one in the Dock while it is open.

The Dock remembers the icons of the apps in it, and can show an old one after an update until it starts again, at the latest when you log in. So with the style Default, Bloom hands its icon to the Dock at every start. While Bloom is closed, or with another style, the Dock draws what it remembers.

## Update it

With `promote`, see above. `build.sh` only makes Bloom the first time; after that it refuses.

Coming from an earlier copy, with two windows or in the Attached or Floating look: it opens in Studio, in one window. Your theme and other settings stay. Rows are one line high, unless you had chosen two lines yourself.

Threads, settings, projects and sign-ins stay, because they are in `data` and `home`.

## A DMG to share

```sh
blood/mac/dmg.sh
```

It makes `Bloom-VERSION-arm64.dmg` from the last commit and puts it, with its SHA-256, in `~/Applications/BloomDMG`. It needs an Apple chip, Xcode, 25 GB of free space and an internet connection. Bloom, Bloom Dev and an installed Orca are not touched, and nothing is published. It builds in `/Users/Shared/bloom-build`, so that no name or folder of the maker can get into the app, and removes that folder afterwards; `BLOOM_BUILD_KEEP=1` keeps it for a quicker next time. At the end `dmg/check-private.mjs` mounts the DMG and reads every file in it, also the hidden ones and those inside archives. It looks for the names of you and your Mac, e-mail addresses, home folders, keys, sign-ins, chats, bots, settings, databases, git history and source maps. One find stops the build, before the DMG is put in place. What may be there stands in that file under `ALLOWED`, each with its reason; your own names never may. The result is kept beside the DMG in `private-check.txt`. Other words to look for: `BLOOM_ALSO_PRIVATE='one,two'`.

How it is put together comes from Orca's own `config/electron-builder.config.cjs`; `dmg/electron-builder.cjs` holds only what makes it Bloom, and `dmg/start.cjs` gives the app its own name and folders.

| Thing       | The Bloom from the DMG                                                                          |
| ----------- | ----------------------------------------------------------------------------------------------- |
| App ID      | `blood.bloom.app`                                                                               |
| Data        | `~/Library/Application Support/blood.bloom`; keys and connections in `~/.bloom`                 |
| Home folder | the person's own, so their shell, git, ssh and signed-in agents work                            |
| Shared      | `~/.orca/agent-hooks`: one set of scripts for every Orca on a Mac; Bloom leaves those of others |
| Links       | none; `orca://` stays with an installed Orca                                                    |
| Port, phone | 6749                                                                                            |
| Command     | `orca` in its own terminals; Settings can add it as `bloom` for others                          |
| Updates     | off: it never looks for, fetches or installs an Orca                                            |

**Version.** The date on which `dmg.sh` runs, as year.month.day without zeros in front: 2026.12.31. After publishing a DMG, put its version in `dmg/published.txt`: a second one on that day then takes the next free day, 2027.1.1, so it sorts after the first everywhere. Bloom and Bloom Dev show the date on which their app was made (`make-app.sh`). Orca's version stays inside the app, because servers and phones compare it; About shows both.

**Icon.** The app, its helpers and the DMG take `icon.icns`, `icon.car` and `icon-dark.png` from this folder, the same as Bloom. `dmg/background.png` comes from `dmg/draw-background.swift`.

**A newer Orca.** After merging one, put its public commit in `orca_commit` in `dmg.sh`: the app installs Orca's skills from that commit.

**Intel.** Not made. It needs `--x64` in `dmg.sh` and `dmg/electron-builder.cjs`, `pnpm install --cpu=x64,arm64`, the Rust target `x86_64-apple-darwin`, the pinned Node for `darwin-x64`, and an Intel Mac to try it on. The sidebar is WebAssembly and stays as it is.

### Signed and notarized

This is how a version for others is made: a Mac then opens it with one question and no detour. You need:

1. Membership of the [Apple Developer Program](https://developer.apple.com/programs/), 99 US dollars a year.
2. A certificate "Developer ID Application", made in Xcode (Settings, Accounts, Manage Certificates) and exported with its key as a `.p12` file with a password.
3. An app-specific password for that Apple Account, from [account.apple.com](https://account.apple.com).
4. The Team ID, ten characters, on the membership page.

```sh
export CSC_LINK=/full/path/certificate.p12 CSC_KEY_PASSWORD=...
export APPLE_ID=... APPLE_APP_SPECIFIC_PASSWORD=... APPLE_TEAM_ID=...
blood/mac/dmg.sh --sign
```

Keep the file and passwords out of this checkout. Everyone who has the app can read the name on the certificate (`codesign -dv --verbose=2`), so choose the account with that in mind.

`dmg.sh --sign` signs the app, its helpers and the DMG, has Apple check the app and the DMG, puts Apple's answer in both, and stops when `stapler` or `spctl` does not accept one of them. Only the steps that sign get the passwords, and the log leaves them out. The certificate goes into a keychain of its own, which is gone again after the build; your own keychain is not used. Only a signed Bloom keeps its terminals in `Bloom Agents.app`, a part of the app that macOS starts by itself, so look at a terminal and at a chat too. Before the first one goes out, try on a Mac, with the DMG downloaded in a browser:

1. A first start, also of a terminal and a chat.
2. An update over a Bloom without a certificate: the question about the keychain, then a saved key, a folder such as Documents, the microphone and the use of the screen. macOS ties those to the signature, and that one is new.
3. An update from one signed Bloom to the next. macOS should then ask for none of it again.

## Checks at GitHub

Three workflows of Bloom's own run on the machines of GitHub, never on one of ours. Those of Orca are not in the public version.

| File in `.github/workflows` | When                                      | What                                                                                                |
| --------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `bloom-check.yml`           | every pull request, every push to `main`  | types, lint, format, the name Bloom, and all tests in 12 parts side by side                         |
| `bloom-safety.yml`          | the same, and Monday morning              | keys in the new commits; on Monday, and when the packages changed, serious holes that have a repair |
| `bloom-release.yml`         | only by hand, from `main`, with a version | `dmg.sh` on a Mac of GitHub, and a draft with its checksum, to try: GitHub cannot sign it           |

- **Tests that fail through no fault of ours** stand in `blood/checks/known-failures.json`, each with its reason. The check is red for a new one, and also for one in the list that passes again or is gone. `"sometimes": true` is for a test that does both.
- **A package with a serious hole** that cannot be updated yet goes into `blood/checks/accepted-packages.json`, with a reason and a last day.
- **The DMG from GitHub** is not signed, so it is not the one to publish: replace it in the draft with the one of `dmg.sh --sign`. It is made with another Xcode than here, and it is not searched for the names of the owner, because those never go online.

## Install Bloom

The part for a README of a repository.

> **You need** a Mac with an Apple chip (M1 or newer) and macOS 13.5 or newer. For the agents: Claude Code, Codex or another one, with your own account.
>
> **Install**
>
> 1. Open the DMG and drag Bloom to Applications. Then eject the disk image.
> 2. Open Bloom. The first time, macOS asks whether you want to open an app from the internet. Click **Open**.
>
> Bloom is signed with an Apple certificate and checked by Apple for harmful software. Does macOS say that Apple could not check it? Then do not open it: download it again, and compare it with the SHA-256 beside the download: `shasum -a 256 ~/Downloads/Bloom-*-arm64.dmg`. A company Mac can still forbid apps from the internet.
>
> **Your own accounts.** Bloom comes empty: no accounts, chats or projects of anyone else. You sign in with your own accounts, and pay for them as you do now. Bloom uses the command line tools that are already on your Mac, such as `claude`, `codex`, `git` and `gh`. If you are signed in to one of those in Terminal, you are in Bloom too; if not, Bloom asks you to sign in. What you do in Bloom is kept in your own home folder, so another user of the same Mac does not see it.
>
> **Start.** Four short steps ask how you want to work, which agent, which look and whether Bloom may notify you. All can be changed later in Settings. macOS may ask for access to a folder such as Documents when you open a project there.
>
> **What agents may do.** An agent works on your Mac as you: it can run commands and change files. On a new install agents ask you first, in terminals, chats and bots; the question stands in the chat, and the sidebar shows who waits for you. You can give an agent, or all of them, more freedom in Settings, Agents ("Yolo mode" in the first steps is the same); do that only for projects you trust. An agent that you set up yourself to run without asking may still do so, and a few, such as Pi and Auggie, cannot ask at all; New bot says so before you make one. A new bot starts its agent once by itself, right after you make it, for its first message to you. After that it does nothing by itself: Look around and Memory upkeep are off until you turn them on in its settings. What a bot does, that first message too, goes through your own account.
>
> **Open only projects you trust.** A project can bring its own commands along, for example in the folder `.claude` or in the file `.mcp.json`. Those can run at once when an agent starts there, without a question, also when agents ask you first. Turning off "Automatically trust folders for agents" does not stop this in chats. If you do not know who made a project, do not start an agent in it.
>
> **What it changes for your agents.** To see when an agent works, waits or is done, Bloom adds small scripts to the settings of the agents you have, at its first start. For Claude Code these are hooks and, if you have none, a status line in `~/.claude/settings.json` (your old file stays beside it as `.bak`), a key in `~/.claude/keybindings.json` and `~/.claude/orca-agent-view.json`; for Codex `~/.codex/hooks.json` and lines in `~/.codex/config.toml`. Bloom also marks the folders in which you start an agent as trusted, in `~/.claude.json` and `~/.codex/config.toml`. Other agents get the like in their own folder. The scripts themselves stand in `~/.orca/agent-hooks`, which an installed Orca uses too: Bloom adds what is missing there and leaves scripts alone that it did not write. Turn it off in Settings, Agents, Agent status hooks.
>
> **What it leaves out.** There is no Orca account in this Bloom, so nothing that needs one: no public links for pages, bots or skills, no bots in Slack, Discord, Linear or GitHub through Orca Cloud, and no reaching your Mac from the phone outside your own Wi-Fi or Tailscale. A phone gets notifications straight from your Mac while it is connected, encrypted, with the start of the agent's answer; nothing goes through Orca's notification service. The withdrawn version 1.0.0 did use that service. Bloom sends no feedback, crash reports or usage data. It does fetch the list of plugins, rules for reading agents and their newest versions from the internet. The agents themselves talk to their own makers, as in Terminal.
>
> **In Terminal.** Bloom's own terminals have the command `orca`. Settings can add it to your other terminals under the name `bloom`. Nothing else adds it.
>
> **Update.** Bloom does not update itself. Quit it, open the newer DMG, drag Bloom to Applications and choose Replace. Chats and settings stay. macOS may ask step 2 again. From version 2027.1.2 or older, which had no Apple certificate, it may ask once whether Bloom may use "Bloom Safe Storage" in your keychain: choose Always Allow. It may also ask again for what you allowed before, such as a folder, the microphone or your screen.
>
> **Remove.** In Bloom, Settings, General, Advanced, Uninstall takes its scripts out of the settings of your agents. Skip that when you also use Orca, which needs them. Then choose Quit Completely in the menu Bloom, because a plain Quit leaves your terminals running. Move Bloom from Applications to the Trash, and delete these folders; your chats are in the first:
>
> ```sh
> rm -rf ~/Library/"Application Support"/blood.bloom ~/Library/"Application Support"/blood.bloom.app ~/.bloom ~/Library/Logs/blood.bloom.app ~/Library/Caches/blood.bloom.app ~/Library/Preferences/blood.bloom.app.plist
> ```
>
> Your projects stay where they are. `~/bloom/projects` and `~/bloom/workspaces` hold the ones made in Bloom (`~/bloom-app` when there was a `~/bloom` already). A Bloom from before 2027.1.3 keeps using `~/orca`, which can also hold those of an installed Orca. Look before you delete anything there.
>
> **Questions.** Docs, Changelog, GitHub, Discord and X in the menu Resources belong to Orca. The people there do not know Bloom, so ask about Bloom where you got it.
>
> Bloom is built on [Orca](https://github.com/stablyai/orca) by Lovecast Inc., under the MIT License. It is not made or supported by the makers of Orca. The licenses are in the app, in `Contents/Resources/licenses`.

## Take in a newer Orca

The public repository has an [Orca review workflow and conflict guide](../upstream/README.md). The commands below describe the separate shallow Mac checkout.

Bloom holds Orca 1.4.329 (`5295be1d1`). A release stands on a side branch of Orca's main, and this checkout has no history before it, so git needs the shared base by name. Fetch the new release by its commit, without a remote or tags, and merge it with the last Orca commit Bloom took in as the base:

```sh
git fetch --depth 1 --no-tags https://github.com/stablyai/orca.git NEW_COMMIT
git merge-tree --write-tree --merge-base=5295be1d143c49f3fa2756b27820b05b69a9fdff HEAD NEW_COMMIT   # says what clashes, changes nothing
```

Then set `ORCA` in `blood/mac/bloom.py` and `orca_commit` in `blood/mac/dmg.sh` to the new commit: `dev` checks the files that differ from it.

**Bloom's server for Linux goes along in the app**, for cloud machines: 78 MB, 31 MB of it in the DMG. `linux-server.sh` makes it on the Mac in about 20 seconds, without a Linux compiler: the few small programs that need one are kept ready-made in `linux-server/` with a mark of their sources. When those sources change it says so, and `linux-server.sh parts` makes them again with Docker. `dmg.sh` stops without it; `dev` goes on and says so.

**A server never fetches Orca.** From 1.4.329 a Linux server of Orca replaces itself with Orca's newest release. A server built from this checkout does not: `orcad-command-startup.ts` never starts that updater and tells apps that updates are off, and `bloom-server-never-fetches-orca.test.ts` fails when a merge brings it back. A server with Orca itself, also one that Bloom is connected to, keeps Orca's own rule.

New texts of Orca say Bloom by themselves. Run `pnpm check:bloom-name` after the merge, which takes half a minute and needs no build: it names every new text it is not sure about, and what to do with it. `dev` runs it too, with `--built`, which also reads the finished build.

## The name in the texts

Bloom's texts come from Orca. In a build of Bloom they say Bloom where they mean this app, in every language and in the help of the command `orca`. The texts in the code stay as Orca wrote them, so a newer Orca merges without trouble; the names change while building.

- `src/shared/bloom/orca-stays.ts` is the one list of what keeps the name Orca, with the reason of each: the account and cloud, a server on another computer, the app for the phone and in Slack, GitHub and Linear, another Orca, the project, paths and marks. `pnpm check:bloom-name --list` prints every such text by reason.
- `src/shared/bloom/bloom-name.ts` holds the one rule: a text that is not on that list says Bloom.
- `config/build-plugins/bloom-name-source.ts` applies it to the texts in the code. It leaves paths, keys, scripts and every text the code looks for by its words.
- `config/build-plugins/bloom-name-catalogs.ts` applies it to the translations, with the English text as its guide.
- Every build that bundles texts has to use these plugins, also the small ones for pages in the browser (`sandboxed-script-bundles.ts`) and for the phone (`mobile-web-bloom-name.mjs`). `check:bloom-name --built` finds one that does not.

What a person or an agent writes is never changed.

## Careful from the start

`BLOOM_FOR_OTHERS=1`, set by `dmg.sh` only, is for people who do not know Bloom yet. Bloom and Bloom Dev are built without it and keep their defaults.

- Agents ask first (`agentPermissionDefault: 'ask'`), also OpenCode and Goose, which run without asking by default.
- Look around and Memory upkeep of a new bot are off, and New bot says in words what the bot may do.
- A script in `~/.orca/agent-hooks` that Bloom did not write stays as it is. What Bloom wrote stands in `~/.bloom/agent-hooks-written.json`.
- The switch for the Bun AOT runtime is gone, because `dmg/start.cjs` turns that off, and the links to Orca's pages say Orca.

**Terminals.** An app without an Apple certificate runs its terminals from itself, and the log says `macOS terminal host fallback`. The separate terminal host has to have the same identity as the app, so that what you allow Bloom in macOS counts in terminals too. Without a certificate an identity is one exact program, so the two can never match. With a certificate the host starts by itself.

**Fonts.** `dmg/FONT-LICENSES.txt` names every font in the app with its licence. A new font belongs there too.

## Two services of Orca

`BLOOM_WITHOUT=feedback,orca-account` leaves them out of a build. `dmg.sh` sets both; Bloom and Bloom Dev keep them.

- `feedback`: Send Feedback, crash reports, app diagnostics and asking for a language, which all go to the people of Orca. Without it none of them is offered and nothing is sent. What a crash leaves stays on the Mac: in `crash-reports.json` and `Crashpad` in the data folder and in `~/Library/Logs/DiagnosticReports`.
- `orca-account`: signing in to Orca, with what needs it: publishing, shared skills and bots, bots in Slack, Discord, Linear and GitHub through Orca Cloud, and the relay, with which a phone reaches the Mac from anywhere. Without it none of these is shown. Claude, Codex, GitHub through `gh`, git, SSH, local bots, automations, MCP servers and Composio work as always.

**Notifications on a phone** need no account, so they have to be named apart: Orca's push service gets the name of the bot or agent and the first 180 characters of its message, as plain text. In the DMG it does not start, and a phone is not told that it exists. What stays is the direct way: a paired phone that is connected gets the notification from the Mac itself, encrypted end to end with the key from the pairing code. Bloom and Bloom Dev keep it.

**The addresses.** `dmg/services.mjs` lists the services of Orca that stay off. Before the DMG is built, `dmg/services-off.mjs` takes their addresses out of the source in the build folder and puts names in their place that end in `.invalid`; such names never exist on the internet. If Orca wrote an address in another way, it stops. After the build `dmg/check-services.mjs` reads every file of the app and stops when it finds a place of Orca that is not on the short list in `services.mjs`, where each one has its reason. A new address after a newer Orca therefore stops the DMG until someone has looked at it. The check finds what is written in the app; an address that is put together from pieces while it runs would escape it, so pair a test phone and look at the requests after a big step.

## If it stops

The script says what it does in seven steps. If one fails it stops, names the step and shows the end of `~/Applications/OrcaBlood/build.log`. Running it again goes on from what is there and keeps the threads. The folder `code` has to stay where it is, because the app runs from it.

## What to expect

- **One window**, in the Studio look, with the sidebar as a panel on the left. The panel is empty until there is a project: choose Add project and take `~/Applications/OrcaBlood/home/projects/practice`.
- **Bots**: the copy starts without any and shows "New bot". A bot needs an agent that is signed in inside the copy. Your bots in the installed Orca do not appear here.
- **Without signing in** you can still try it: open a terminal in the practice project. Plain terminals are listed only after you switch on "Plain terminals" in the sidebar's filter menu, as in Orca itself.
- **The agents are signed out.** The copy has its own home folder, so `claude`, `codex` and the others ask to sign in once, inside the copy. Your own sign-ins are neither used nor changed.
- **`claude` may start through a small script**, `~/Applications/OrcaBlood/bin/claude`. Some Macs have a `claude` that looks for the program under the home folder, and the copy has another home. The script finds the newest version in your own home each time and only reads there. It is made only when the normal `claude` does not start in the copy; the build says for each agent whether it starts.
- **`orca computer launch-app` says the app exited.** That is because the app's starter turns into Electron; the app runs normally.
- **macOS may ask** whether "Bloom" may send notifications, reach the local network, or open a folder such as Documents. Saying no only stops that one thing. It should not ask for a password or the keychain, except when you import from another browser; if it does, say no and tell us.
- **No warning about an unknown developer** is expected, since the app is made on the Mac itself. It would not open on another Mac.
- **Light and dark**: the sidebar follows Orca's theme, and macOS at once when the theme is System. A new copy starts with System; a theme you chose before stays.

Up and Down step through the sidebar once something in it has the focus, and Enter opens. The sidebar button at the top left, or Command-B, hides the sidebar and brings it back. Its right edge resizes it. Settings > Experimental > Unified sidebar switches back to Orca's own sidebar.

## Not there yet

The sidebar shows no button for what is missing:

- **Bots**: selecting several at once, the options menu and Collapse all in the header, the small marks for shared, muted and paired-server bots, and the button with three dots on a chat; a right-click on the chat opens the same menu.
- **Threads**: dragging projects to another place, and workspace cards. Orca's own sidebar cannot drag threads either.

Scrolling with a wheel jumps per step, where Orca's own sidebar glides. A working thread costs about 6% of a core on an M5 Pro; see FULL-APP.md.

**Please look at these on the Mac**, because Linux cannot show them: the three window buttons should sit inside the panel, level with the sidebar button; dragging the window by the panel's top edge; and full screen.

## What it touches

| Thing            | Installed Orca                             | Bloom                                                                        |
| ---------------- | ------------------------------------------ | ---------------------------------------------------------------------------- |
| App              | `/Applications/Orca.app`                   | `~/Applications/OrcaBlood/Bloom.app`                                         |
| App ID           | `com.stablyai.orca`                        | `blood.orca.private`                                                         |
| Data             | `~/Library/Application Support/orca`       | `~/Applications/OrcaBlood/data`                                              |
| Home folder      | yours, with the agents' settings and hooks | `~/Applications/OrcaBlood/home`                                              |
| Keychain         | yours                                      | none: a stand-in answers "not found"                                         |
| Links            | `orca://`                                  | `orca-blood://` is registered, but nothing answers it yet                    |
| Port for a phone | 6768                                       | 6769                                                                         |
| `orca` command   | `/usr/local/bin/orca`                      | `orca` and `orca-dev` in the copy's own folder, for its agents and terminals |
| Updates          | on                                         | off, for the app and for the agents                                          |
| Usage data       | your choice                                | off                                                                          |

**Importing from another browser** is the one exception. When you open Import browsing data, Bloom looks for Safari, Google Chrome, Ardia and the others in the home folder of your macOS account, and only reads there. When you press Import, macOS itself asks whether `security` may use the key of that browser from your keychain. Choose Allow. The offer to import that a sign-in page can show stays off here, because nobody asked for it. An agent can only import after you allowed the sites.

Left over, because macOS or Orca decides:

- macOS keeps a few small files named after the app in `~/Library` (Preferences, Caches, Saved Application State). `undo.sh` removes them.
- Orca uses `/tmp/orca-claude-agent-teams` for Claude's agent teams. The installed Orca uses the same folder, with separate names inside.
- If the path to the copy's data is very long, Orca puts the terminals' sockets in `/tmp/.orca-daemon-<your number>`, in a folder of the copy's own. `undo.sh` does not look there; a restart clears it.
- `ssh` always uses your own `~/.ssh`, and may add a host to `known_hosts` when you connect to one.
- Your `~/.gitconfig` is read, never written.
- A project of your own that you add gets branches and worktrees from the copy, like from any Orca. Use the practice project or a separate clone.
- An agent does what you ask it, also outside the copy's folder.

`blood/mac/check.sh` compares 21 settings files in your home folder with how they were before the first build.

## Remove it

```sh
~/Applications/OrcaBlood/code/blood/mac/undo.sh
```

It asks first, then ends the copy's programs and removes `~/Applications/OrcaBlood` and the files named after the app. Work that is only in the copy goes with it. `undo.sh --dev` does the same for Bloom Dev.
