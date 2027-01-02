# Orca UI Style Guide

UI rules for Orca. Token values live in `src/renderer/src/assets/main.css` (canonical); this file documents _roles and rules_, not values.

The identity is **monochrome and quiet**: neutral grays carry the chrome, color is reserved for state (selection ring, destructive, git decorations). Orca mostly hosts other tools (Monaco, xterm, Markdown previews), so its own UI should recede and frame. When in doubt:

- Reach for **muted/accent/border** before color.
- Reach for **CSS variables** before hardcoded hex.
- Match the nearest **shadcn primitive** before writing custom CSS.

## Bloom: what the owner decided

These rules come from the owner using Bloom. Where another rule in this guide or its deep dives says something else, these win. A new wish of the owner wins over both: then update this section in the same change.

1. **Calm first.** Show a thing once: what is in the top bar is not repeated in the sidebar. No control without a use, and no two controls for one thing.
   - A label under the pointer never repeats what already stands there, and never stands over an open pop-up. Only a sign without words has one, and not while its own pop-up is open.
2. **Leave the rest alone.** Do not move or restyle what was not asked for. The top bar stays as it is.
3. **Do not take over the screen.** Confirm in a small popover beside the thing itself, without dimming the window (`bots/core/BotDeletePopover.tsx`). Never take the focus from where the person works, and never move content under the pointer.
4. **Align.** In a list, texts share one left edge, and times, counts, check marks and arrows share one right edge. Measure it.
5. **Fold arrows.** The whole header folds, by mouse and keyboard. The arrow always shows, down while open and right while folded. The fold is remembered, and nothing stops running because of it.
   - A panel with its own box and header (Terminal): at the right edge of the header, as far from the edge as the buttons in the header of its neighbour.
   - A section title in a list (Bots, Projects, Recent sessions): right after the text, because buttons stand at the right.
   - A bot or group in the list: at the right edge of its second line ("3 workers busy"), under the time or the count of questions, which stand on the first line. The second line ends before the arrow.
   - A row in a list ("6 finished"): at the right edge, under the check marks. A chat's arrow comes there under the pointer, in the place of its time.
   - All arrows at the right edge of the list have one size, line and colour, and one middle line with the check marks.
6. **Section titles look the same:** same size, weight and softer colour, no icon.
7. **Room follows content.** A panel or popover is as high as what is in it, up to a maximum, and then scrolls. No reserved empty space. A folded part gives its room to its neighbours, Bots first.
8. **Spacing** is small and even. Things that belong together stand close together.
9. **No signal that needs explaining.** Say it in words or with a time: no bare coloured dot, and bold is not a signal on its own. A state has the one sign of the table below, everywhere, and what needs the owner always stays visible.
10. **Text is for people:** what happened, never commands or tool calls. Icons of agents keep their own colour.
11. **Questions** can be answered where they are read, with one click or typed text, and close everywhere at once.
    - An edit that waits for approval shows on the approval card only; its step in the Execution card names it and shows the change after the answer.
    - The answer for this once is the coral main button. A wider one ("Allow for this session") and Deny stay grey, so the wider one is never the button that stands out.
    - A bot named in a sent message is coral, like other links to a bot; never blue.
12. **Buttons of a panel** stand in its header or tab row, never loose over the content. A button never changes its meaning by itself: Split Right and Split Down each have their own place, and in a narrow row they go into the ... menu together.
13. **A split is separate cards.** Each part has its own border and rounded corners, with the same space between the parts as around them, and no line. That space resizes the parts: a resize pointer and a short grip show it under the pointer. Splits inside a terminal tab, and in the Terminal panel, keep their line: no card in a card. Every part, also an empty one, has Split Right and Split Down right before its ... menu, and closing a part gives its room to its neighbour. No part gets smaller than 240px by 200px by splitting or resizing; a button that would do that is dimmed and says why.
14. **Watching an agent work.** What an agent does outside its chat, now in the built-in browser and later in Mac apps, shows the same way:
    - **A page opens as a card of the right sidebar,** "Browser", with the head, fold and spacing of Terminal and Artifacts, never as an item in the row on top. In a bot's Home Chat and in a workspace. No page, no card (`lib/browser/card/browser-card-rules.ts`).
    - It opens by itself with a page, also of an agent, and never takes the keyboard from the message box. It folds by itself when the agent is done: its turn ended and it left the page alone for a short while. A folded page is as it was, and the agent's commands still reach it.
    - It never folds by itself once the person opened the page, clicked, scrolled or typed in it, took over, or opened the card. What they look at is not replaced by a page of an agent. Folded by hand it stays folded for that page.
    - Only a click of the person opens a closed sidebar. An agent never does: a label ("Browser, live") in the row above the message box, right of the running button, brings the person to the page and leaves by itself.
    - With an open page the sidebar has its own, wider width, remembered apart. A page an agent opened is laid out for a screen and scaled. More pages stand in a small list by the address.
    - Outside the sidebar a click on the label opens a window over the chat, never over the whole app. It first leaves the message box free, keeps its place and size, and stays inside the chat. Escape makes it small.
    - The window shows the real page, only watched until the person presses Take over. It is scaled, so opening or resizing never changes the page under the agent.
    - One line says what the agent does, in words. It names the field, never what is typed.
    - A page an agent uses has one sign everywhere, in the window, a split or its own tab: a soft coral glow along its edge and on its tab (`--agent-page-accent`, the accent). Its line stays faint and it breathes slowly, so it never looks like an error, which is raspberry with an exclamation mark. It goes when the person takes over.
    - Taking over holds the agent back for real, and says so in the window and the label until the person gives it back.
    - Small keeps the label, close lets it go; neither closes the page or stops the agent. The same controls stand under the page when it is put beside the chat.
    - A browser the person pops out themselves ("Pop out", "Browser in a window") gets the same window, but over the whole app: one at a time, used at once, with its own address row; it stays while they go to other chats and pages until they close it or put it back, and the page never loads again. When an agent uses that page, the rules above hold there too.
    - **Popping out leaves nothing behind:** no tab, no empty pane, no note where the page was. A pane that held only the page goes and its neighbour takes the room. Its bar has every place for the page, in this order: beside the chat, "Open in a tab" (always a real tab in front beside the other tabs, wherever the page came from), "Show in the sidebar" (only where there is a Browser card), and the cross. Closing the window keeps the page in the list of the card, or as a quiet tab where there is no card, and opens no split. After a restart the window is back with its workspace.
    - **A web link has four places,** with the same signs and words wherever a link is clicked: In a window, In the sidebar, In a tab, System Browser, in that order. Where there is no Browser card, Beside the chat stands in place of In the sidebar. A split stays possible through the ... menu of the page. The first click asks; after that a click uses the place chosen last, and a right click shows all four. Every new choice gets a notice with Undo. Cmd+Click (Ctrl+Click) is the system browser. A new page never takes the place of one that is open: that one goes to its tab as it is, with what was typed in it (`http-link-destinations.ts`). A page never opens behind something: an enlarged visual closes for it, and a link in a dialog goes to the system browser.
    - The Pop out button carries its name until it was pressed once, and is a sign like its neighbours after that.
15. **Check every change** in Studio, light and dark, in a low and a narrow window, and by keyboard.
16. **One row per server.** Of another server the list of bots shows only the main one: its group, or a bot the person chose. The bots on this computer are all listed.
    - The row of the main one has the arrow of every other bot, at the same place. Folded is the default; it is remembered per server. Open, the bots stand under it on the tree lines, one line each: picture, name, and at the right the count, the sign or the time, who waits first. A click opens the bot, and it stays where it stands. Its card and menu are those of a full row. When the main one is a bot, its own arrow is for its chats, and a line under those ("7 more on Server two") opens the others.
    - Folded, that row speaks for those behind it, with one sign: a question first, then a failure (also of a worker), then work. The count is all their questions, also those asked in the room, each once. The second line says who ("Coder needs you"), unless the main one asks itself. Open, each line says it itself and the row does not repeat it.
    - While folded, what is open, pinned, found by search or just renamed is listed too. When the main one is not listed, none is hidden.
    - "Separate rows" gives each bot of the server a full row, right below the main one and never spread over the list; a pinned one and one in another folder keep their place. "Under one row" is the way back. It is one switch: in the card, at the right above the bots, and in the menu with the same words. It stands on the main row, and while the rows are separate on each of them. A notice says what happened and has Undo.
    - Which row is the main one is chosen in the menu of a row: "Put the others under this". Bot options has none of this, so nothing stands there twice. All of it changes only this app, never the server. The phone still lists every bot.
17. **The player** is a panel like Terminal, left or right as the person sets it, and off until then. It shows YouTube's own page and changes nothing in it. That page is one element at the root of the window, drawn over the panel's place (`PlayerPageHost.tsx`), so folding, moving and another page never load it again. Folded, its line has pause, the title and next. Without a height of its own it folds in a low window before the lists or another panel get short.
18. **What a click does, the same place undoes.** A switch keeps its place and says what the next click does. Whoever hides or moves rows also gets a short notice with Undo.
19. **One card for a group,** wherever it is: its name, the last news, then its bots, who waits first, each with its state and a click away. For the main one of a server those are all bots of that server. Under a bot that waits stands each thing it waits for, in a line with where it is asked, a click away. **What a number counts can be found with one look:** the Home tab of a group lists on top what waits in any chat of its bots, and says that nothing needs you only when the number says so too.
20. **One menu for care and cost, model, thinking and context.** It opens from the model button of a chat (`components/care-dial/`, `native-chat/session/options/menu/`). Light, Balanced, Thorough and Your own stand at the left, the models at the right, a line between them. Under both stands the name of the model with Fast and Ultracode, then Thinking and Context beside each other, the line between those exactly under the line above. The steps also lead the model list of a new chat and of a bot.
    - The row at the button has the makers' signs and the name of the maker at the left, then the search under the models, and Options at the far right. The box has one width for every maker and the name stands beside the signs, so a change of maker never moves a sign from under the pointer.
    - An agent without steps, and a chat under 578px, has one column: steps, what is on, models. Without steps the models take the whole width, names alone in two columns.
    - Thinking and Context are each one field with a heading and one short sentence under it, which follows the pointer. A larger context is a wider button. More than five choices take a second line, and none runs over its field. A model with one level says so and the field keeps its height. A sentence about a level is true for each maker: the least and the most are said only of the level that stands at that end, and a level Bloom does not know says what its maker says, or nothing.
    - The line beside a model is what its maker or the catalog says of it. Bloom writes none itself.
    - The button says the step with its lotus, or else the maker's sign, the model and the level, and the context only where this chat has one of its own.
    - Each step says what it really runs: model, level and workers, from the one table `src/shared/care-dial/care-dial.ts`. Never a fixed text about it.
    - The two sides follow each other. Also in an open menu: after a press on a step the models and Thinking show what the chat runs. A step marks its model with its lotus, an own choice has a coral check. A model, level or context the person picks leaves the step, and stays theirs until they turn the dial: a step is never guessed from the model.
    - Your own is the last own choice for that agent program, with its level and context. It is there only when there is one, and one click puts it back whole.
    - A new install starts on Balanced. One that was there before stays as it was, and an own choice has no limit on workers.
    - The chosen step has the coral ground of a selected row. A coloured ground slides only from a place it really had (`ui/sliding-ground.tsx`), and not at all when the computer asks for less movement.
    - Arrows, Enter and Escape work in the menu; the right arrow or typing goes to the search. Press the button, slide to a row and let go picks it. In a low window the menu scrolls and the row at the button stays.
    - Context shows only the sizes the model has, and its one size where there is no choice. "Recommended by" stands only where the maker says so. A size counts for this chat; the Team page is the start for new ones. Claude and Codex take it when they start, so a running chat says that it waits, and is never restarted for it.
    - Options opens the Team page.
    - No line about estimates until there is a real number to show.
21. **The space between panels resizes them**, everywhere the same: a resize pointer and the short grip of a split under the pointer, a full line on keyboard focus. Beside the left and the right column it is as long as the whole column. Above Browser, Artifacts, Player and Terminal it moves room between the nearest open panel on each side; where nothing can move, it is not there.
    - A panel keeps the height the person gave it, also over a fold and a restart. A double click gives both panels their automatic height back.
    - In a drag a panel stops at its least height and folds when the pointer goes on. In a low window panels shrink by what they can spare, then fold one by one (Player, Artifacts, Terminal, Browser), and all come back with the room. Never half a line.
    - What is inside uses the room: a larger picture and more small ones, more lines in the terminal. A shell hears its new size once, at the end.
    - Arrows move 16px, with Shift 64px; Home and End go to the least and the most.

22. **Where you were.** A chat always goes on at its end. Two things are kept apart: where the person last was, and what they never saw.
    - **Where they were** moves along with everything they do there: scroll, type, send, press something, also while a pin stands. Once new things push it out of view it stands still, and the pin says "You were here, 9:12" and "8 new". The pointer moving over the chat also moves it, but not once it is out of view: that may only be somebody coming back.
    - **Seen** is what stood on screen for half a second while they did something there, in any order; or for two seconds while they did nothing, when they go on within 2 minutes, here or with a press elsewhere in Bloom: a full screen takes a minute to read. Not what flew by in a jump, and not what passed while Bloom was not in front.
    - Once they do something again, the pin never names the old place. It then says only "8 new", for what they never saw above the view, and is gone when there is none.
    - A click goes to the first of it, under a thin line: "You left here, 9:12", or "Not seen yet" when they were not there last. In an answer the line stands between its paragraphs. The line stays, in grey once all was seen, and is only put in or taken away out of view.
    - The pin stands at the top right: a bookmark in coral, its words, and a cross that counts all as seen. The count is messages and cards, not the steps of a card. In a narrow chat only the sign and the count. It does not blink, says each place once to a screen reader, takes no focus, and lets the wheel through.
    - One button goes to the end: "8 new below" while something unseen stands below, "1 question below" when one waits there.
    - The chat is read, and its bot no longer bold, when the end was looked at by somebody present, not when the chat shows. Present is: Bloom in front on a lit screen, and used in the last 2 minutes. That is apart from the pin.
    - It is the same in a room with several bots. It is kept per chat on each device, in Bloom's own storage (`attention/chat-left-off.ts`), over a restart, and never sent to a server: another Mac has its own place. Terminal tabs have none.

23. **Run on a command.** A finished shell block in a bot's answer has Run, first in the row of Copy: it comes when the answer ends, and may not take the place of Copy under the pointer. It puts the command in the Terminal panel, on the chat's own computer and in its folder, and only a press of the person does that.
    - On a server the button names it, "Run on north-1". When it cannot run it stays there, dimmed, with the reason in the tooltip.
    - One plain line runs at once. Several lines, a long line, a command that is cut off, scrolled out of sight or lost in a high block, `~` where that is Bloom's own home folder, or something that can do harm first shows a small popover by the button: where, the folder, the whole text, why it asks, Cancel (which has the keyboard) and Run. What was read is what runs: when the answer or the computer changes meanwhile, the popover goes.
    - The button then says "Sent to the terminal" for a moment, never that it worked; the terminal shows that.
    - Not in the person's own text, files, diffs, other languages, an answer still being written, or a chat that came from outside. The list of harmful commands (`run/shell-command-dangers.ts`) is a help, not a guard.

24. **Each computer on one line.** The pop-up of CPU, RAM and Disk shows a name and three short bars with their number; the names of the columns stand once above them (`components/status-bar/resources/computers/`).
    - Calm is neutral. Amber with a word only for memory or disk of 90% and more ("95% full"), and for a CPU of 90% and more on average over at least a minute ("97% busy"). The bar at the bottom of the window follows the same limits.
    - A click opens the details under the line, one computer at a time: the three again in full, then at most five that use the most now, named as the person knows them. Only the open computer is asked for its programs.
    - Memory in use means one thing everywhere: what Activity Monitor calls "Memory Used", and on Linux all that is not available.
    - A computer with two servers is one line, once it is certain; until then both show. The name the person gave wins.
    - What is not known is a dash with a reason, never a guess. A server that is off keeps its line, grey, with "Off since 14:10".

25. **Usage says it in words first.** Every limit says when it runs out at this pace, or that it lasts, in the pop-up and on the page with the same words (`status-bar/usage/limits/forecast-words.ts`). "Used up" is only for a limit that has nothing left now; a forecast says "runs out". In the pop-up and the chart coral carries what is used and grey what belongs to nobody. In the pop-up amber starts at 85%. The pop-up and the page show the same agents: every one that is connected on that computer, also without a reading, and none that is not.
    - On the page every account is one row and every limit one line of it: name, bar, percent, reset. Bars, percents and times each stand under one another. Used up comes first, then what runs out, soonest first. Rows keep their places under the pointer.
    - In that list a bar is grey, and only trouble has colour: raspberry for used up, with "free again", and amber stripes over the rest of the bar, with the words under it, for a limit that runs out before its reset. An account without trouble says so under its name. Money without a whole, and tokens, are a line without a bar.
    - A limit of one model stands right under the week, under the name the agent gives it, on the page, in the pop-up and in the list of accounts. One model that is used up never makes the agent used up. The bar at the bottom keeps to the week; the model joins it from 85%, when it is used more than the week.
    - No dollars for a subscription. Only money that is really left is shown, such as RouterPlus or a Token Pass; less than a cent is "under 1 cent". A spending limit of RouterPlus is left out while there is no credit to spend, and two rows of it become one only where both use the very same key.
    - Tokens are shown in full: input, output, cache read, cache written, reasoning and the total. What an agent does not tell is "not known", never 0, and tokens of different agents are never added up.
    - An estimate says so, with "about" or in the line under it. Nothing is read from the agents' logs without the one switch on the page.

26. **Who works, with which agent and model.** A bot with busy workers never says "Idle": its card says "north-2 · 4 workers busy" and names them (`components/bots/work/busy/`): sign of the agent, task, "OpenCode · DeepSeek V4.1 · RouterPlus", how long, tokens so far. The bot itself first, then the newest job; six, then "3 more". A click opens that session.
    - In the sidebar, also one level under a server's one row, only sign, task and time. Folded is the start there, and it is remembered.
    - The card of an item says each agent and model once, "2 × Claude · Opus 5.6", with their tokens, and lists no workers.
    - Model, company and tokens stand only where that computer tells them: else nothing, or "model not known" once in a card. No sum over different agents, nor one that misses a worker.
    - Time counts from the start of the job. After 20 minutes without a word, "quiet for 40 min" stands under it in the muted colour: it may still be at work.
    - Pointing starts no count: each computer counts its running work by itself once a minute, and answers from memory.

27. **Who works on which model has one page.** Team, in the sidebar, shows it from top to bottom: who does what, the bots on each computer, the room left, and More for workers, folded (`components/team/`).
    - Opening it writes nothing. It shows what is used now, also when that was chosen somewhere else; only a pick of the person changes something, and never a key or an account.
    - Every model is picked with the same picker, with Light, Balanced and Thorough on top. What follows something else says so in words, "Same as above" or "Same as their chat", with the model softly after it. A model of its own is shown in full, with the company it runs through when that is known: "DeepSeek V4.1 · RouterPlus".
    - Each computer stands there once. A choice at the top also goes to the servers that did the same until then, and the title names them; a server with a choice of its own keeps it, says "Has choices of its own" and offers "Use the same as above".
    - Context has one row per model, with the steps and bots that use it under the name, because the size belongs to the model and not to the step. It offers only sizes the model and its agent can take; a model without that choice has no row. "Standard" means Bloom gives no size along and the agent decides. The ring in a chat counts against the chosen size.
    - What a server's version cannot do stands there once, grey with a lock: "needs a newer version on north-2". Nothing is changed in a way around it. Nothing is shown of what somebody does not have: no bots, no room left, no servers.

28. **What a bot may do with a service** is chosen in one place, the page Services (`components/services/`): Nothing, Read only, Ask me first, All, in that order and with those words everywhere. Other places only link there. Every promise on it names where it ends, and what the choices do not cover stands under Outside these rules. Only a window of Bloom on that computer chooses, and the devices the owner lets choose. Adding goes through the page Find, opened from Services and never a row in the sidebar: only what Bloom can connect or already has, drawn without asking anything outside, with the signs the app carries or a letter. Its signs walk to their place once and then stand still, or stand still at once with reduced motion.
    - The page works for everybody. By service and By bot show the same facts.
    - A bot from before the choice says "As before" and keeps all it has; a change of one service changes only that one. A new bot starts with nothing.
    - It says what it cannot hold back under "Outside these rules": the services of the person's own Claude or Codex, and files, commands and sign-ins on the computer.
    - A question shows exactly what is sent, the same card on the page and above the message box of the bot's chats. Deleting, and a tool that does anything it is told, have no wider answer.

29. **Cloud machines stay out of sight until somebody connects one.** Without a key the only trace is the page Cloud machines in Settings: no choice, no tab, no button, and nothing is asked. With a key:
    - Where work runs is chosen where it is given: "Run on" for a new workspace, "Workers run on" beside the place under the chat, for every job or only the next. Both lists have two groups, "Your computers" and "Cloud machines", and each place has its sign, its name and one short line: "10 at a time, ready in about a minute". The rest, such as 3 minutes the first time, stands in a tooltip that is also read aloud. Only connected providers are in it. From the second on they stand behind one row, "Cloud machines", with the chosen one under its name: pointing at it, a click or the right arrow opens their list beside it, with "Add another" at the bottom.
    - The first time in a project one question says that the code goes to that company. `.env` and ignored files stay home unless ticked. Until the answer nothing is made.
    - What runs stands in the tab Cloud of the pop-up of CPU, RAM and Disk (`components/cloud-machines/`): the job's name, what it does in words, since when, and the cost as the provider tells it, with the sum on top. Sleep, Wake, Delete and Stop all are there.
    - A machine sleeps after 15 quiet minutes, never while its agent works. Bloom never deletes one by itself; Delete brings home what was not saved first, and keeps the machine when that fails.
    - It has the provider's name everywhere, "On InstaBox", never an id or an address, with its own icon beside it (`CloudProviderLogo`).
    - Its card in Settings begins with the numbers the provider told, then one line per choice. Only who pays, that code leaves the computer, and that a limit at the provider alone holds for certain are said there.
    - A bot that needs one puts the card for the key in its own chat; nobody is sent to Settings. The field is only in a window on the bot's own computer. On a phone, a paired computer and in a chat where people from outside write, one line says where to go. The key never enters the chat; the bot hears "connected" and the number of machines. The logo, the field, the words and the buttons share one left edge, with a line from edge to edge under the header in every state. Copy prompt gives an agent with a browser the steps, never the key; the facts of a provider's key stand once, in `cloud-keys.ts`.
    - Nobody leaves the page. Each of Claude's three steps has Run, which opens one small terminal under them, and a tick once its command ended well; the last tick is the provider's. That terminal is private (`private-terminal/`): in no list, saved nowhere, read by no agent, gone when closed. Its line promises only what Bloom itself does.
    - A token that is there is not one that works. Bloom says "InstaBox has a token of Claude" and that it sees only the name, never that Claude signs in by itself. Replace beside it opens the same three steps, which then close only after the third command ended well; "Take it back" is in Settings only. Once a machine says that Claude refused the token, the card, Settings and the list of what runs say so until it is replaced or a later turn goes well. A bot that is asked for the card again shows it again.
    - The provider's site opens beside the card in Settings, below it in a narrow window, and agents do not find it. In a chat it opens in the browser card. There the person's first press on the page for keys takes it from the agent until they give it back.

30. **Reply comes first under a message.** The arrow with the word, before Copy, under answers and the person's own messages. It always shows under the newest answer; under older ones it comes with the other buttons. In a narrow chat only the arrow stays, and only then it has a tooltip.
    - One word for one thing: a selected part of an answer offers Reply too, for only that part, and so do the right-click menu and the key. "Add to Chat" stays for text that is no message of this chat.
    - The quote stands above the message box with its arrow in coral, and the cursor is in the box. The cross or Escape takes it away.
    - Several parts can go in one message. Each next part comes under the others as one line with the name, its words and its own cross; three lines show, the rest scrolls. Escape takes the newest. Reply on a whole message takes the place of an earlier whole one and leaves the parts.
    - The agent gets the quotes in that order, then the words. In a room every quoted bot is asked, unless the words name somebody.
    - In the sent message each quote is one line. A click goes to the original, also when that has to be loaded first, and rings it for a moment.
    - The agent gets the beginning of the message, a selected part in full, and more of a message from before a summary, because it no longer has that one.

31. **Who runs the model is always said.** OpenCode is the program; the provider's name and own logo stand with the model everywhere. An account is named ("RouterPlus · Work") only where there is more than one to tell apart.
    - A provider is one card in Settings, Providers, its accounts fold under it, and under an account stand the computers, each with what it still misses in words.
    - "Confirmed" stands only where the provider itself said who answered. What Bloom asked for is never called confirmed.
    - What is left of a limit stands only with the time it was read. A paid test says first how many requests it sends, and nothing paid is ever sent by itself.

32. **One row per account, in the page Accounts and in the small window beside Usage.** The providers stand at the left, the accounts of one provider at the right (`settings/accounts/account-directory.tsx`); the small window (`status-bar/accounts/`) lists the same accounts in the same order. In a narrow window the page is one column.
    - The account in use is the filled circle on the soft coral ground, with "In use" in coral; in the small window the check mark on that ground. A switch moves the coral, never a row, and its notice has Undo.
    - The computer's own login and a saved account are one row only when address and organisation are the same: "also this Mac's own login". While the organisation is not known they stay two rows, and the second says that it may be the same one. Joining is only how it is shown; Remove takes away only Bloom's own sign-in.
    - Two subscriptions on one address are two rows, and what differs is in the dark ink, also in sentences.
    - Each limit has its own line: the week, then the weeks of single models, then the short limit, with the percent and the moment it starts again. Used up is raspberry and says when it is free again. The small window shows the short limit only from 85%.
    - Without a number it says what Bloom knows: "Not read yet", "Could not be read", "Needs a new sign-in". Never "not used yet", and no grey bar with a dash.
    - "Next in line" comes from the same decision that switches (`accounts.next`), and stands there only when it is sure.
    - Adding an account that is here already adds nothing and says so. A new one is in use at once only when nothing was; when Bloom cannot know that, it stays saved and the page says so.
    - The card is as high as its content, and the line between the columns runs on. Providers without an account stand behind one row, "More providers".

33. **The search bar of a chat can keep to the person's own messages.** One button with a person, left of the count. Off it is a quiet sign; on it is a coral pill with the word "Mine", so nobody needs the tooltip to see that the search is limited. Each time the bar opens it is off.
    - "Mine" is what the person wrote: here, on a phone or another of their computers, while the agent was busy, as the answer to a question, with a refusal, or on an item. Mail of agents, automations, connectors, other people and what Bloom wrote are not, nor what Bloom put around a message.
    - Who wrote it comes from the facts kept with a message (`native-chat-own-words.ts`), never from a name or a look. A new kind of message that is drawn in the person's bubble but not typed by them says so there.
    - The count, the arrows and the marks follow at once, and the place stays at the match nearest to where the reader was.
    - Nothing in theirs, but something elsewhere: one line under the field says so, with one press to the whole chat.
    - While the bar is open the pin of rule 22 waits, because it stands in the same place.

34. **A chat says where its workers run, once.** At the running list, the step that started a worker and the row of folded updates: the computer's sign and name, quiet. Several workers on one computer are named once; all on this computer with no other known, nothing.
    - The word comes from the start that was answered (`runsOn`), never from a choice in a menu. While the computer is being reached or started it says so, and a failure keeps its reason.

### Signs for states

One sign per state, the same everywhere. Each has a text for screen readers and a tooltip in plain words, and what moves stands still under reduced motion.

| State              | Sign                                                                           |
| ------------------ | ------------------------------------------------------------------------------ |
| Working            | the spinner, `AgentWorkingSpinner`                                             |
| Finished           | the check mark, `Check` in the muted colour                                    |
| Failed             | the red exclamation mark, `CircleAlert` in `--destructive`                     |
| Needs the owner    | the amber question sign, `AgentQuestionIcon`, or a number (`BotNeedsYouBadge`) |
| Only new or unread | nothing: the time says it                                                      |
| Idle               | nothing; in a list its place stays empty, so the texts keep one edge           |

- `AgentStateDot` and `StatusIndicator` draw these signs; use one of them instead of a dot of your own. Blood draws the same ones: `mark` in `sidebar.blood`, `bot-icons.tsx` for the bots.
- A dot stays where its words stand right beside it (the green one at Local Mac), and for unsaved files, label colours and chart legends.
- A state that is not in the table (paused, interrupted, limited, no recent update) keeps the sign it has. Ask the owner before making a new one.

### Values

Studio is Bloom's only look. Its colours are in `src/renderer/src/assets/looks/studio.css`, its panels in `looks/panels.css`, and its parts in `components/looks/studio/`. Blood draws the lists of bots and projects from `blood/sidebar/theme.blood`, `sidebar.blood` and `icons.blood`; a size that both draw has to change in both.

| What                 | Value                                                                                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Panels               | `--look-gap` 8px between them, `--look-radius` 10px, 1px `--look-line`, on `--studio-ground`                                                            |
| Split                | cards as Panels, `--look-gap` 8px apart; grab area 12px (10px beside a tab row); grip 3px by 32px in the muted colour, a full line on keyboard focus    |
| Panel heights        | in `components/panel-heights/`; least: lists 160px (320px left), Artifacts 184px, Player a page of 200px, Terminal 150px, Browser 220px                 |
| Panel header         | `--app-header-height` 36px, `px-3`, 13px semibold title, 1px line under it                                                                              |
| Section title        | 12px semibold in the muted colour at 80%, in a header of 32px (`section_title` in `sidebar.blood`)                                                      |
| Text                 | 13px names and rows, 12px (`text-xs`) second lines and rows under a chat, 11px (`text-2xs`) captions, 10px (`text-3xs`) counts and the times of workers |
| Sidebar edges        | icons start 16px from the edge, texts 40px, lines between sections 8px                                                                                  |
| Bot panel edges      | what shows starts and ends 16px from both edges, texts start at 40px, hover backgrounds stand 8px wider; the scrollbar has its own lane                 |
| Artifacts panel      | the shown one up to 19% of the window's height (88px to 300px), the panel up to 47% of its column, its grid 54%; no strip under 640px                   |
| Browser panel        | up to 62% of its column; with an open page the sidebar is 42% of the room wide (400px to 640px); a page of an agent is laid out 800px wide              |
| Terminal panel       | 28% of its column; with nothing open only a list of 32px rows, no plus, as high as that list up to 35%, and then it scrolls                             |
| Player panel         | page 200px or higher, first the whole width of the video; folds when the lists keep under 320px (left) or 160px (right)                                 |
| Row heights          | bot 48px, project or thread 30px, page or session (`StudioRow`) 28px, "finished" row 24px                                                               |
| Spacing              | 8px (`gap-2`) in a header or row, 6px between a title and its arrow and under a bot's box, 4px between header buttons                                   |
| Header buttons       | 24px with a 14px icon                                                                                                                                   |
| Fold arrow           | `ChevronDown`, `size-3` (12px), `text-muted-foreground`, `-rotate-90` while folded; in a "finished" row `size-4` with stroke 1.5, like the check marks  |
| Folding              | 260ms `ease-out`, `motion-reduce:transition-none`                                                                                                       |
| Confirmation popover | `w-72` (288px), `p-3`, `gap-3`, `text-sm` title, `text-xs` text                                                                                         |
| Message box          | ends `--look-gap` 8px above its panel's edge; computer, folder and branch above it, on the row and in the style of the running button                   |
| Worker card          | one card wherever a worker is listed (`bots/answer-card/WorkerCard.tsx`); 3 live ports and “4 more”; last its CPU and RAM, which stand in no list       |
| Server sign          | `Server` 12px, muted, before the time or ring of a worker on another computer; none on this one, crossed out while that one cannot be reached           |
| Place in a card      | “Runs on this Mac” or “Runs on north-1”; tooltip: pauses while this Mac sleeps, or keeps running when it is off; out of reach, when it last answered    |
| Item card            | title, state, agent and model with tokens, one piece of news (a question, the busy worker that spoke last, the last comment); no list of workers        |
| Name of a worker     | the first task it got for the work, never that of a later message such as “Go on”                                                                       |
| Live window          | first 60% of the chat's width up to 640px, 44px from its top, 8px from its edges, at least 280px by 200px; its header and its line are 36px high        |
| Question in a chat   | as its item is now, in rooms too: open with its answers; answered or “No longer needs you” one muted line; “Asked you” if it can't be read              |
| Cost line            | one 12px line under a job's last answer; none under 2 minutes without other agents; “about 0.3% of the weekly limit”, or tokens if no limit is told     |
| Times of steps       | only the time under a message of the same day, which names it; a step on another day names its own; the column fits the longest, never under 60px       |
| Left-off line        | 30px high, 12px semibold in the accent with a 1px line on both sides; at the top of the view for one screen of news; goes in 260ms                      |
| Chat zoom            | 58% to 215%: 7.5px (`MIN_NATIVE_CHAT_FONT_SIZE`) to 28px, one pixel a step                                                                              |
| Text colours         | `--foreground`, softer `--muted-foreground`; in the sidebar `--worktree-sidebar-foreground`                                                             |
| Accent               | the coral of the brand kit, `--primary`: `#bf382b` with white, dark `#ff6f5f` with `#2a0b07`; for the main button, counts, spinners and focus rings     |
| Selected row         | `--worktree-sidebar-accent` `#ffe9e5` with `#a92f23`, dark `#43241f` with `#ff9d90`; that ink is also `--studio-accent-ink` and `--text-link`           |
| Needs the owner      | amber, `--agent-question`: `#c96a00`, dark `#ffa034`; its text `--agent-question-text` `#944a00`, dark `#ffc27d`                                        |
| Failed               | a raspberry red that is not the coral, `--destructive`: `#a50034`, dark `#ff6c88`; working is the accent, a check mark is muted                         |
| Destructive button   | tinted with a red outline (`variant="destructive"`), never filled: the one filled button is the main one                                                |
| Name in the top bar  | the flower of the brand kit, 22px by 17px, `flower-light.svg` and `flower-dark.svg` in `blood/mac/icon-source`; nothing else of the kit                 |
| Opening flower       | the flower opens once in 1.8s when its window opens (`BloomFlower.tsx`), as in the README; never a loop, a splash or while motion is reduced            |
| Contrast             | 4.5:1 or more for text, 3:1 for signs, light and dark, also on a selected row; the icons of agents keep their own colour                                |

A row and its hover card are one zone: the card stays while the pointer is on either or on its way between them, also over other rows, and never shrinks under it. New rows use what `BloodCards.tsx` and `worker-dock-card-crossing.ts` use, `followToRowCard`.

In the Artifacts panel the title, its time, Enlarge, Open and Show in chat share one 24px row: the title gives way first, and the actions are header buttons with their name in a tooltip.

A picture opens large in the picture viewer, wherever it stands: the pointer is a magnifier, and nothing is drawn over the picture. A page a bot shows opens in the same viewer with the enlarge sign (`Maximize2`) in its header. Buttons, links and foldable parts of a page never enlarge it.

A picture's name stands under it, centred above the buttons, in `text-xs` and the muted colour (`MediaViewerName`): shortened in the middle, whole on hover, and never at the top.

Every picture viewer is built from `MediaViewerTop` and `MediaViewerDock`: the soft backdrop, a round Close at the top right, one bar under the name, one zoom button that says Fit or the percentage, quiet icons with their name and key in the tooltip, and coral only for Done. A button that does nothing for a picture is not there.

## Deep dives

Read only when the task touches the topic:

- [`styleguide/color.md`](./styleguide/color.md): full role table, git decorations, list-row states. Read when picking a surface/foreground pair or styling rows.
- [`styleguide/components.md`](./styleguide/components.md): button, primitive-picker, tooltip, icon, shortcut-chip, form, and scrollbar specs. Read when touching one.
- [`styleguide/native-chat.md`](./styleguide/native-chat.md): chat type scale and colours. Read before any change under `components/native-chat/`.
- [`styleguide/ux-rules.md`](./styleguide/ux-rules.md): rationale for the UX rules below. Read when a rule's application is unclear.
- [`styleguide/ux-review-rubric.md`](./styleguide/ux-review-rubric.md): screen review rubric. Read when reviewing or polishing a screen, screenshot, or prototype.

## Tokens

- Colors, `@theme inline` bindings, typography, scrollbars, and titlebar chrome live in `main.css`; primitives in `src/renderer/src/components/ui/`.
- Never hardcode a hex value in component code if a variable already covers it. A new token goes in `main.css` in both `:root` and `.dark`, is exposed in `@theme inline`, then used.
- Need a tint? `color-mix(in srgb, var(--token) N%, var(--background))` against an existing token, never a new hex, so light/dark parity stays automatic.

### Groups, pill tabs, and pane cards

Canonical token definitions live in `main.css` (app canvas, pills, and layout spacing) and `terminal.css` (terminal-surface pane tokens):

- **Groups:** groups draw no frame. Main-window groups are separated by 1px seams (the `--split-divider` line, or the Settings divider color when changed from its default) whose invisible grab area reaches past the line, and kept off the tab rows beside it. The workspace content sits as a rounded hairline card (`--shell-card-radius`, `--sidebar-border`) on the shell frame (`--shell-frame`), which the rail, header row, left sidebar, right sidebar and status bar share, flush at the top edge and connected directly to the open right sidebar's 1px seam (with `--shell-card-inset` on outer edges where no sidebar or status bar frames it; when the docked app rail is visible with the left sidebar collapsed, the top 36px header row and top tab strips stay on `--shell-frame` so the card edge never crosses the traffic lights, and the rounded card starts below the header row). Tab strips sit on the pane surface (`--tab-active-base`, which resolves to `--background` for built-in themes and `--tab-bar`/`--card` for plugin themes) with a 1px `--sidebar-border` line under them, and the active pill mixes `--foreground` into that surface (`--tab-contrast-mix`).
- **Pill tabs and strip:** tabs render as pills (`rounded-md`, `h-pill`) with no underline; unfocused groups signal state through a softer active pill and muted strip actions rather than a strip tint or group opacity.
- **Pane cards:** every unzoomed workspace pane (terminals, native chat, rooms, browsers, emulators, editors, diffs, and the split landing) is one square hairline card (`PaneCard` / `.pane-card-slot` + `.pane-card`) that fills its group. Group cards keep a transparent border and overhang their clip by it on the right, bottom and left (`data-flush-edges`), so seams never double up; in forced colors a split group's focused card keeps a Highlight outline. Split terminal panes share their group's card and divide with the terminal divider line (Settings color and thickness, default 3px); every terminal pane (single or split) carries a quiet borderless sans header (`h-pane-card-header`, `font-sans text-2xs font-medium`). Full app pages (Settings, Activity, Space, Mobile, the rail pages, and the no-workspace landing) are not panes: their content sits flush, with no pane card.
- **Terminal surface polarity:** pane-card borders, headers, and sub-labels follow the terminal's own background polarity via `[data-pane-title-surface]` rather than the app theme, keeping custom light or dark terminal themes legible; a split leaf showing native chat overrides `[data-pane-title-surface]` to match its chat canvas.

## Color

Tokens pair a **surface** with a **foreground** that meets contrast on it; always use them together. Role summary (full table in [color.md](./styleguide/color.md)):

- `background` = app canvas; `card` = panels lifted off it; `popover` = floating menus; `input` = form field background only.
- `primary` = the single affirmative action in a flow, never decoration, hover, or secondary actions. `secondary` = lower-emphasis sibling.
- `muted` = de-emphasized text, captions, placeholders, disabled chrome; not body copy.
- `accent` = hover/active backgrounds for ghost buttons and list rows; not solid filled buttons (use `secondary`).
- `destructive` = delete/discard/irreversible actions and error states; never Cancel.
- `border` = all hairlines; `ring` = focus-visible outlines and selection halos, not persistent decoration.
- `sidebar*` only inside the worktree sidebar; `editor-surface` for Monaco/markdown editor panes, not app chrome.
- `--git-decoration-*` only for git status, never other state.
- **List rows:** idle transparent; hover `bg-accent` (`bg-sidebar-accent` in the sidebar); cmdk keyboard selection must not rely on flat `bg-accent` on light popovers/dialogs — use the `.jump-palette-item[data-selected='true']` recipe in `main.css`; the persistent current row is `bg-accent` plus `data-current="true"`. Never invent a "selected" color.

## Typography

- Sans is `Geist`, never `Inter` or system sans. Mono is `var(--font-mono)` for paths, code, terminal-adjacent UI, and anything literal.
- Body letter-spacing is set globally on `body`; don't override per component.
- Use Tailwind's scale. Common: 14px body/default buttons, 13px sidebar items and dense rows, 12px sub-text and paths, 11px meta/captions.
- Use `text-2xs` (11px) and `text-3xs` (10px), not `text-[11px]` / `text-[10px]`.
- New labels and headings use sentence case without `uppercase` or tracking; some older ones, such as table column headers, still have both. A form field's label is `Label`'s `dialog-field` variant (13px, medium); a field that depends on the one above gets a smaller `text-xs text-muted-foreground` label; a group heading in a list is `text-2xs font-medium text-muted-foreground`. Settings content: 14px row labels, `text-settings-detail` (12.5px) help, and `text-settings-heading` (15px) semibold section headings. Settings form rows use about 9px vertical padding (44px minimum), selects are 28px, and the centered content column is at most 720px with at least 32px side gutters. These density rules are scoped to `.settings-view-shell`; shared primitives retain their defaults elsewhere. Every Settings card that holds rows is a `SettingsGroup` (`settings/section-layout/SettingsGroup.tsx`): one 20px side inset, rules between rows, title outside the card; use its `collapse` prop, `SettingsGroupSubsection`, `SettingsGroupNestedRows` and `SettingsGroupDisclosure` instead of local padding or indents.
- Native chat has its own lint-enforced scale and colours: see [native-chat.md](./styleguide/native-chat.md).

## Radius and elevation

- Radii derive from `--radius` in `main.css`. Buttons and inputs use `rounded-md`, `Card` uses `rounded-xl`, badges use `rounded-full`. Match the existing primitive's radius; don't introduce a new one.
- Three elevation levels, no fourth: (1) `border` hairline, the default for almost everything; (2) `shadow-xs` + single-token border for outline buttons and embedded cards; (3) `shadow-floating`, reserved for popovers and popups that escape the editor surface; toasts and bottom-right notification cards use its notice form (`--notice-surface`, `--notice-border`, `shadow-notice`) so they read over chat, editor and terminal. Needing more than floating usually means you want the focus `ring`.

## Components

- Use the primitives in `src/renderer/src/components/ui/` before anything custom. Never reimplement headless behavior; extend the existing wrapper. Keep `data-slot` on roots, merge with `cn()` passing caller `className` last, and use CVA for multiple variants ([conventions](./styleguide/components.md#primitive-conventions)).
- **Buttons:** `default` = the single affirmative action; `secondary` next to it; `outline` for toolbar/standalone; `ghost` for icon buttons and row triggers; `link` inline in prose; `destructive` never for Cancel. Use `ghost-inset` for controls inside clipped scroll regions: its focus ring stays inside the target and only colors animate. Match the size to the row height.
- **Picking a primitive:** `Tooltip` (icon labels), `HoverCard` (rich preview), `DropdownMenu` (click menu), `ContextMenu` (right-click), `Popover` (click-revealed form/picker), `Dialog` (blocking decision only), `Sheet` (edge panel), `Select` (known list), `Command` in `Popover` (search), `repo-multi-combobox` pattern (searchable multi-select), `sonner` (transient confirmation), inline text + `Badge` (persistent status). Don't style one primitive to act like another ([table](./styleguide/components.md#picking-the-right-primitive)).
- Every dialog asking the user to trust, approve, run, or remove code (including plugin provenance/approval) uses `DialogContent surface="security"` so plugin themes can't restyle it; add `scrollable` when the whole dialog scrolls. Trust decisions outside a dialog (agent approval card, certificate override) go in `SecuritySurface`.
- **Corner cards:** the bottom-right stack shows one optional card at a time. A new announcement, offer or ask joins the line in `lib/notifications/corner-card-turns.ts`, never as a dialog or toast of its own; promotions are at least a day apart and wait for a break in the user's work. Mark a one-time card seen when it is answered, not when it shows. Only Orca's own update, work in progress, problems and replies to the user skip the line ([choosing a kind](./styleguide/components.md#corner-cards)).
- Above a modal, older toasts sit behind its backdrop, dimmed and inert. Pressing one, or a new toast arriving, brings toasts forward; then close and actions work and the modal stays open with focus and unsaved input intact. Running a navigating action from there is an escape hatch and is tracked (`toast_action_over_modal`).
- **Tooltips** only name controls: never for visibly labeled controls, interactive content, or critical messages (those go inline). Use the app-root `TooltipProvider`, `<TooltipTrigger asChild>`, and `side="top" sideOffset={4}` by default ([spec](./styleguide/components.md#tooltips)).
- **Icons:** `lucide-react` only, default `size-4`, default stroke, color inherited from text. Loading is `<Loader2 className="size-4 animate-spin" />` ([spec](./styleguide/components.md#icons)).
- **Shortcut chips:** always `<ShortcutKeyCombo />` (or `<DropdownMenuShortcut>` in menus), never a one-off `<kbd>` or keys baked into label strings. The label MUST match the platform's actual binding. Never on Cancel, Dismiss, or `link` actions ([spec](./styleguide/components.md#keyboard-shortcut-chips)).
- **Forms:** follow `settings/form-controls/SettingsFormControls.tsx`; errors via `aria-invalid`, never a hand-painted ring ([spec](./styleguide/components.md#form-anatomy)).
- **Scrollbars:** use `.scrollbar-sleek`, `.scrollbar-editor`, or `.worktree-sidebar-scrollbar` (left and right sidebars only); don't write a fourth ([spec](./styleguide/components.md#scrollbars)).

## UX rules

These apply to every UI change. Rationale: [ux-rules.md](./styleguide/ux-rules.md). Reviewing a screen: [ux-review-rubric.md](./styleguide/ux-review-rubric.md).

- **UI copy must not overclaim.** Never imply the app took an action, made a decision, or observed a fact without real state or result data. Use neutral process language while pending; reserve result verbs ("skipped", "protected", "found", "verified", "deleted") for actual results. Copy is typo-free, concise, specific, and free of filler ("please", "simply", "just").
- **Match in-flight feedback to duration:** 0–100 ms none; 100 ms–1 s disabled only; 1–3 s disabled + spinner or label swap; 3 s+ or multi-step stage labels/progress. Pre-reserve space for label/icon swaps (`width`, not `min-width`). Bind disabled immediately; defer visible loading ~200 ms so local stays clean and SSH gets feedback.
- **Match siblings:** adjacent components in the same flow share icons, shortcut conventions, and submit semantics. Diverge only for a real role difference, or fix both. With no sibling, match the surrounding chrome.
- **Fold arrows:** see rule 5 under [Bloom](#bloom-what-the-owner-decided).
- **Keep the back-out path quiet:** Cancel, Dismiss, Close, and Discard are not destructive: ghost, no color, no shortcut chip, no animated affordance. Esc still works.
- Primary action obvious; common workflows in 1–2 actions; default focus on the likely field or primary action; Enter submits it, Esc backs out. An approval that can open by itself focuses the dialog, so typing can't answer it.
- Respect reduced motion per element: `motion-reduce:` for movement, still-but-working states for spinners (`LoadingSpinner`), and `motionSafeScrollBehavior()` for scripted scrolls.
- Missing data shows a direct action to acquire it. Toasts for transient results; inline persistent errors when the user must read, retry, copy, or act.

## Cross-platform

Every UI change must hold up on macOS, Linux, and Windows, in light and dark mode.

- Never hardcode `e.metaKey`: choose `metaKey` on Mac and `ctrlKey` elsewhere via `navigator.userAgent.includes('Mac')`. Menu accelerators use `CmdOrCtrl`.
- Labels show `⌘` / `⇧` on Mac and `Ctrl+` / `Shift+` elsewhere, matching the actual binding.
- On Mac, keep hit targets out of the traffic-light gutter (`titlebar-traffic-light-pad`).
- Loading, focus, and animation must hold up under 50–200 ms of SSH latency; verify under simulated latency or real SSH, not local only.

## When this guide is silent

If you have a UI question this doc doesn't answer:

1. Look at adjacent code in `src/renderer/src/components/` for the closest sibling, and follow its lead.
2. Check `src/renderer/src/components/ui/` for a primitive that already encodes the pattern.
3. If it's a token question, `main.css` is canonical — use what's there, or add a new one in both light and dark.
4. If none of those resolve it, ask the user before inventing.
