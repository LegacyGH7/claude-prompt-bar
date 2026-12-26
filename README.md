# Prompt Bar for Claude Code

![A messy prompt is typed and Fix Text turns it into a clean list. Undo brings the words back. The arrow on Master prompt offers Standard and Advanced; Advanced writes a full brief that keeps "don't change the colors". Model/Effort opens a panel with a model and a reasoning level for Fix Text, Master prompt and Advanced](images/demo.gif)

I type fast and my prompts come out messy, so I made a bar that sits above the prompt box in Claude Code. One button cleans up what you typed, another turns it into a much better prompt. The bar also shows how much of your usage is gone.

The buttons only change the text in the box. You read it and press Enter yourself. Fix Text and Master prompt run on your own Claude plan, so they use some of your limits ([more on that](#privacy-and-usage)).

The demo with sound (39 seconds, or [download it](images/demo.mp4?raw=true)):

https://github.com/user-attachments/assets/8c5739d4-1920-4a9d-b799-0a2094f8f20d

What the two buttons write in the demo is real. I cut out the waiting.

The demo shows the desktop app without the frame around the bar. A fresh install has the frame: the same buttons ([picture](#everything-else-on-the-bar)), but no Model/Effort panel. To get the bar from the demo, turn the `frame` option off ([Options](#options)). The same demo, cut to a beat, is [on TikTok](https://www.tiktok.com/@randomaimods/video/7723578324546768149).

## Install

Run this in a terminal:

```
claude plugin install prompt-bar --marketplace LegacyGH7/claude-prompt-bar
```

Restart Claude Code and it's there: in the terminal, the desktop app's Code tab and VS Code. If the install mentions an option that isn't set, ignore it. The bar works without it.

No terminal? In the desktop app, click **+** next to the prompt box, then **Plugins**, **Add marketplace**, and enter `LegacyGH7/claude-prompt-bar`. Then click **Add plugin**.

You need Claude Code 2.1.333 or newer. I built and tested this on 2.1.355, on Windows. It should work on Mac and Linux too, but I haven't tried it there. If nothing appears, update Claude Code first.

## Fix Text

Fixes spelling and grammar, and splits several requests into points. It turns this:

> i like the new menu, can the font be bigger and whats the diffrence betwen the to builds

into this:

> I like the new menu.
> 1. Can the font be bigger?
> 2. What's the difference between the two builds?

It adds no requests of its own. If its answer would change a number, a link, a file name, a quote or a "don't", your draft stays as it is. The new text is shown in the chat, so you can still read it.

## Master prompt

Rewrites a short draft into a fuller prompt. It fills in things you left out, like where to start and how to check the result. For a word like "it", it looks at what you were just talking about.

It has two modes. The first time you press it, it asks which one you want. (The terminal doesn't ask: it starts with Standard.)

| | Standard | Advanced |
|---|---|---|
| What you get | a short, clear prompt | a full brief, written the way an expert in that field would ask for it, often about twice as long |
| Good for | everyday requests and small fixes | big jobs, long drafts, and work outside your own field |
| Waiting time | around 20 seconds in my tests | about the same or a little longer; now and then a minute |
| Model | your choice | the same one as Standard, until you give it its own. Works best on Fable or Opus. I don't recommend Haiku on `low`: it loses details |

![Choosing the mode. Without the frame, a small panel opens above Master prompt. With it, Standard, Advanced and a cross take the place of the buttons](images/modes.png)

The mode you pick is remembered. With Standard the button says **Master prompt**, with Advanced it says **Advanced**. To change it:

| Where | How |
|---|---|
| Desktop app, frame off | click the arrow at the right end of the Master prompt button |
| Desktop app with the frame, VS Code, phone | click the small arrow to the right of Master prompt. The buttons change into **Standard**, **Advanced** and ✕, which goes back. They change back by themselves after ten seconds |
| Terminal | click `⇄`, or press Ctrl+X, then Tab, then `a` |

Picking a mode with a draft in the box starts the rewrite at once. In the terminal it only switches. No arrow? Make the window a bit wider.

Standard also leaves a few short notes in the chat about things you may not have thought of. They're just for you and don't get sent.

It tries to stick to your rules, like "brainstorm only" or "ask me before you delete". If the rewrite forgets a "don't" or turns it round, the bar adds it at the end in your own words. This is tested in English, German, Spanish, French and Arabic, and works best in English. No check catches everything, so read the prompt before you send it.

If your draft gives it nothing to work with ("yes"), it leaves it alone and says why. Press again and it tries anyway, from what you were just talking about.

## Changed your mind?

- **Stop**: while a button works it says **■ Stop**. Press it and your draft stays as it is.
- **Undo**: the arrow to the left of each button (the terminal has one `↶`, beside the button you used last) brings your old text back, one press at a time, until you send. If you edited the rewrite, Undo leaves your newer text alone.
- **You typed while it worked**: your draft stays, and the new text is shown in the chat. In the terminal it also waits behind `↷`: click that, or press Ctrl+X, Tab, `r`, to put it in the box.

## Everything else on the bar

![The bar in both looks. Without the frame: the arrow that folds it away, three rings, the cache timer, Model/Effort, Fix Text and Master prompt with their Undo arrows, the small arrow for the two modes, and Side chat beside it. With the frame: the same bar in a box, without Model/Effort](images/prompt-bar.png)

| On the bar | What it does |
|---|---|
| context, or ctx | how full the current chat is |
| 5h and 7d | how much of your 5-hour and 7-day usage limits you've used. An account without these limits loses the two rings after the first answer |
| spend, or $ | how much of your spending limit you've used, if your account has one. The bar shows two limits at most and leaves out the lowest |
| cache | Claude keeps your chat ready for a while after each message. This is how many minutes are left. After that it says **cold**, and your next message uses more of your limits |
| ▾ / ▸ at the left | folds the bar away and brings it back |
| ↑ Update | shows when there's a new version; one click installs it |
| Side chat | desktop app only: puts `/btw` before your draft, so it opens in a side chat |
| Model/Effort | desktop app with the frame off: picks the model and reasoning level for Fix Text, Master prompt and Advanced. Advanced goes with Master prompt until you pick something in its own row. In a smaller window it is just **≡**, and in a narrow one it is left out |

The rings are green up to 50%, yellow above that, and red from 80%. A dash (–) means there is no number yet: it comes with the first answer.

## Options

You never have to set any of these.

| Option | What it does | Default |
|---|---|---|
| `fixModel` | the model for Fix Text | Opus 5.6 |
| `model` | the model for Master prompt | Fable 5.2 |
| `effort` | how hard the Master prompt model thinks, `low` to `max`. Higher is slower and uses more of your limits | `medium` |
| `advancedModel` | a model of its own for Advanced | `same` as Master prompt |
| `advancedEffort` | a reasoning level of its own for Advanced | `same` as Master prompt |
| `updates` | look for a new version once a day | on |
| `frame` | the frame around the bar in the desktop app. Off gives the floating bar with **Model/Effort** | on |
| `look` | `dark` or `light`, for the bar without a frame | `dark` |

- **In the terminal:** start Claude Code and type `/plugin configure prompt-bar@prompt-bar-share`. The desktop app on the same computer uses the same options; start a new chat there to see the change.
- **In VS Code:** type `/plugins` and click the gear beside prompt-bar.
- **In the desktop app, without a terminal:** ask Claude in a local chat: "In ~/.claude/settings.json, under pluginConfigs, prompt-bar@prompt-bar-share, options, set frame to false. Change nothing else." Any option in the table works the same way. Then start a new chat.
- **With one command, while installing or later:** `claude plugin install prompt-bar --marketplace LegacyGH7/claude-prompt-bar --config frame=false`, one `--config` for each option. Then start a new chat.

With the frame off you can also use the **Model/Effort** button. If you set a model both there and in the options, the one you changed last counts. The button only counts for the bar without a frame: the terminal, VS Code, the phone and the framed bar always use the options above. A choice made in a chat that was open before you changed the option does not carry over to new chats.

Your plan decides which models you can use. If you pick one you can't use, the bar tells you and leaves your draft alone. The defaults are fixed versions. If you'd rather always get the newest one, set `fixModel`, `model` or `advancedModel` to `fable`, `opus`, `sonnet` or `haiku`. For one exact version, use a name like `claude-opus-5-6`.

## Update

When a new version is out, the bar shows **↑ Update**. One click installs it. The terminal usually has it at once; the desktop app and VS Code use it from your next chat. Your settings stay.

To do it by hand, run these two and restart Claude Code:

```
claude plugin marketplace update prompt-bar-share
claude plugin update prompt-bar@prompt-bar-share
```

What changed in each version: [CHANGELOG.md](CHANGELOG.md).

<details>
<summary>Go back to an older version</summary>

Install it from its tag, here 0.9.6:

```
claude plugin uninstall prompt-bar@prompt-bar-share
claude plugin marketplace remove prompt-bar-share
git clone --branch v0.9.6 https://github.com/LegacyGH7/claude-prompt-bar prompt-bar-0.9.6
claude plugin marketplace add ./prompt-bar-0.9.6
claude plugin install prompt-bar@prompt-bar-share
```

Then restart Claude Code. This needs git, the downloaded folder has to stay where it is, and your options go back to their defaults.

The older version will show **↑ Update**, but that button can't work from this folder. To come back to the newest version, run these and restart:

```
claude plugin uninstall prompt-bar@prompt-bar-share
claude plugin marketplace remove prompt-bar-share
claude plugin install prompt-bar --marketplace LegacyGH7/claude-prompt-bar
```

</details>

## Where it works

| | |
|---|---|
| Desktop app, Code tab (Windows) | used every day, with and without the frame |
| Terminal | the bar in one row of text, with keys for its buttons |
| VS Code and phone | the framed bar, covered by the automatic tests |
| macOS and Linux | nothing in the bar depends on Windows, but I haven't used it there. Tell me if something is off |

**Keys, terminal only:** press Ctrl+X, then Tab, then `f` for Fix Text, `m` for Master prompt, `a` for Standard / Advanced, `u` for Undo, `r` for a rewrite that is waiting, or `c` to fold the bar. The bar without a frame needs a mouse.

## Good to know

- **The bar is gone while you write a long draft in the terminal.** Some terminals show Claude Code inline, as part of the normal scrolling text. There, a draft taller than the window pushes the bar up out of view, and a plugin can't change that. It's back when the draft is shorter. Typing `/tui fullscreen` in Claude Code switches to its full-screen view, where the bar stays in sight.
- **Pasted text.** A long paste shows up as `[Pasted text #1 +26 lines]`, and that mark is all the buttons can read. They work on the words around it and leave the paste as it is. Paste the same text again to unfold it.
- **Frame off, very busy computer.** The bar can disappear for a moment. It comes back by itself, usually within seconds. If the computer stays busy, it keeps trying every half minute. If the bar stays away, turn the `frame` option on.
- **Typing right as the new text goes in.** You can lose those few letters, and a plugin can't prevent that. Undo brings back the draft from before the button.
- **In a narrow window** the bar leaves parts out one by one, the two buttons last. In VS Code and on the phone it takes another line instead, and so does the framed bar when the desktop window is very narrow.

## Privacy and usage

Fix Text and Master prompt run on your own Claude plan, and only when you press them. Fix Text sends Claude your draft. Master prompt also sends up to six recent messages of the chat.

Once a day the bar asks GitHub whether there is a new version. If GitHub does not answer, it tries again at your next chat or within the hour. Nothing about you or your chats goes with it. The `updates` option turns that off.

## If something goes wrong

- **No bar?** Restart Claude Code, or update it if it is older than 2.1.333. If the bar went missing after Claude Code updated itself, update the bar by hand with the two commands under [Update](#update). Still nothing? [Open an issue](https://github.com/LegacyGH7/claude-prompt-bar/issues) with your Claude Code version. If you see only a small ▸, the bar is folded: click it.
- **"Your draft was left as it is"?** The message says why. Most often the new text would have changed something of yours, so it was not used: read it in the chat, or press again for another try. In the terminal, `↷` puts Fix Text's version in the box if you want it after all.
- **A number in the message?** 429 means you reached a usage limit: wait for it to reset. 403 or 404 means the chosen model isn't available to you: pick another one ([Options](#options)), then start a new chat. 401 means you need to sign in to Claude again.
- **Too slow?** Set `effort` (or `advancedEffort`) to `low`, or pick a quicker model such as Sonnet.

Found a bug or want something added? [Open an issue](https://github.com/LegacyGH7/claude-prompt-bar/issues). Say where you use the bar and what it said. Leave private text out of it.

## Remove it

```
claude plugin uninstall prompt-bar@prompt-bar-share
```

New versions and other mods: [@randomaimods on TikTok](https://www.tiktok.com/@randomaimods).

MIT licence. Not made by Anthropic.
