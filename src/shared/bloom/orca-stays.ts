/**
 * The one list of places where a text keeps the name Orca, each with its reason. Every other text says Bloom:
 * bloom-name.ts changes it while building, and `pnpm check:bloom-name` stops at a text that is on neither side.
 *
 * The check stopped at a new text? Read it as the person in Bloom would.
 * - It means this app: make the rule reach it. Most often nothing has to be done here; the check then names the place
 *   that kept it from the rule, such as a text the code looks for (RECOGNISED) or a single word (ONE_WORD).
 * - It means something of Orca itself: add it below, under its reason.
 */

export type Kept = { why: string; where: readonly RegExp[] }

const ANOTHER_COMPUTER =
  /\b(?:remote|paired|pairing|SSH|WSL|another|other|different|that host|execut\w+|connected|selected|reached|older?|newer|updat\w+|servers?|does(?:n['’]t| not) (?:support|have)|has no|can(?:['’]t|not))\b/i

/** Where the English text means Orca itself. Each pattern matches the word Orca alone. */
export const ORCA_STAYS: readonly Kept[] = [
  {
    why: 'the server on another computer runs Orca',
    where: [
      /\bOrca(?=(?:['’]s)?(?: (?:SSH|remote|headless|official|managed|standalone))?[ -]servers?\b)/g,
      /(?<=\b[Rr]emote )Orca\b/g,
      /\bOrca(?=(?:['’]s)? (?:(?!(?:detects|finds|sees|shows|reads|opens|creates|starts|keeps|checks|skills|browser) )[a-z]+ )?(?:is |isn['’]t |was |runs |already runs |installed |running )?(?:set up |reachable )?(?:on|for) (?:\{\{(?:host|hosts|machine|server|label|name|names|value0|target|desktop|computer)\}\}|the (?:other |remote |paired |ssh |selected |execution |executing |destination |connected |workspace )?(?:host|server|vm|machine)|th(?:is|at) (?:host|server|vm|wsl host|ssh host|device|desktop|client)|that (?:computer|machine)|another (?:computer|host|machine)|your (?:ssh hosts?|phone)|(?:an|the) (?:empty )?(?:ssh )?host|it\b))/gi,
      /(?<=\b[Uu]pdate )Orca(?= on (?!this (?:computer|machine|device|mac)|both |your computer))/g,
      /(?<=\b[Uu]pdate )Orca(?= where this workspace)/g,
      /(?<=\bneeds? an )Orca(?= update)/g,
      /\bOrca(?= in (?:this WSL host|\{\{distro\}\}|this distro|WSL))/g,
      /(?<=\b[Rr]uns an? (?:older|newer|previous) version of )Orca\b/g,
      /(?<=\bupdate (?:its|the connected|the paired) )Orca\b/g,
      /(?<=\b(?:bundled|activated) )Orca(?= artifacts\b)/g,
      /\bOrca(?= (?:over the old version|restarts there|app on that computer|in the distro))/g,
      /(?<=\bowner of this bot has to update )Orca\b/g,
      /(?<=\b(?:its|projects need the|run only in the|there and open the) )Orca(?= app\b)/g
    ]
  },
  {
    why: 'another Orca: an older or newer one elsewhere, or one installed beside Bloom',
    where: [
      /(?<=\ban )Orca(?= install(?:ation)? that)/g,
      /(?<=\b(?:another|other|different|this server['’]s|the host['’]s|another version of|paired) )Orca\b(?! (?:surface|window|instance|tab)s?\b)/g,
      /(?<=\b(?<!(?:saved|written) by an? )(?:newer|older|previous) )Orca\b/g,
      /(?<=\b(?:or|for) )Orca(?= clients?\b)/g,
      /\bOrca(?= older than )/g,
      /(?<=\binstall an older version of )Orca\b/g
    ]
  },
  {
    why: 'the account, the cloud and the relay of Orca, which Bloom does not have itself',
    where: [
      /\bOrca(?=(?:['’]s)?[ -](?:accounts?|Accounts?|[Cc]loud|[Rr]elay|sign-ins?|logins?|push service|notification service)\b)/g,
      /(?<=\b[Ss]ign(?:ed|ing|s)? (?:(?:(?:this|that) \w+|your \w+|\{\{\w+\}\}) )?(?:in|out|back in)(?: again)? (?:to|of|with) )Orca\b/g,
      /(?<=\bin Bloom Settings > )Orca(?= Account)/g
    ]
  },
  {
    why: 'the app for the phone, which Orca makes',
    where: [
      /\bOrca(?= [Mm]obile\b)/g,
      /\bOrca(?= (?:app )?(?:for (?:iOS|iPhone|Android|mobile)|on (?:the App Store|Google Play|(?:your|the) (?:phone|iPhone|iPad))))/g,
      /\bOrca(?= app on (?:this|that|your|the) (?:phone|device|iPhone))/g
    ]
  },
  {
    why: 'the app and the bot of Orca in other services',
    where: [
      /\bOrca(?=(?: app| bot)? (?:stays |is |was )?(?:in|from|to|on) (?:Slack|Discord|Telegram|Lark|Feishu|GitHub|Linear|Teams)\b)/g,
      /@Orca\b/g,
      /\bOrca(?= GitHub app\b|['’]s Linear app\b)/g,
      /\bOrca(?= (?:is not|not|stays) installed\b)/g,
      /(?<=\b[Tt]he )Orca(?= app (?:is not on any|on GitHub))/g,
      /(?<=\b(?:Install|approve) the )Orca(?= app\b(?! on this))/g,
      /(?<=\b(?:has to approve|allow list blocks) )Orca\b/g,
      /\bOrca(?= only reads your GitHub)/g,
      /(?<=\(via )Orca\b/g,
      /(?<=\b[Tt]he )Orca(?= app (?:only|stays))/g,
      /\bOrca(?= (?:hosted|has seen in|can['’]t be added to more|leaves any))/g,
      /\bOrca(?= (?:wasn['’]t approved in Slack|is an app for AI assistants|can then set up assistants|is allowed at))/g,
      /(?<=\b(?:no longer trusts|company allows|limited|[Aa]llow|has to allow) )Orca(?= (?:once|to certain people)|\.)/g
    ]
  },
  {
    why: 'the project Orca, its makers, pages and catalog of plugins',
    where: [
      /\bOrca(?= (?:team|company|docs?|documentation|website|repository|repo|official)\b)/g,
      /\bOrca(?=(?:['’]s)?(?: official)? (?:marketplace|catalog|plugin directory|plugin safety list)\b)/g,
      /(?<=\b[Oo]fficial )Orca\b/g,
      /(?<=\bmanaged by )Orca(?= and cannot be removed)/g,
      /(?<=\b[Bb](?:ased|uilt) on )Orca\b/g,
      /\bOrca(?= is open source| on GitHub)/g,
      /(?<=\b(?:improve|[Ss]tar|support|contribute to) )Orca\b/g,
      /(?<=\bdevelopers find )Orca\b/g
    ]
  },
  {
    why: 'a version number of Orca, which servers, phones and plugins compare',
    where: [
      /(?<=\()Orca(?= \{\{value\}\}\))/g,
      /(?<=\bActive version: [^]{0,80}\()Orca\b/g,
      /(?<=\brequires a different )Orca(?= version)/g,
      /\bOrca(?= (?:\d+\.\d+|older than \d))/g
    ]
  },
  {
    why: 'the name of a font',
    where: [/\bOrca(?= Nerd Font)/g]
  },
  {
    why: 'a mark by which chats, servers and the phone app know a line; the window does not show it',
    where: [
      /(?<=\[)Orca(?=: |:$| rules update\b| event\b| sent this\b| agent ")/g,
      /(?<= \()Orca(?= agent )/g
    ]
  }
]

/** On the page that Bloom serves to a phone: the app around it is Orca's. */
export const ORCA_STAYS_ON_PHONE: readonly Kept[] = [
  {
    why: 'the app for the phone, which Orca makes',
    where: [
      /(?<=\b(?:[Uu]pdate|[Ii]nstall|[Gg]et) (?:the (?:new )?)?)Orca(?= (?:app|from Google Play|\{\{version\}\})\b)/g,
      /(?<=\b[Gg]et )Orca(?= \{\{version\}\})/g,
      /(?<=\b[Uu]pdate to )Orca(?= \{\{version\}\})/g,
      /\bOrca(?= \{\{version\}\} (?:is available|update))/g,
      /\bOrca(?= is now on Google Play)/g,
      /(?<=\b[Uu]pdate )Orca(?= to open this workspace)/g,
      /(?<=\b[Kk]eep )Orca(?= open)/g,
      /(?<=\b[Aa]llow )Orca(?= (?:to add photos|notifications))/g,
      /(?<=\bturned off in )Orca\b/g,
      /\bOrca(?= (?:needs (?:iOS|Android)|can['’]t run on this device|silent notifications))/g,
      /\bOrca(?= (?:closed unexpectedly|hit a recoverable))/g,
      /\bOrca(?= (?:is re-dialing|closed the stale session|started Relay))/g,
      /(?<=\bNot sent before )Orca\b/g,
      /(?<=\basked )Orca(?= to retry)/g
    ]
  },
  {
    why: 'the project Orca, its makers, pages and catalog of plugins',
    where: [/\bOrca(?= (?:source code|on X)\b)/g, /(?<=\bSend report to )Orca\b/g]
  },
  {
    why: 'the account, the cloud and the relay of Orca, which Bloom does not have itself',
    where: [/(?<=\bCan['’]t reach )Orca\b/g]
  }
]

/** A host or runtime of Orca is this app, unless the text is about another computer. */
export const ORCA_HOST: Kept = {
  why: 'the server on another computer runs Orca',
  where: [/\bOrca(?= (?:hosts?|runtimes?|clients)\b)/g]
}
export const meansAnotherComputer = (text: string): boolean => ANOTHER_COMPUTER.test(text)

/** Inside the places above, but still this app. */
export const THIS_APP_AFTER_ALL: readonly RegExp[] = [
  /(?<=\bShare this )Orca(?= server)/g,
  /(?<=\bthis machine['’]s )Orca(?= (?:server|runtime))/g,
  /(?<=\bthis machine(?:['’]|\\u2019)s own )Orca(?= runtime)/g,
  /(?<=\bconfigured in )Orca\b/g,
  /\bOrca(?= runtime (?:server|metadata)\b)/g,
  /\bOrca(?= (?:desktop )?(?:app )?(?:installed |running )?on this (?:machine|computer|mac)\b)/gi,
  /(?<=\boutside )Orca\b/g,
  /\bOrca(?=['’]s browser for\b)/g,
  /(?<=\bsign-in in )Orca\b/g,
  /(?<=\binstall a newer )Orca(?= version)/g,
  /\bOrca(?=['’]s other (?:window|tab)s?)/g
]

/** Never words for a person, whatever stands around them. */
export const PATH_OR_HEADER: Kept = {
  why: 'a path, a file, a header or an address',
  where: [
    /(?<=[/\\_.#$])Orca\b/g,
    /(?<=\bX-)Orca(?=-)/g,
    /\bOrca(?=[/\\_]|\.(?:app|exe|dmg|desktop|yaml)\b|(?:['’]s)? [\w ]+\.app\b(?! was not found))/g
  ]
}

/** Files whose texts are left as they are. */
export const FILES_LEFT: readonly Kept[] = [
  { why: 'the names of this app are made there', where: [/\/shared\/bloom\//] },
  {
    why: 'sentences by which this app, old chats, servers and the phone app recognise a message; the window translates them',
    where: [
      /\/(?:agent-session-restart-continuation|bot-created-kickoff|orca-dispatch-status-prompt|dispatch-brief-pointer|windows-brief-pointer-sandbox-hint|agent-session-continuation-source-title|antigravity-orca-context-prefix|recent-chats-title|ai-vault-scan-issue-copy)\.ts$/,
      /\/shared\/host-copy\//
    ]
  },
  {
    why: 'skills are documents of Orca, compared with the ones on GitHub; the lists in Bloom have texts of their own',
    where: [/\/(?:skills\/guides\/|bundled-skill-(?:guides|sources))/]
  },
  {
    why: 'descriptions for makers of plugins, which Orca publishes',
    where: [/\/plugins\/(?:authoring|manifest|declarative|kit|types)\//]
  },
  {
    why: 'programs written out as text for shells, agents and other computers, which recognise their own older versions',
    where: [
      /\/(?:shell-startup|shell-readiness|local-pty|managed-extensions|installation\/scripts|telemetry)\//,
      /\/main\/cli\/(?:wsl|launchers|appimage)\//,
      /\/(?:agent-view-mod-source|agent-status-plugin-source|hermes-managed-plugin-source|setup-runner-script-text)\.ts$/,
      /\/(?:pi|amp|opencode2?|hermes)\/.*(?:extension|plugin)/
    ]
  },
  {
    why: 'notes for developers on how an agent shows its state; no window shows them',
    where: [/\/agent-state-rules\//]
  },
  {
    why: 'not in the app: tests, examples and measurements',
    where: [/\.test\.|fixture/, /\/cli\/bot-(?:automation|orchestration)-eval\//]
  }
]

/** One word alone is mostly a folder, a key or an ID, so it is left. In these files it is a word for a person. */
export const ONE_WORD: readonly RegExp[] = [
  /\/main\/backend\/backend-hosted-browser\.ts$/,
  /\/main\/telegram\/telegram-outbound-files\.ts$/,
  /\/native-chat\/move\/use-native-chat-moved-place\.tsx$/,
  /\/shared\/orchestration\/mailbox\/sender-address-name\.ts$/,
  /\/main\/bots\/items\/bot-items-mail-text\.ts$/,
  /\/main\/bots\/soul-memory\/bot-memory-journal\.ts$/,
  /\/main\/bots\/tool-oauth\/bot-tool-oauth-(?:sign-in|discovery)\.ts$/,
  /\/main\/claude\/theme-sync\/claude-code-theme(?:-sync)?\.ts$/,
  /\/main\/external-conversations\/(?:local-connector-replies|slack-mirror-cloud)\.ts$/,
  /\/main\/lark\/lark-host-service\.ts$/,
  /\/main\/telegram\/telegram-reply-drain\.ts$/,
  /\/(?:structured-agent-session-mobile-attention|mobile-push-delivery-policy|push-dispatcher|teammate-view-browser-host)\.ts$/,
  /\/shared\/bots\/items\/bot-item-actor-name\.ts$/,
  /\/shared\/connectors\/connector-failure-copy\.ts$/,
  /\/queued-message-edit\.ts$/,
  /\/host-access\/use-native-chat-host-outage\.ts$/,
  /\/(?:native-chat-mcp-server-text|mobile-native-chat-mcp-server-copy)\.ts$/,
  /\/web\/preload-api\/app\/web-app-api\.ts$/,
  /\/remote-pairing-copy\.ts$/,
  /\/browser-page-load-error\.ts$/,
  /\/renderer\/src\/(?:main|pet-window|popout|space)\.tsx$/,
  /\/cli\/orchestration\/recovery\/orchestration-mutation-recovery\.ts$/,
  /\/profile-cloud-callback-page\.ts$/,
  /\/linux-lid-sleep-assertion\.ts$/,
  /\/plugin-save-as-download-mark\.ts$/,
  /\/shared\/bots\/create\/bot-proposal\.ts$/,
  /\/(?:general-search|repository-git-worktree-search-entries)\.ts$/
]

/** A word alone that names Orca itself, or that no person reads. */
export const ONE_WORD_LEFT: readonly Kept[] = [
  {
    why: 'while the app runs, the name of the app itself goes in its place, such as Bloom Dev',
    where: [
      /\/main\/window\/(?:own-app-name|main-window\/main-window-close-lifecycle)\.ts$/,
      /\/main\/tray\/(?:system-tray|mac-menu-bar-child)\.ts$/
    ]
  },
  {
    why: 'the name by which other programs and services know this app',
    where: [
      /\/main\/codex\/app-server\/codex-app-server-(?:handshake|session)\.ts$/,
      /\/(?:codex-model-list-discovery|codex-backend-auth|omp-managed-runtime|spawn-environment)\.ts$/,
      /\/main\/jira\/(?:authenticated-request|cloud-gateway)\.ts$/,
      /\/orcad-release-age-policy\.ts$/,
      /\/git-process-env\.ts$/
    ]
  },
  {
    why: 'a folder, a key or a wallet that is already there under this name',
    where: [
      /\/linux-browser-kwallet\.ts$/,
      /\/managed-policy-reader\.ts$/,
      /\/daemon-host-relocation\.ts$/,
      /\/macos-native-provider-paths\.ts$/,
      /\/orca-root-trace-read\.ts$/,
      /\/dev-instance-identity\.ts$/,
      /\/windows-mobile-firewall\.ts$/
    ]
  },
  {
    why: 'the project Orca, its makers, pages and catalog of plugins',
    where: [/\/plugin-display-name\.ts$/, /\/HelpMenuItems\.tsx$/]
  },
  {
    why: 'a version number of Orca, which servers, phones and plugins compare',
    where: [/\/client-environment-info\.ts$/]
  },
  { why: 'the animal', where: [/\/marine-creature-names-primary\.ts$/] }
]

/**
 * Texts the code looks for elsewhere. This build writes and reads these, so both sides change together. A text that may
 * also come from a server, the phone app or saved data, and that matters there, belongs in RECOGNISED.
 */
export const SAME_BUILD: { constants: readonly string[]; texts: readonly RegExp[] } = {
  constants: [
    'BACKEND_OUTCOME_UNKNOWN_MESSAGE',
    'FOREGROUND_BACKLOG_WARNING',
    'PTY_ALLOCATION_HINT',
    'SIGN_IN_NEEDED',
    'TERMINAL_HOST_CAP_HINT',
    'UNKNOWN_FAILURE',
    'UNREADABLE_SESSION',
    'UNSAVED_DRAFTS_REMOVAL_REFUSAL',
    'USER_COMPOSING'
  ],
  texts: [
    /Could not read Orca runtime metadata/,
    /only available in the Orca desktop app/,
    /Orca disconnected/,
    /^'Orca Home'$/
  ]
}

/** Texts the code looks for that may come from an Orca, or are not for a person. */
export const RECOGNISED: readonly Kept[] = [
  {
    why: 'sentences by which this app, old chats, servers and the phone app recognise a message; the window translates them',
    where: [
      /Orca couldn't create the branch\. Check this repository/,
      /Accounts for this WSL host are managed in the Orca desktop app/,
      /Claude Code CLI not found\. Install Claude Code/,
      /Orca moved this checkout aside and may already/,
      /Orca could not check this workspace for uncommitted/,
      /Orca could not confirm this chat stopped\. Continue it yourself/,
      /Orca moved this worktree to a Windows folder; this one is kept/
    ]
  },
  {
    why: 'a folder, a key or a wallet that is already there under this name',
    where: [/^'Orca Dev'$/]
  },
  {
    why: 'an error that only a mistake in the build can give',
    where: [/is not bundled in Orca|Shiki backend is disabled in Orca/]
  }
]

/** Lines in native programs and in files the app ships as they are; no build changes those. */
export const SHIPPED_AS_IS: readonly Kept[] = [
  {
    why: 'while the program runs, it puts the name of the app itself in its place (OwnAppName)',
    where: [/PermissionWindowCopy\.swift:/, /OwnAppName\.(?:swift:|named\("Orca)/]
  },
  {
    why: 'a folder, a program or a mark that is already there under this name',
    where: [
      /Orca(?: Agents)?\.(?:app|exe)|\/Orca\b|Orca Agents"|join\("Orca"\)|Managed by Orca|name=Orca/,
      /name="StablyAI\.Orca/
    ]
  },
  {
    why: 'a line for a log, when a helper is started by hand',
    where: [/must be launched by Orca in app-agent mode/]
  },
  {
    why: 'Bloom is built for the Mac; these parts are for Windows and Linux',
    where: [
      /^native\/(?:windows-|computer-use-(?:linux|windows)\/)/,
      /^resources\/(?:linux|win32)\//
    ]
  },
  {
    why: 'the project Orca, its makers, pages and catalog of plugins',
    where: [/^resources\/plugins\/launch\//]
  }
]
