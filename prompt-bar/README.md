# prompt-bar

One bar above the Claude Code prompt box, in the terminal, the Desktop app's Code tab and VS Code. In a narrow window it shortens, then wraps; nothing gets cut off.

- Rings: how full the context window is, and how much of the 5-hour and 7-day limits is used. They fill green, then yellow, then red: context from 60% and 80%, the two limits from 70% and 90%. A dash means Claude Code has no number yet. In a narrow bar "context" is written "ctx", so every ring keeps a name.
- Prompt cache: `warm` with the minutes left, or `cold`. The line above it is as long as the time left: green, yellow from 25 minutes, red from 10. The time comes from Claude Code itself.
- **Fix Text**: fixes spelling and grammar and splits several requests into clear points. Adds nothing. If a link, path, number, quote or piece of code would change, or a "don't" would go missing, your draft stays as it is and the new text is shown in the chat.
- **Master prompt**: rewrites the draft into a deeper prompt (what a pro would add, where to start, which tools, how to prove it) and puts it back for you to read. Four short notes on that appear in the chat and are not sent. A restriction or an attachment that the rewrite left out is put back at its end; a link or a number that it left out is named. Nothing to work with: it says why, and a second press rewrites the draft anyway.

Neither button sends anything. Each has its own **Undo** on its left, which goes back one press at a time until you send. If you typed after the rewrite, it leaves your newer text alone. If you changed the draft while a button was working, the draft stays and the new text is in the chat. In the Desktop app it is a square, white when it can act; in VS Code and on phones it is a `↶` button, dim until it can. The terminal shows `↶` only when it can.

**Side chat**, beside the bar in the desktop app, puts `/btw` in front of your draft; press Enter and it opens in a side chat. A second press takes `/btw` off again. It needs free room to the right of the prompt box; Ctrl+; opens a side chat too.

**▾** at the left folds the bar down to that arrow; **▸** brings it back. It is remembered.

**Updates**: once a day the bar asks GitHub for the latest release, sending nothing about you. When there is one, **↑ Update** installs it with Claude Code's own `plugin update`. A terminal reloads at once; VS Code and the desktop app use it from your next chat. The `updates` option turns this off.

**No frame** (desktop app): the app draws a frame around the bar. Turn the `frame` option off and the bar floats above the message box without it: a number beside each ring, the time left under the cache line, and Master prompt in green. It stands on the app's page color, which a plugin is not told: the `look` option says whether you use the app dark (the default) or light. Chat text passes behind it as you scroll. There, **Model/Effort** beside the buttons opens a small panel above the bar: a row for Fix Text and a row for Master prompt, each with its model (Fable, Opus, Sonnet, Haiku) and its reasoning level. At its right end, Dark and Light switch the bar's colors at any time. A choice is kept from chat to chat and goes before the options; press Model/Effort again to shut the panel.

Its **Model/Effort** panel sets the model and reasoning level of each button. Rest the pointer on Fable, Opus, Sonnet or Haiku and a card opens with that family's exact versions, newest first. For Opus, Sonnet and Haiku the card starts with "Newest", which follows the family as new models come out; Fable has no such name, so its chip stands for Fable 5.2. The reasoning levels follow the model: one it does not take is faint and cannot be pressed, and a level you had gives way to the nearest the new model takes, never a higher one of two. Opus 4.6 and Sonnet 4.6 have no `xhigh`, and Haiku 4.5 has no levels at all; every newer model takes all five.

Only a press of a button calls a model. Fix Text sends your draft alone, to Opus 5.6 unless the `fixModel` option names another model (Sonnet or Haiku is quicker and uses less of your limits). Master prompt sends your draft and up to six recent messages of the conversation, so words like "it" are understood. Two options set it: `model` (Fable 5.2 by default; Opus, Sonnet, Haiku or one exact version such as `claude-opus-4-8`) and `effort`, its reasoning level (`low` to `max`, `medium` by default).

In the terminal, click the button, or press Ctrl+X then Tab, then `f` for Fix Text, `m` for Master prompt, `u` for Undo or `c` to fold the bar.

Install:

```
claude plugin install prompt-bar --marketplace LegacyGH7/claude-prompt-bar
```
