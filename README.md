# Prompt bar for Claude Code

![A messy prompt is typed and Fix Text turns it into a clean list. Undo brings the words back. Model/Effort opens a panel: resting on Opus shows its versions and 4.6 is picked, a reasoning level is set, and the bar is switched to Light and back to Dark](images/demo.gif)

With sound, 33 seconds:

https://github.com/user-attachments/assets/8256c224-70a3-4ea4-a409-550b1ecfbba1

[Watch it on TikTok](https://www.tiktok.com/@randomaimods/video/7722746039341550900)

The video shows the bar in the desktop app with the `frame` option off. With the frame on, which is how it installs, the same buttons sit in a framed bar, and the model and reasoning level are set in the plugin's options.

I type fast and my prompts come out messy, so I made a bar that sits above the prompt box in Claude Code. One click cleans up the text before I send it. It also shows how much of my usage I've gone through.

## Install

```
claude plugin install prompt-bar --marketplace LegacyGH7/claude-prompt-bar
```

Restart Claude Code and it's there, in the terminal, the desktop app's Code tab and VS Code. If the install mentions an option that isn't set, ignore it. The bar works without it.

No terminal? In the desktop app, click + next to the prompt box, then Plugins, Add marketplace, and enter `LegacyGH7/claude-prompt-bar`. Then click Add plugin.

If nothing shows up, update Claude Code. I built and tested this on 2.1.355.

## Fix Text

It turns this:

> i like the new menu, can the font be bigger and whats the diffrence betwen the to builds

into this:

> I like the new menu.
> 1. Can the font be bigger?
> 2. What's the difference between the two builds?

It fixes what you wrote and doesn't add requests of its own. If its answer would change a number, a link, a file name, a quote or a "don't", your draft stays as it is and the new text goes in the chat, so you can still read it.

## Master prompt

It turns a short draft into the prompt a pro would write: where to start, what good looks like, how to prove it. What you ruled out stays ruled out: "brainstorm only" stays a brainstorm, and a "don't" that the rewrite forgot is put back in your own words. When a draft says nothing to work with ("yes"), it leaves it alone and tells you why. Press it again to rewrite it anyway.

## Everything else on the bar

![The prompt bar](images/prompt-bar.png)

| On the bar | What it does |
|---|---|
| context (ctx when the bar is narrow) | how full the current chat is |
| 5h and 7d | how much of your usage limits you've used |
| cache | minutes left before the prompt cache goes cold |
| Master prompt | rewrites your draft into a deeper prompt; its model and reasoning level are options |
| Model/Effort | desktop app, with the `frame` option off: picks the model and reasoning level of each button. Rest the pointer on a model for its exact versions; levels a model doesn't take are faint |
| Undo arrows | put your old text back |
| ▾ / ▸ | folds the bar away and brings it back |
| ↑ Update | shows when there's a new version; one click installs it |
| Side chat | puts `/btw` before your draft, so it opens in a side chat (desktop app only) |

The buttons only change what's in the box. You still press Enter yourself.

Fix Text and Master prompt run on your own Claude plan, and only when you click them. Fix Text sends Claude your draft. Master prompt also sends up to six recent messages, so it knows what you're talking about.

## Where it works

| | |
|---|---|
| Desktop app, Code tab (Windows) | used every day, with and without the frame |
| Terminal, VS Code, phone | the framed bar, covered by the automatic tests. Model/Effort and Side chat are for the desktop app only |
| macOS and Linux | nothing in the bar depends on Windows, but I haven't used it there. Tell me if something is off |

Every model in Model/Effort is a real Claude Code model name. Your plan decides which ones you can use; one you can't use says so, and your draft stays.

## Good to know

- Claude Code gives a plugin no way to check and replace the box in one step. The bar looks at your draft right before it writes. If you type in that split second, those letters can be lost. Undo brings back the draft from before the button.
- Undo lasts until you send. It doesn't touch text you edited after the rewrite.
- With the frame off, a very busy chat can make the app drop the bar's drawing. The framed bar takes its place, and the frameless one comes back about two minutes later, up to three times a session.
- In a narrow window the bar gives up its parts one by one, Model/Effort among the first.

## Update

From 0.5.0 the bar shows **↑ Update** when a new version is out. To do it by hand:

```
claude plugin marketplace update prompt-bar-share
claude plugin update prompt-bar@prompt-bar-share
```

To go back to an older version, install it from its tag:

```
claude plugin uninstall prompt-bar@prompt-bar-share
claude plugin marketplace remove prompt-bar-share
git clone --branch v0.9.1 https://github.com/LegacyGH7/claude-prompt-bar prompt-bar-0.9.1
claude plugin marketplace add ./prompt-bar-0.9.1
claude plugin install prompt-bar@prompt-bar-share
```

What changed in each version: [CHANGELOG.md](CHANGELOG.md).

To release a version, raise `version` in `prompt-bar/.claude-plugin/plugin.json` and merge it into main. GitHub Actions makes the release.

## Remove it

```
claude plugin uninstall prompt-bar@prompt-bar-share
```

Found a bug or want something added? [Open an issue](https://github.com/LegacyGH7/claude-prompt-bar/issues).

New versions and other mods: [@randomaimods on TikTok](https://www.tiktok.com/@randomaimods).

MIT licence. Not made by Anthropic.
