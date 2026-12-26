# prompt-bar

One bar above the Claude Code prompt box, in the terminal, the desktop app's Code tab and VS Code. Two buttons improve what you typed before you send it, and the gauges show how much of your usage is gone. The buttons only change the text in the box: nothing is sent until you press Enter.

## The buttons

**Fix Text** fixes spelling and grammar and splits several requests into clear points. It adds nothing. If a link, path, number, quote or piece of code would change, or a "don't" would go missing, your draft stays as it is. The new text is shown in the chat, with the reason.

**Master prompt** rewrites the draft into a deeper prompt: what a pro would add, where to start, how to prove it. It has two modes:

- **Standard**: a short, clear prompt. A few short notes on what a pro would think of appear in the chat; they are for you and are not sent.
- **Advanced**: a full expert brief, often about twice as long, without the notes. It takes about the same time or a little longer. It works best on Fable or Opus, and is not recommended on Haiku at `low`. For a small fix, Standard does just as well.

How to choose:

- **First press**: the bar asks once which mode you want. In the terminal, or where there is no room to ask, it starts with Standard.
- **Desktop app without the frame**: the arrow at the right end of the Master prompt button opens the two modes.
- **Desktop app with the frame, VS Code, phone**: the small arrow to the right of Master prompt changes the buttons into Standard, Advanced and ✕, which goes back. They change back by themselves after ten seconds.
- **Terminal**: `⇄` beside Master prompt, or its key `a`. It only switches; it starts nothing.

Elsewhere, picking a mode starts the rewrite at once; with an empty box it only remembers the choice. The choice is kept from chat to chat, and the button carries the name of the mode you use. In a narrow window the arrow can be missing: make the window wider.

**Your limits are kept.** A "don't", an "ask me first" or an attachment that the rewrite left out is put back at its end. A link or a number that it left out is named. The check for limits is tested in English, German, Spanish, French and Arabic. It can miss one, and now and then it adds one that the prompt already says in other words, so read the prompt before you send it. When there is nothing to work with, Master prompt says why; a second press rewrites the draft anyway.

**■ Stop** is what a button says while it works. Press it and your draft stays as it is. Sending the message stops it too. A rewrite that takes too long ends by itself with your draft unchanged.

**Undo**, on the left of each button, goes back one press at a time until you send. If you typed after the rewrite, it leaves your newer text alone. It is dim until it can act. In the desktop app it is a square, in VS Code and on phones a `↶` button. The terminal has one `↶` for both, beside the button you used last.

**A rewrite that could not go in the box**, because you typed meanwhile, is shown in the chat. The terminal also keeps it behind `↷` beside its button: press that to put it in the box, and Undo brings your own text back.

**Side chat**, beside the bar in the desktop app, puts `/btw` in front of your draft; press Enter and it opens in a side chat. A second press takes `/btw` off again. It needs free room to the right of the prompt box; Ctrl+; (Cmd+; on a Mac) opens a side chat too.

**▾** at the left folds the bar down to that arrow; **▸** brings it back. It is remembered.

## The gauges

- **Rings**: how full the context window is, and how much of the 5-hour and 7-day limits is used. Green up to 50%, yellow past 50%, red from 80%. A dash means Claude Code has no number yet. An account without these limits, such as an API key, loses their two rings after the first answer.
- **Prompt cache**: `warm` with the minutes left, or `cold`. The line with it is as long as the time left: green, yellow from 25 minutes, red from 10 (for the one-hour cache). The time comes from Claude Code itself.

In a narrow window the bar shortens its words ("context" becomes "ctx"), then leaves parts out, the two buttons last. In the terminal it is one row at any width. On VS Code and phones it wraps. Nothing is cut in half.

## Models and options

Only a press of a button calls a model, on your own Claude plan. Fix Text sends your draft alone. Master prompt sends your draft and up to six recent messages of the chat, so words like "it" are understood.

| Option | What it does | Default |
|---|---|---|
| `fixModel` | the model for Fix Text | `claude-opus-5-6` |
| `model` | the model for Master prompt, in both modes | `claude-fable-5-2` |
| `effort` | its reasoning level: `low`, `medium`, `high`, `xhigh` or `max`. Higher is slower and uses more of your limits | `medium` |
| `updates` | look for a new version once a day | on |
| `frame` | the frame around the bar in the desktop app | on |
| `look` | with the frame off: `dark` or `light`, to match the app | `dark` |

A model is `opus`, `sonnet` or `haiku` (the newest of each) or one exact version such as `claude-opus-4-8`. Sonnet and Haiku use less of your limits.

To change an option, type `/plugin configure prompt-bar@prompt-bar-share` in Claude Code in a terminal, or `/plugins` in VS Code and click the gear beside prompt-bar. The desktop app on the same computer uses the same options, from your next chat.

## Without the frame (desktop app)

The app draws a frame around the bar. Turn the `frame` option off and the bar floats above the message box without it. It stands on the app's page color, which a plugin is not told, so the `look` option says whether you use the app dark or light. Chat text passes behind it as you scroll.

**Model/Effort** opens a small panel above the bar: a row for Fix Text and a row for Master prompt, each with its model and reasoning level, and Dark / Light at the right end.

- Rest the pointer on Fable, Opus, Sonnet or Haiku for that family's exact versions, newest first. For the last three, "Newest" follows the family as new models come out. The Fable chip stands for Fable 5.2.
- A reasoning level that a model does not take is faint. Opus 4.6 and Sonnet 4.6 have no `xhigh`, and Haiku 4.5 has no levels at all.
- A choice is kept from chat to chat and goes before the options, until you change that option: the later of the two counts. A chat that is already open keeps the options it started with, and what you choose there does not carry over to new chats. Once you press Dark or Light, the look option no longer counts: press the other one to change it.
- The panel shuts when you press Model/Effort again or beside the panel, when you send, or two seconds after the pointer has left.

When the computer is very busy, the app can drop the bar's drawing. The bar comes back by itself within seconds, half a minute at most. The framed bar never takes its place.

The bar without a frame needs a mouse.

## In the terminal

Click a button, or press Ctrl+X, then Tab, then one key:

| Key | What it does |
|---|---|
| `f` | Fix Text |
| `m` | Master prompt |
| `a` | change between Standard and Advanced |
| `u` | Undo |
| `r` | put a waiting rewrite (`↷`) in the box |
| `c` | fold the bar |

The keys also work where the row has no room for their button. After one key the keyboard is the message box's again, so what you type next is text and Enter sends.

**Known limit:** in a terminal where Claude Code draws inline, as part of the normal scrolling text, a draft taller than the window pushes the bar up out of view. A plugin cannot change that. In full-screen view (`/tui fullscreen`) the bar stays in sight.

**Pasted text:** a long paste is shown as a mark such as `[Pasted text #1 +26 lines]`, and the mark is all the buttons can read. They work on the words around it. A draft that is only a mark is not sent to the model. Paste the same text again to unfold it.

## Install and update

```
claude plugin install prompt-bar --marketplace LegacyGH7/claude-prompt-bar
```

Restart Claude Code afterwards. Needs Claude Code 2.1.333 or newer; built and tested on 2.1.355.

Once a day the bar asks GitHub for the latest release, sending nothing about you. When there is one, **↑ Update** installs it with Claude Code's own `plugin update`. A terminal reloads at once, unless a rewrite is running or can still be undone; then, and always in VS Code and the desktop app, your next chat uses it. The `updates` option turns the check off. By hand:

```
claude plugin marketplace update prompt-bar-share
claude plugin update prompt-bar@prompt-bar-share
```

Questions and problems: https://github.com/LegacyGH7/claude-prompt-bar/issues
