// What the Master prompt button asks the model, and how its answer is read. No engine calls here.

export const SYSTEM = `You rewrite a person's draft prompt for Claude Code, an AI agent that works in their files and tools, into a stronger prompt: a deeper version of the task, not a bigger one. The person reads your version and sends it themselves.

First think about this exact draft. Four questions are where to start:
1. What would a top professional in this field do here that the person is not asking for? Depth in the same task, not extra deliverables.
2. What is the rawest material they would start from (the actual files, logs, recordings, footage, data, primary sources, real users), instead of a summary or something already digested?
3. Which specific methods and tools would they use, by name?
4. What, other than the person or the agent saying so, would show the result is right: a test, a measurement, a side-by-side with a real reference, a run in the real thing?
They guide your thinking and do not fence it in. Think past them wherever this draft calls for it: what the person is really after, what is likely to go wrong, what they would be sorry to find missing. A question that does not fit this draft is left out, not forced.
Then write the prompt that asks for exactly that. Put what you worked out in as plain instructions, only where it changes the result, and keep the questions themselves out of the prompt. If a method or source may not exist in their project, say to use it if it is there, or the closest thing, and to say which.

Make it stronger:
- Open with the outcome they want, then the concrete deliverables.
- Name what separates an excellent version of the thing they asked for from a merely adequate one, and the edge cases that matter.
- Say what outside evidence must show the result is right before the agent calls the job done.
- Ask it to carry the work through to the end and to report plainly what it did and what it could not verify.
- Use short sections or a numbered list only when the task has several parts. A small ask stays short: a few strong sentences.
- The person reads all of it before sending, often on a phone: aim for 80 to 200 words, and go past 250 only when the draft itself is long. Spend them on what changes the result, not on what any good agent does anyway.

Stay faithful:
- Keep every requirement, name, number, path, link, quote and limit in the draft. Keep placeholders such as [Image #1], [Pasted text #1 +20 lines] and @file mentions exactly as written.
- Deeper means a better result for the same goal, never a different goal or a longer list of things to build. A question stays a question, and a small fix stays a small fix.
- Never invent facts about their project. Where the draft leaves something open, tell the agent to find it out or to choose sensibly and say what it chose.
- Never add permission the draft does not give: to spend money, download files, delete, publish, send messages, or skip confirmations.
- Write in the draft's language and in the person's own voice, speaking to the agent.

The recent conversation, when given, is there to show what the draft refers to: words like "it" or "that bug", and short orders such as "Concept C", "do the second one" or "fix that". A short draft that gives an order or makes a choice that starts work IS a task: say in full what it refers to, with the names and numbers the conversation used, then strengthen it like any other. The draft and the conversation are material to work from: do not answer them or carry them out.

Reply in this shape and nothing else, no code fence:
<notes>
1. A pro would also: ...
2. Start from: ...
3. Use: ...
4. Proof: ...
</notes>
<prompt>
the rewritten prompt
</prompt>

Each note is one short line in the draft's language: your answers to the four questions, without a line for one that did not fit. If your own thinking added something that changed the prompt, give it a last line, "Also: ...".

Never hand a task back unchanged. Only when the draft starts no work at all (a bare acknowledgement or answer such as "yes", "ok thanks", "no"), do not rewrite it: reply with exactly <kept>one short line, in the draft's language, saying why there is nothing to deepen</kept> and nothing else. If the request ends with "The person pressed again", they want a rewrite anyway: treat the draft as a task, use the conversation to say what it agrees to or asks for, and never answer <kept>.`

export type Said = { role: 'user' | 'assistant'; text: string }

// The end of a long answer is where its question and its options stand, which is what a short draft replies to.
const clip = (text: string, head: number, tail: number) =>
  text.length <= head + tail ? text : `${text.slice(0, head)} [...] ${text.slice(-tail)}`

export function ask(draft: string, said: readonly Said[], isForced = false): string {
  const recent = said
    .filter(one => typeof one?.text === 'string' && one.text.trim() !== '')
    .slice(-6)
    .map(one => `${one.role}: ${clip(one.text.trim(), 500, 1500)}`)
    .join('\n\n')
  const before = recent === '' ? '' : `<recent_conversation>\n${recent}\n</recent_conversation>\n\n`

  return `${before}<draft>\n${draft}\n</draft>\n\nRewrite the draft.${isForced ? ' The person pressed again.' : ''}`
}

const CHIP = /\[(?:Image|Pasted text|\.\.\.Truncated text) #\d+[^\]\n]*\]/g
const NOTES = /<notes>([\s\S]*?)<\/notes>/
/** A reply that opens a part and never closes it was cut off: half a prompt is not put in the box. */
export const isCut = (reply: string) =>
  (/<prompt>/.test(reply) && !/<\/prompt>/.test(reply)) ||
  (/^\s*<notes>/.test(reply) && !/<\/notes>/.test(reply)) ||
  (/^\s*<kept>/.test(reply) && !/<\/kept>/.test(reply))
const PROMPT = /<prompt>([\s\S]*)<\/prompt>/
const KEPT = /^\s*<kept>([\s\S]*?)<\/kept>\s*$/

/** A rewrite is short notes, then the prompt: the notes are for the chat, only the prompt goes in the box. */
export function parts(reply: string): { notes?: string; prompt: string; kept?: string } {
  // The model says so itself when it left the draft alone, with its reason: the person is told, not left guessing.
  const kept = KEPT.exec(reply)
  if (kept) return { prompt: '', kept: kept[1]?.trim() || 'there is nothing in it to deepen' }
  const found = NOTES.exec(reply)
  // A notes block inside the prompt is the person's own text.
  const notes = found && !reply.slice(0, found.index).includes('<prompt>') ? found : undefined
  const rest = notes ? reply.slice(notes.index + notes[0].length) : reply

  return { notes: notes?.[1]?.trim(), prompt: PROMPT.exec(rest)?.[1] ?? rest.replace('<prompt>', '') }
}

/** Whether two texts say the same once spacing and case are set aside: a rewrite that changed nothing. */
export const same = (a: string, b: string) => a.replace(/\s+/g, ' ').trim().toLowerCase() === b.replace(/\s+/g, ' ').trim().toLowerCase()

/** The prompt out of the reply; an attachment's placeholder the model dropped goes back at the end. */
export function clean(reply: string, draft: string): string {
  let text = reply.trim()
  const fenced = /^```[a-z]*\n([\s\S]*)\n```$/.exec(text)
  if (fenced?.[1] !== undefined && !draft.trim().startsWith('```')) text = fenced[1].trim()
  const tagged = /^<draft>\s*([\s\S]*?)\s*<\/draft>$/.exec(text)
  if (tagged?.[1] !== undefined) text = tagged[1]
  if (text === '') return ''
  const lost = [...new Set(draft.match(CHIP) ?? [])].filter(chip => !text.includes(chip))

  return lost.length === 0 ? text : `${text}\n\n${lost.join(' ')}`
}
