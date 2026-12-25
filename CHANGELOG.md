# Changelog

## 0.9.5

**Fix Text**
- Splits run-together requests and keeps every "don't". An answer that drops one is not used.
- Ordinary corrections (pc to PC, github to GitHub, 3pm to 3 PM) no longer get refused. A changed number, unit, link, path, quote or name still does.
- Long drafts get room for a long answer, and one that was cut short is never used.
- When an answer cannot go in the box, it is shown in the chat. Nothing you paid for is thrown away.

**Master prompt**
- Short orders ("do concept C") are rewritten with what the chat says about them. When it leaves a draft alone it says why, and a second press rewrites it anyway.
- "Brainstorm only", "ask me first" and every "don't" stay in the prompt. One that was left out is put back in your own words, and so are attachments.
- Says when the rewrite left out a link, a path or a number of yours.
- In the terminal, each line of the notes gets a line of its own.

**The bar**
- With the frame off it no longer disappears in a long, busy chat: the framed bar stands in and the frameless one comes back.
- Stays after `/clear`.
- Draws several times faster. It looks the same.
- In a narrow window whole parts go one by one and nothing is cut in half.
- A press counts only where it began. Dragging off a button cancels it.
- The context ring follows the chat's real limit before it is compacted. Missing usage numbers show a dash.

**Undo**
- Never overwrites text you typed after a rewrite.

**Models**
- A saved model or level that no longer exists stops with a message. It is never swapped for another model on its own.
- Errors say what to do: sign in, wait for the limit, choose another model.

**Update button**
- Looks for Claude Code in more places, for Macs and npm installs (tested on Windows only). Updates the copy that is running when there is more than one.

Your settings carry over from every earlier version.

## 0.9.1 and before

See the [releases](https://github.com/LegacyGH7/claude-prompt-bar/releases).
