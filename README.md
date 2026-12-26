# Prompt Bar for Claude Code

![A messy prompt is typed and Fix Text turns it into a clean list. Undo brings the words back. Model/Effort opens a panel: resting on Opus shows its versions and 4.6 is picked, a reasoning level is set, and the bar is switched to Light and back to Dark](images/demo.gif)

I type fast and my prompts come out messy, so I made a bar that sits above the prompt box in Claude Code. One button cleans up what you typed, another turns it into a much better prompt. The bar also shows how much of your usage is gone.

The buttons only change the text in the box. You read it and press Enter yourself.

With sound, 33 seconds:

https://github.com/user-attachments/assets/8256c224-70a3-4ea4-a409-550b1ecfbba1

[Watch it on TikTok](https://www.tiktok.com/@randomaimods/video/7722746039341550900)

The video shows the desktop app with the `frame` option off, before Master prompt had its two modes. A fresh install has the frame on: the same buttons in a framed bar, without the Model/Effort panel. [Options](#options) says how to switch.

## Install

```
claude plugin install prompt-bar --marketplace LegacyGH7/claude-prompt-bar
```

Restart Claude Code and it's there: in the terminal, the desktop app's Code tab and VS Code. If the install mentions an option that isn't set, ignore it. The bar works without it.

No terminal? In the desktop app, click **+** next to the prompt box, then **Plugins**, **Add marketplace**, and enter `LegacyGH7/claude-prompt-bar`. Then click **Add plugin**.

**Which Claude Code version?** 2.1.333 or newer. I built and tested this on 2.1.355. If nothing appears, update Claude Code first.

## Fix Text

Fixes spelling and grammar, and splits several requests into points. It turns this:

> i like the new menu, can the font be bigger and whats the diffrence betwen the to builds

into this:

> I like the new menu.
> 1. Can the font be bigger?
> 2. What's the difference between the two builds?

It adds no requests of its own. If its answer would change a number, a link, a file name, a quote or a "don't", your draft stays as it is. The new text is shown in the chat, so you can still read it.

## Master prompt

Turns a short draft into the prompt a pro would write: where to start, what good looks like, how to prove it. For a word like "it", it looks at what you were just talking about.

It has two modes. The first time you press it, it asks which one you want. (The terminal doesn't ask: it starts with Standard.)

| | Standard | Advanced |
|---|---|---|
| What you get | a short, clear prompt | a full brief, written the way an expert in that field would ask for it, often about twice as long |
| Good for | everyday requests and small fixes | big jobs, long drafts, and work outside your own field |
| Waiting time | around 20 seconds in my tests | about the same or a little longer; now and then a minute |
| Model | your choice | works best on Fable or Opus. I don't recommend Haiku on `low`: it loses details |

The mode you pick is remembered, and its name is on the button. To change it:

| Where | How |
|---|---|
| Desktop app, frame off | click the arrow at the right end of the Master prompt button |
| Desktop app with the frame, VS Code, phone | click the small arrow to the right of Master prompt. The buttons change into **Standard**, **Advanced** and ✕, which goes back |
| Terminal | click `⇄`, or press Ctrl+X, then Tab, then `a` |

Picking a mode with a draft in the box starts the rewrite at once. In the terminal it only switches. No arrow? Make the window a bit wider.

**What you ruled out stays ruled out.** "Brainstorm only" stays a brainstorm, and "ask me before you delete" stays in. If the rewrite forgets a "don't", the bar adds it at the end in your own words. This is tested in English, German, Spanish, French and Arabic. No check catches everything, so read the prompt before you send it.

If your draft gives it nothing to work with ("yes"), it leaves it alone and says why. Press again to rewrite it anyway.

## Changed your mind?

- **Stop**: while a button works it says **■ Stop**. Press it and your draft stays as it is.
- **Undo**: the arrow to the left of each button brings your old text back, one press at a time, until you send. If you edited the rewrite, Undo leaves your newer text alone.
- **You typed while it worked**: your draft stays, and the new text is shown in the chat. In the terminal it also waits behind `↷`: click that, or press Ctrl+X, Tab, `r`, to put it in the box.

## Everything else on the bar

![The bar with its frame: three rings, the cache timer, Fix Text and Master prompt with their Undo arrows, and Side chat beside it](images/prompt-bar.png)

This picture is from an older version. The fold arrow and the Standard / Advanced arrow came later.

| On the bar | What it does |
|---|---|
| context (ctx when the bar is narrow) | how full the current chat is |
| 5h and 7d | how much of your usage limits you've used |
| cache | minutes left before the prompt cache goes cold |
| ▾ / ▸ at the left | folds the bar away and brings it back |
| ↑ Update | shows when there's a new version; one click installs it |
| Side chat | desktop app only: puts `/btw` before your draft, so it opens in a side chat |
| Model/Effort | desktop app with the frame off: picks the model and reasoning level of each button |

The rings are green up to 50%, yellow above that, and red from 80%.

## Options

You never have to set any of these.

| Option | What it does | Default |
|---|---|---|
| `fixModel` | the model for Fix Text | Opus 5.6 |
| `model` | the model for Master prompt, in both modes | Fable 5.2 |
| `effort` | how hard the Master prompt model thinks, `low` to `max`. Higher is slower and uses more of your limits | `medium` |
| `updates` | look for a new version once a day | on |
| `frame` | the frame around the bar in the desktop app. Off gives the bar from the video | on |
| `look` | `dark` or `light`, for the bar without a frame | `dark` |

- **In the terminal:** start Claude Code and type `/plugin configure prompt-bar@prompt-bar-share`. The desktop app on the same computer uses the same options; start a new chat there to see the change.
- **In VS Code:** type `/plugins` and click the gear beside prompt-bar.
- **While installing:** add `--config frame=false` to the install command, one `--config` for each option.

With the frame off you can also use the **Model/Effort** button. If you set a model both there and in the options, the one you changed last counts. A choice made in a chat that was open before you changed the option does not carry over to new chats.

Your plan decides which models you can use. One you can't use says so, and your draft stays.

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

Install it from its tag, here 0.9.5:

```
claude plugin uninstall prompt-bar@prompt-bar-share
claude plugin marketplace remove prompt-bar-share
git clone --branch v0.9.5 https://github.com/LegacyGH7/claude-prompt-bar prompt-bar-0.9.5
claude plugin marketplace add ./prompt-bar-0.9.5
claude plugin install prompt-bar@prompt-bar-share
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
- **Frame off, very busy computer.** The app can drop the bar's drawing for a moment. The bar comes back by itself within seconds, half a minute at most. If you turned the frame off, the framed bar never takes its place.
- **Typing in the very moment the new text goes in** can lose those letters. Claude Code gives a plugin no way to check and replace the box in one step. Undo brings back the draft from before the button.
- **In a narrow window** the bar leaves parts out one by one, the two buttons last.

## Privacy and usage

Fix Text and Master prompt run on your own Claude plan, and only when you press them. Fix Text sends Claude your draft. Master prompt also sends up to six recent messages of the chat.

Once a day the bar asks GitHub whether there is a new version. Nothing about you or your chats goes with it. The `updates` option turns that off.

## If something goes wrong

- **No bar?** Restart Claude Code, or update it. If you see only a small ▸, the bar is folded: click it.
- **"Your draft was left as it is"?** The new text would have changed something of yours, so it was not used. Read it in the chat, or press again for another try.
- **A number in the message?** 429 means you reached a usage limit: wait for it to reset. 403 or 404 means the chosen model isn't available to you: pick another one. 401 means you need to sign in to Claude again.
- **Too slow?** Set `effort` to `low`, or pick a quicker model such as Sonnet.

Found a bug or want something added? [Open an issue](https://github.com/LegacyGH7/claude-prompt-bar/issues). Say where you use the bar and what it said. Leave private text out of it.

## Remove it

```
claude plugin uninstall prompt-bar@prompt-bar-share
```

New versions and other mods: [@randomaimods on TikTok](https://www.tiktok.com/@randomaimods).

MIT licence. Not made by Anthropic.
