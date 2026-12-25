# Changelog

## 0.9.5

Mostly fixes this time. The two buttons do their job more reliably, and the bar stays put in long chats.

**Fix Text**
- If you type three things in one long sentence, it now splits them up properly.
- It keeps your "don't"s. If one goes missing, the new text isn't used.
- It used to refuse small fixes like "pc" to "PC". That's sorted.
- Works on long prompts now.
- If something goes wrong, your draft stays as it was and you still get to see the new text in the chat.

**Master prompt**
- Works on short prompts too. Something like "do the second one" gets filled in from what you were just talking about.
- If it leaves your text alone, it tells you why. Press again and it rewrites it anyway.
- If you said "just brainstorm" or "ask me first", that stays in.

**The bar**
- No more vanishing in long, busy chats, and it stays after `/clear`.
- Faster. It looks the same.
- Fits narrow windows without cutting anything in half.
- Pressed a button by mistake? Slide off it before you let go and nothing happens.

**Also**
- Undo never touches anything you typed after a rewrite.
- If a model you picked is gone, it tells you. It won't quietly use another one.
- Error messages now say what to do.
- The Update button should work on Macs and npm installs too. I could only test it on Windows, so tell me if it doesn't.

Your settings stay as they are.

## 0.9.1 and before

See the [releases](https://github.com/LegacyGH7/claude-prompt-bar/releases).
