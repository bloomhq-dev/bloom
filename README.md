<p align="center">
<picture>
  <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="docs/bloom/logo-dark.png">
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/bloom/logo-light.png">
  <source media="(prefers-color-scheme: dark)" type="image/svg+xml" srcset="docs/bloom/logo-opening-dark.svg">
  <source type="image/svg+xml" srcset="docs/bloom/logo-opening-light.svg">
  <img src="docs/bloom/logo-light.png" alt="Bloom: a flower with five petals in purple, coral and amber, and the name under it" width="240">
</picture>
</p>

<p align="center">
<b>A calm home for your coding agents.</b><br>
Bloom runs on the Mac today.<br>
Bloom is built on <a href="https://github.com/stablyai/orca">Orca</a>, under the MIT License. It is not made or supported by the makers of Orca.
</p>

<p align="center">
<a href="#install">Install</a> · <a href="#what-you-get">What you get</a> · <a href="#build-it-yourself">Build it yourself</a> · <a href="#credits-and-license">Credits and license</a>
</p>

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bloom/window-dark.png">
  <img src="docs/bloom/window-light.png" alt="The Bloom window: bots, recent sessions and projects on the left, a chat with a Plan and an Execution card in the middle, files and a terminal on the right, and the use of CPU, RAM and disk at the bottom" width="100%">
</picture>
</p>

You talk to agents such as Claude Code and Codex in Bloom. Each one works in your own projects, and you see what it does, what it changed and what it needs from you.

The pictures on this page show a made-up shop: a small stand-in program plays the agents, and no AI model wrote their answers.

## Install

**You need** a Mac with an Apple chip (M1 or newer) and macOS 13.5 or newer. For the agents: Claude Code, Codex or another one, with your own account.

**[Download Bloom 2027.1.3][download]**: on that page, take `Bloom-2027.1.3-arm64.dmg`.

1. Open the DMG and drag Bloom to Applications. Then eject the disk image.
2. Open Bloom. The first time, macOS asks whether you want to open an app from the internet. Click **Open**.

> [!NOTE]
> Bloom is signed with an Apple certificate (Developer ID) and checked by Apple for harmful software. Does macOS say that Apple could not check it? Then do not open it: download it again from the page above, and compare it with the SHA-256 beside the download: `shasum -a 256 ~/Downloads/Bloom-*-arm64.dmg`. A company Mac can still forbid apps from the internet.

> [!IMPORTANT]
> **Open only projects you trust.** A project can bring its own commands along, for example in the folder `.claude` or in the file `.mcp.json`. Those can run at once when an agent starts there, without a question, also when agents ask you first. If you do not know who made a project, do not start an agent in it. This is so in every Bloom: from the DMG, and built yourself.

**What agents may do.** An agent works on your Mac as you: it can run commands and change files.

- **Bloom from the DMG:** on a new install, agents ask you first. A new bot starts its agent once, for its first message to you. After that it does nothing by itself, until you turn that on in its settings.
- **Bloom you built yourself:** agents have full access from the start, and do not ask first. You can change that in the first steps, or later in **Settings > Agents**. A bot may also look around and tidy its memory by itself, until you turn that off in its settings.

A few agents, such as Pi and Auggie, cannot ask at all. In either Bloom, give more freedom only in projects you trust.

**What Bloom adds.** At its first start, Bloom adds small scripts to the settings of Claude Code and Codex, to see when they work, wait or are done. Turn that off in **Settings > Agents > Agent status hooks**.

**Use your own logins.** Bloom comes empty, without accounts, chats or projects of anyone else. It uses the command line tools on your Mac, such as `claude`, `codex`, `git` and `gh`. Signed in to one of those in Terminal? Then you are in Bloom too. If not, Bloom asks you to sign in. You pay for your accounts as you do now.

**Start.** Four short questions ask how you want to work, which agent, which look, and whether Bloom may notify you. You can change all of it later in Settings.

### Update

Bloom does not update itself. Quit it, open the newer DMG, drag Bloom to Applications and choose **Replace**. Your chats and settings stay. macOS may ask step 2 again.

**From version 2027.1.2 or older**, which had no Apple certificate, Bloom is another app in the eyes of macOS. It may ask once whether Bloom may use "Bloom Safe Storage" in your keychain: choose **Always Allow**. It may also ask again for what you allowed before, such as a folder, the microphone or your screen. If something you allowed does not work, turn Bloom off and on again in **System Settings > Privacy & Security**.

### Remove

1. In Bloom, open **Settings > General > Advanced > Uninstall**. It takes Bloom's scripts out of the settings of your agents. Skip this if you also use Orca, which needs them.
2. Choose **Quit Completely** in the menu Bloom, because a plain Quit leaves your terminals running. Then move Bloom from Applications to the Trash.
3. Delete its folders. **Your chats are in the first one.**

```sh
rm -rf ~/Library/"Application Support"/blood.bloom ~/Library/"Application Support"/blood.bloom.app ~/.bloom ~/Library/Logs/blood.bloom.app ~/Library/Caches/blood.bloom.app ~/Library/Preferences/blood.bloom.app.plist
```

Your projects stay where they are. The ones you made in Bloom are in `~/orca`. An installed Orca keeps its projects there too, so look before you delete anything in it.

## What you get

Running agents, terminals, worktrees and source control all come from Orca. This is what Bloom does its own way.

### Bots and their workers

A bot is an agent that stays, with a name and a face. Give it something big, and it starts workers for the parts. They stand under the chat that started them: who is busy, who is finished, and who needs you.

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bloom/bots-dark.png">
  <img src="docs/bloom/bots-light.png" alt="The list of bots: Poppy with one worker that asks something, one that is busy and one that is finished, Fern with two finished workers, and Clover" width="284">
</picture>
</p>

Rest the pointer on a worker to read its last message, without leaving what you were doing.

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bloom/hover-card-dark.png">
  <img src="docs/bloom/hover-card-light.png" alt="The hover card of the worker Write the release notes: when it finished, and its last message" width="645">
</picture>
</p>

If it has a question, you answer it right there, with one click or in your own words.

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bloom/question-card-dark.png">
  <img src="docs/bloom/question-card-light.png" alt="The hover card of a worker that needs you: How should half cents be rounded, with the answers Up, To even and Other" width="645">
</picture>
</p>

### A chat you can follow

What an agent does is shown in cards:

- **Plan**: its list of tasks, with what is done and what comes next.
- **Execution**: what it did, in order, with the time each step started.
- **Key changes**: the files it changed, with the lines added and removed.

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bloom/turn-dark.png">
  <img src="docs/bloom/turn-light.png" alt="A finished task with a Plan card, an Execution card, a short answer, and a Key changes card that shows the changed lines of one file" width="749">
</picture>
</p>

A card is there only when it has something to say. While a command runs, its step counts the time.

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bloom/running-dark.png">
  <img src="docs/bloom/running-light.png" alt="An Execution card at work: three of five tasks done, and a test command that is still running" width="716">
</picture>
</p>

The button with the sliders chooses how much you see, for all chats at once. **Simple** sums up a group of steps in one line:

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bloom/steps-simple-dark.png">
  <img src="docs/bloom/steps-simple-light.png" alt="Simple: the steps of the Execution card in one line, with the one that failed" width="716">
</picture>
</p>

**Detailed** gives each step its own line, with its result:

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bloom/steps-detailed-dark.png">
  <img src="docs/bloom/steps-detailed-light.png" alt="Detailed: the same steps, each on its own line with its result" width="716">
</picture>
</p>

Seen enough? Fold the card to one line. It still says how many steps there were, what failed and how long it took.

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bloom/folded-dark.png">
  <img src="docs/bloom/folded-light.png" alt="The same chat with its Execution card folded to one line: four steps, one failed, and the time" width="716">
</picture>
</p>

### Pages and pictures stay in view

What an agent shows you, such as a chart, a page or a screenshot, also stands in the **Artifacts** panel at the right. There it stays, also when the chat has moved on.

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bloom/artifacts-dark.png">
  <img src="docs/bloom/artifacts-light.png" alt="A chat with a chart of orders per day. The Artifacts panel at the right shows the same chart, with small pictures of the other pages under it" width="100%">
</picture>
</p>

Click a picture in a chat to see it over the whole window, with its name and buttons under it.

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bloom/viewer-dark.png">
  <img src="docs/bloom/viewer-light.png" alt="A page of the made-up shop in the picture viewer, with its name and a row of buttons under it" width="100%">
</picture>
</p>

### A calm window

One design, Studio, light and dark. Bots, Recent sessions and Projects stand under each other in the sidebar, and each folds when you do not need it.

<p>
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/bloom/sidebar-dark.png">
  <img src="docs/bloom/sidebar-light.png" alt="The sidebar: Activity, Tasks and Automations, then the bots with their workers, the recent sessions, and the projects with their chats" width="284">
</picture>
</p>

- **One sign for each state** in every list: a turning ring for working, a check mark for finished, a red exclamation mark for failed, an amber question sign for what needs you.
- **CPU, RAM and disk** of your Mac stand at the bottom. Rest the pointer on them to see what uses them.
- **Quiet.** No updates by themselves, no usage data, and no question for a GitHub star.

The list in the sidebar is drawn by code in [Blood](https://github.com/anomalyco/blood), a programming language with its own drawing code. Orca's own sidebar is still there: switch off **Unified sidebar** in the experimental settings.

### One window for everything

Press **Command K** and type what you want: open a chat or start one, change a setting, or see what waits for you.

### You choose what a bot may do

On the page **Services** you choose for each bot and each service, such as Notion, Sentry or Vercel: **Nothing**, **Read only**, **Ask me first** or **All**. A question shows exactly what would be sent, before it is sent.

A bot still works on your Mac as you. What it can reach past these choices, such as files, commands and what you set up in your own Claude or Codex, stands on the same page under **Outside these rules**.

### Your limits, in words

**Settings > Stats & usage** has a line for every limit of your accounts: how much is used, when it starts again, and whether it lasts at this pace. What is used up stands first. Turn on **Keep track of tokens** there, and you also see which bots, projects and models used it. Then Bloom reads the logs of your agents for the numbers, never for what was said. A guess says that it is one.

### Where work runs

Everything runs on your Mac, until you choose another place.

- **Cloud machines.** With a key of [InstaBox](https://instabox.sh) or [boxd](https://boxd.sh), in **Settings > Cloud machines**, workers and new workspaces can run on a machine there. Your code then goes to that company, and Bloom asks for that once per project. A `.env` file stays home unless you choose to send it. A machine sleeps after 15 quiet minutes, and its work is brought home before it is deleted. You pay the company, not Bloom.
- **Which computer.** When you have more than one place, the chat says at each worker where it runs, such as InstaBox.
- **Providers.** In **Settings > Providers** you can connect Relace, Vercel Token Pass, RouterPlus or Fireworks Nexus with a key of your own. Each runs one model for now, DeepSeek V4.1 Flash 1214, and needs OpenCode. The agent never gets the key. When an account is used up, the work stops and says so.

## Next to an installed Orca

Bloom and Orca can be installed and open at the same time. Each has its own chats and settings.

|              | Orca                                 | Bloom from the DMG                          | Bloom you built                      |
| ------------ | ------------------------------------ | ------------------------------------------- | ------------------------------------ |
| App          | `/Applications/Orca.app`             | `/Applications/Bloom.app`                   | `~/Applications/OrcaBlood/Bloom.app` |
| App ID       | `com.stablyai.orca`                  | `blood.bloom.app`                           | `blood.orca.private`                 |
| Data         | `~/Library/Application Support/orca` | `~/Library/Application Support/blood.bloom` | `~/Applications/OrcaBlood/data`      |
| Agent logins | yours                                | yours                                       | its own: sign in once, inside Bloom  |

A project that you add to both is the same folder: branches and worktrees you make in one are there for the other. And an agent does what you ask it, also outside Bloom's folders.

## Build it yourself

You need a Mac with an Apple chip and macOS 14 or newer, Xcode or its command line tools (`xcode-select --install`), 15 GB of free space and an internet connection. No sudo.

The folder has an older name, and has to be this one:

```sh
git clone --depth 1 https://github.com/bloomhq-dev/bloom.git ~/Applications/OrcaBlood/code
~/Applications/OrcaBlood/code/blood/mac/build.sh
open ~/Applications/OrcaBlood/Bloom.app
```

The script works in seven steps. If one fails, it stops and says why, and you can run it again. Keep the folder `code` where it is: the app runs from it.

- **Change it:** try your changes in a second app, Bloom Dev, and then move them to Bloom. [`blood/mac/README.md`](blood/mac/README.md) says how.
- **Remove it:** `~/Applications/OrcaBlood/code/blood/mac/undo.sh`. It asks first, and then removes the whole folder `~/Applications/OrcaBlood`. **Work that is only in there goes with it.**

### Where things are

| Part                           | Where                                                                                                                                         |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| The sidebar in Blood           | [`blood/sidebar`](blood/sidebar), with its version for the window in [`blood/web`](blood/web)                                                 |
| The sidebar's place in the app | [`src/renderer/src/components/sidebar/blood`](src/renderer/src/components/sidebar/blood), with the ready-made `sidebar.wasm`                  |
| The Studio design              | [`src/renderer/src/components/looks`](src/renderer/src/components/looks) and [`src/renderer/src/assets/looks`](src/renderer/src/assets/looks) |
| The cards in a chat            | [`src/renderer/src/components/native-chat/turn-cards`](src/renderer/src/components/native-chat/turn-cards)                                    |
| The scripts for the Mac        | [`blood/mac`](blood/mac)                                                                                                                      |

You do not need Blood to build Bloom, because the compiled sidebar is in the repository. [`docs/STYLEGUIDE.md`](docs/STYLEGUIDE.md) has the design rules, [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) explains the rest of the app. Bloom started from Orca commit [`ca29e57d`](https://github.com/stablyai/orca/commit/ca29e57d62ad4ac470577784a5315ece5840b32c) of 27 December 2026, and now contains Orca 1.4.329.

## Good to know

- Bloom runs on the Mac today, with an Apple chip. There is no version for an Intel Mac, Windows or Linux now.
- Cloud machines at boxd and the four providers were tried with stand-ins, not with a real account. At InstaBox only a short test was done with a real one.
- It was not tested with remote computers, or with Orca's phone app on a real phone.
- **Notifications on a phone:** while Orca's phone app is connected to your Mac, over your own Wi-Fi or Tailscale, Bloom sends it notifications with the start of the answer. They go straight from your Mac to your phone, encrypted. In Bloom from the DMG, nothing goes through Orca's notification service. Bloom you built yourself does use that service, once a phone is paired and allows notifications.
- In the sidebar you cannot select several bots at once, or drag projects to another place.
- **Speed:** on 29 December 2026 an earlier version was about as fast as Orca on the same Mac. Much has changed since, and it was not measured again.
- The translated pages in [`docs/readme`](docs/readme) are Orca's, and describe Orca.

## Credits and license

Bloom is built on [Orca](https://github.com/stablyai/orca), by its makers and contributors. Thank you. The website and documentation at [orca.dev](https://orca.dev) are about Orca. Please do not report Bloom's problems to them, but [here](https://github.com/bloomhq-dev/bloom/issues).

The sidebar is written in [Blood](https://github.com/anomalyco/blood), by Anomaly.

Orca is under the [MIT License](LICENSE), copyright (c) 2026 Lovecast Inc. That notice stays with this copy. The compiled sidebar contains Blood code, also under the MIT License; its notices are in [`resources/licenses/blood`](resources/licenses/blood). The notices of other bundled parts are in [`resources/licenses`](resources/licenses).

<!-- DOWNLOAD ADDRESS: change the version here and under Install with every new DMG. The clone command under Build it yourself has the address of the project too. -->

[download]: https://github.com/bloomhq-dev/bloom/releases/tag/bloom-v2027.1.3
