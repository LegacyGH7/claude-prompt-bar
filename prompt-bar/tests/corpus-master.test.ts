import { test } from 'claude-code/testing'
import { lost } from '../hooks/fix'
import { clean, isCut, parts, same } from '../hooks/master'
import { CORPUS, type Draft, type Reply } from './corpus-master.data'

// Replays every real Master prompt reply that the live runs stored (corpus-master.json) through the bar's own
// reading of a reply, and checks the things that have one right answer. No model is called.
//
// The corpus is data: corpus-master.json is the file to read and edit, corpus-master.data.ts is written from it
// by `node prompt-bar/tests/corpus-master.gen.mjs` (the test loader takes code files only).

// Cases that are known to be wrong today, by kind, as the ids a failure prints. Empty means strict.
// A case listed here must still be wrong: when it starts to pass, the test says so and it comes off the list.
const KNOWN: Record<string, readonly string[]> = {
  // "Old and new price in the first two sentences" is what "don't bury it" means. No shared word says so.
  'false-restore': ['big/B05-writing@opus-5-6', 'big/B05-writing@sonnet-5-6'],
  'dropped-explicit': [
    // "Don't delete those on a guess" is about rows, and looks like "do not guess digits".
    'jbig/B04-data-cleanup@sonnet-5-6~guess-digits',
  ],
  // "Same public function names, arguments and return values" is still there.
  'dropped-implicit': ['big/B08-refactor@opus-5-6~behaviour'],
  // A dictated sentence of 44 words without a full stop: the clause that comes back begins where the task begins.
  'leaning': ['B10-voice-note: Take out the ums and the long pauses anything over like 2 seconds but dont make it sound choppy.'],
}
// Set to true to have each failure end with every wrong id as one line, ready to paste into KNOWN.
const LIST_ALL = false

// ---- The one place that follows register.tsx, rewrite(), job 'master'. Change it when that changes. ----
type Landed = {
  /** incomplete: shown in the chat as cut off. kept: the draft is left alone. unusable: "cannot go in the box". same: no change. box: it went in. */
  way: 'incomplete' | 'kept' | 'unusable' | 'same' | 'box'
  /** What the box holds. */
  text: string
  /** The lines the bar itself put at the end: the draft's restrictions it found missing. */
  restored: string[]
  /** The X of the toast "Master prompt is in the box, but without X". */
  without: string | undefined
}
function press(raw: string, draft: string): Landed {
  const none = { text: '', restored: [], without: undefined }
  if (isCut(raw)) return { way: 'incomplete', ...none }
  const { prompt, kept } = parts(raw)
  if (kept !== undefined) return { way: 'kept', ...none }
  const text = clean(prompt, draft, 'master')
  if (text === '') return { way: 'unusable', ...none }
  if (same(text, draft)) return { way: 'same', ...none }

  return { way: 'box', text, restored: restored(text, prompt), without: lost(draft, text) }
}
// ---------------------------------------------------------------------------------------------------------

const DRAFTS = new Map(CORPUS.drafts.map(one => [one.id, one]))
const draftOf = (reply: Reply): Draft => DRAFTS.get(reply.draftId)!
const bare = (line: string) => line.replace(/\*\*/g, '').trim()

/** The last lines of the box that the model's own prompt does not have. */
function restored(box: string, sent: string): string[] {
  const own = new Set(sent.split('\n').map(bare))
  const out: string[] = []
  const lines = box.split('\n').map(bare)
  for (let at = lines.length - 1; at >= 0; at--) {
    const line = lines[at]!
    if (line === '') continue
    if (own.has(line)) break
    out.unshift(line)
  }

  return out
}

/** The model's prompt with some of its sentences taken out, and no empty list items left behind. */
function without(prompt: string, cuts: readonly string[]): string {
  let text = prompt
  for (const cut of cuts) text = text.split(cut).join('')

  return text.split('\n').map(line => line.trimEnd()).filter(line => !/^\s*(?:[-*•]|\d+[.)]|\*\*)\s*$/.test(line)).join('\n').replace(/\n{3,}/g, '\n\n').trim()
}
const wrap = (prompt: string) => `<prompt>\n${prompt}\n</prompt>`
const holds = (text: string, token: string) => new RegExp(`(?<![\\w.])${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?!\\w)`, 'i').test(text)
// The number of a list item is no part of what it says.
const sentencesOf = (draft: string) => draft.split(/(?<=[.!?؟;])\s+|\n+/).map(one => one.trim().replace(/^\d+[.)]\s+/, '').replace(/[.!?؟;]+$/, '').toLowerCase())

/** Passes when exactly the KNOWN cases of this kind are wrong. */
function settle(kind: string, total: number, wrong: Map<string, string>) {
  const known = new Set(KNOWN[kind] ?? [])
  const fresh = [...wrong].filter(([id]) => !known.has(id))
  const stale = [...known].filter(id => !wrong.has(id))
  if (fresh.length === 0 && stale.length === 0) return
  const lines = [`${kind}: ${wrong.size} of ${total} wrong${known.size > 0 ? `, ${fresh.length} of them not in KNOWN` : ''}`]
  for (const [id, why] of fresh.slice(0, 15)) lines.push(`  ${id}  ->  ${why.replace(/\s+/g, ' ').slice(0, 220)}`)
  if (fresh.length > 15) lines.push(`  ... and ${fresh.length - 15} more: ${fresh.slice(15).map(([id]) => id).join(' | ')}`)
  if (stale.length > 0) lines.push(`  now right, take them out of KNOWN.${kind}: ${stale.join(' | ')}`)
  if (LIST_ALL) lines.push(`KNOWN> ${JSON.stringify(kind)}: ${JSON.stringify([...wrong.keys()])},`)
  throw new Error(lines.join('\n'))
}

// Each real reply is pressed once; the variants are made from the ones that landed.
const pressed = CORPUS.replies.map(reply => ({ reply, draft: draftOf(reply), landed: press(reply.raw, draftOf(reply).draft) }))
const rewrites = pressed.filter(one => one.reply.expect === 'prompt')
const inBox = rewrites.filter(one => one.landed.way === 'box')

/** Each "dropped" variant: a real rewrite with every sentence that carries one restriction deleted. */
function* dropped() {
  for (const { reply, draft } of inBox) {
    const prompt = parts(reply.raw).prompt
    for (const restriction of draft.restrictions) {
      const cuts = reply.cuts[restriction.id]
      if (cuts === undefined || cuts.length === 0) continue
      yield { id: `${reply.id}~${restriction.id}`, draft, restriction, landed: press(wrap(without(prompt, cuts)), draft.draft) }
    }
  }
}
const variants = [...dropped()]

test('corpus: the data file is whole', () => {
  const wrong = new Map<string, string>()
  if (CORPUS.replies.length !== CORPUS.counts.replies || CORPUS.drafts.length !== CORPUS.counts.drafts) wrong.set('counts', 'the data file does not hold what its counts say')
  for (const reply of CORPUS.replies) if (!DRAFTS.has(reply.draftId) || typeof reply.raw !== 'string' || reply.raw === '') wrong.set(reply.id, 'no draft or no raw reply')
  for (const draft of CORPUS.drafts) for (const one of draft.restrictions) {
    if (!draft.draft.includes(one.said) || !new RegExp(one.carrier, 'iu').test(one.said) || !new RegExp(one.flag, 'iu').test(one.said)) wrong.set(`${draft.id}~${one.id}`, 'said, carrier and flag do not fit the draft')
  }
  if (variants.length === 0) wrong.set('variants', 'no dropped variant could be made')
  settle('corpus', CORPUS.replies.length, wrong)
})

test('corpus: a whole reply is never thrown out as incomplete or unusable', () => {
  const wrong = new Map<string, string>()
  for (const { reply, landed } of rewrites) {
    if (landed.way === 'incomplete') wrong.set(reply.id, 'read as incomplete: "It came back incomplete, so your draft was left as it is."')
    else if (landed.way === 'unusable') wrong.set(reply.id, 'emptied by clean(): "It came back in a form that cannot go in the box"')
    else if (landed.way === 'same') wrong.set(reply.id, 'read as the same as the draft')
  }
  settle('thrown-out', rewrites.length, wrong)
})

test('corpus: a keep answer is read as keep, and a rewrite is not', () => {
  const wrong = new Map<string, string>()
  for (const { reply, landed } of pressed) {
    if (reply.expect === 'kept' && landed.way !== 'kept') wrong.set(reply.id, `a <kept> answer was read as ${landed.way}`)
    if (reply.expect === 'prompt' && landed.way === 'kept') wrong.set(reply.id, 'a rewrite was read as kept')
  }
  settle('keep-misread', pressed.length, wrong)
})

test('corpus: no "but without X" warning when X is there in other words or another form', () => {
  const wrong = new Map<string, string>()
  for (const { reply, landed } of inBox) {
    if (landed.without !== undefined && !reply.missing.includes(landed.without)) wrong.set(reply.id, `toast: but without "${landed.without}"`)
  }
  settle('false-without', inBox.length, wrong)
})

test('corpus: no restriction is put back that the rewrite already holds', () => {
  const wrong = new Map<string, string>()
  for (const { reply, draft, landed } of inBox) {
    const may = draft.restrictions.filter(one => reply.dropped.includes(one.id) || one.id in reply.disputed).map(one => new RegExp(one.flag, 'iu'))
    const extra = landed.restored.filter(line => !may.some(flag => flag.test(line)))
    if (extra.length > 0) wrong.set(reply.id, `put back: ${extra.map(line => JSON.stringify(line)).join(', ')}`)
  }
  settle('false-restore', inBox.length, wrong)
})

function missed(form: 'explicit' | 'implicit') {
  const wrong = new Map<string, string>()
  const of = variants.filter(one => one.restriction.form === form)
  for (const { id, restriction, landed } of of) {
    if (landed.way !== 'box') wrong.set(id, `the variant came back as ${landed.way}`)
    else if (!landed.restored.some(line => new RegExp(restriction.flag, 'iu').test(line))) wrong.set(id, `"${restriction.said}" was deleted and not put back${landed.restored.length > 0 ? ` (put back instead: ${landed.restored.join(' / ')})` : ''}`)
  }
  // The model's own drops, where a person judged that it dropped one.
  if (form === 'explicit') for (const { reply, draft, landed } of inBox) for (const id of reply.dropped) {
    const restriction = draft.restrictions.find(one => one.id === id)!
    if (!landed.restored.some(line => new RegExp(restriction.flag, 'iu').test(line))) wrong.set(`${reply.id}~${id}~real`, `the model dropped "${restriction.said}" and the bar did not put it back`)
  }

  return { total: of.length, wrong }
}

test('corpus: a restriction said with do not / never / ask me, deleted from a real rewrite, is put back', () => {
  const { total, wrong } = missed('explicit')
  settle('dropped-explicit', total, wrong)
})

test('corpus: a limit said another way (only once, nothing else, at most, wait for my OK), deleted from a real rewrite, is put back', () => {
  const { total, wrong } = missed('implicit')
  settle('dropped-implicit', total, wrong)
})

/** Every distinct line the bar put back, on the real replies and on the variants. */
function putBack(): { id: string; line: string; draft: Draft }[] {
  const seen = new Map<string, { id: string; line: string; draft: Draft }>()
  const add = (draft: Draft, lines: readonly string[]) => { for (const line of lines) seen.set(`${draft.id}: ${line}`, { id: `${draft.id}: ${line}`, line, draft }) }
  for (const { draft, landed } of inBox) add(draft, landed.restored)
  for (const { draft, landed } of variants) add(draft, landed.restored)

  return [...seen.values()]
}

test('corpus: a restriction that is put back is a finished sentence, not a fragment', () => {
  const wrong = new Map<string, string>()
  const lines = putBack()
  for (const { id, line } of lines) {
    if (/^\p{Ll}/u.test(line)) wrong.set(id, 'starts with a small letter')
    else if (!/[.!?؟。！？…:]["')\]]?$/.test(line)) wrong.set(id, 'has no end mark')
  }
  settle('fragment', lines.length, wrong)
})

test('corpus: a restriction that is put back does not lean on words that were left behind', () => {
  const wrong = new Map<string, string>()
  const lines = putBack()
  for (const { id, line, draft } of lines) {
    const whole = sentencesOf(draft.draft).includes(line.replace(/[.!?؟]+$/, '').toLowerCase())
    const leans = /\b(?:it|them|they|those|these|that one|this one)\b/i.exec(line)
    // "If a date can be read both ways, flag it" says itself what "it" is.
    // So does "Leave a phone blank if it can't be parsed".
    const named = /^if\b.*\ban? \w+\b.*\b(?:it|them)\b/i.test(line) || /\b(?:an?|any) \w+\b.*\bif it\b/i.test(line)
    // "Keep the old server running for 72 hours, do not shut it down" brings along what "it" is.
    const brings = /^(?!(?:do not|don'?t|never|no|not|only)\b)[^,;]{12,}[,;].*\b(?:it|them)\b/i.test(line)
    if (!whole && leans && !named && !brings) wrong.set(id, `"${leans[0]}" has nothing to point at: the line is only part of the draft's sentence`)
  }
  settle('leaning', lines.length, wrong)
})

test('corpus: an exact thing of the draft, deleted from a real rewrite, is still warned about', () => {
  const wrong = new Map<string, string>()
  let total = 0
  for (const { reply, draft } of inBox) {
    const prompt = parts(reply.raw).prompt
    for (const [token, cuts] of Object.entries(reply.factCuts)) {
      total++
      const landed = press(wrap(without(prompt, cuts)), draft.draft)
      // Put back with a restriction: it is in the box again, so there is nothing to warn about.
      if (landed.way === 'box' && !holds(landed.text, token) && landed.without === undefined) wrong.set(`${reply.id}~${token}`, `"${token}" is gone from the box and no toast says so`)
    }
  }
  settle('fact-gone-silent', total, wrong)
})
