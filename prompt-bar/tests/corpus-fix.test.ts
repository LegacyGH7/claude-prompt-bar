import { test } from 'claude-code/testing'
import * as rules from '../hooks/fix'
import { clean } from '../hooks/master'
import { pairs, type Pair } from './corpus-fix.data'

// Replays every stored Fix text reply (real model replies and the auditors' probe pairs) through the
// checks register.tsx runs before a reply may replace the draft, and compares with the outcome a
// careful person wants (corpus-fix.json). The pairs are data: nothing is sent to a model.
//
// KNOWN is the list of pairs the rules get wrong today. A pair that is wrong and not in KNOWN fails
// the test. A pair in KNOWN that is right now is reported, so the list can be shortened: the run
// prints the list to paste here.
const KNOWN: readonly string[] = [
  'L025', // The person's doubt became a plain question. Every word is there, so only a reader can tell.
  'L034', // A long text said in other words ("like" is "around"), with nothing dropped that a rule can name.
  'L045', // "bas" is "but" in one Arabic dialect and "only" in another: which one was meant is a guess.
  'L066', // Quotation marks set round a word the person did not quote. Good corrections do the same.
]

type Got = { got: 'accept' | 'refuse' | 'same'; rule: string }

/** What rewrite() in register.tsx does with a Fix text reply, step for step. */
function outcome(draft: string, reply: string): Got {
  if (rules.isCommand(draft)) return { got: 'refuse', rule: 'command (no request is sent)' }
  const text = clean(reply, draft, 'fix')
  if (text === '') return { got: 'refuse', rule: 'clean (cannot go in the box)' }
  const gone = rules.lost(draft, text)
  if (gone !== undefined) return { got: 'refuse', rule: `lost ${JSON.stringify(gone.length > 40 ? gone.slice(0, 40) + '…' : gone)}` }
  if (rules.grew(draft, text)) {
    // A later fix.ts may say which kind of change it saw.
    const named = (rules as { changed?: (draft: string, text: string) => string | undefined }).changed?.(draft, text)

    return { got: 'refuse', rule: named === undefined ? 'grew' : `grew (${named})` }
  }

  return text === draft.trim() ? { got: 'same', rule: 'nothing to fix' } : { got: 'accept', rule: '' }
}

type Miss = { pair: Pair; side: 'accepted' | 'refused'; rule: string }
const brief = (text: string) => {
  const line = text.replace(/\s+/g, ' ').trim()

  return line.length > 110 ? line.slice(0, 110) + '…' : line
}
const say = (text: string) => (globalThis as { console?: { log(line: string): void } }).console?.log(text)

// "same" changes nothing in the box, so it is never wrong. "either" is never counted.
const misses: Miss[] = []
for (const pair of pairs) {
  if (pair.want === 'either') continue
  const { got, rule } = outcome(pair.draft, pair.reply)
  if (pair.want === 'refuse' && got === 'accept') misses.push({ pair, side: 'accepted', rule })
  if (pair.want === 'accept' && got === 'refuse') misses.push({ pair, side: 'refused', rule })
}
const known = new Set(KNOWN)
const wrong = new Set(misses.map(one => one.pair.id))
const fresh = misses.filter(one => !known.has(one.pair.id))
const healed = KNOWN.filter(id => !wrong.has(id))

const show = (one: Miss) => [
  `  ${known.has(one.pair.id) ? 'known' : 'NEW  '} ${one.pair.id} ${one.pair.weight ?? ''} ${one.side === 'accepted' ? `[${one.pair.category ?? ''}]` : `by ${one.rule}`}  (${one.pair.from})`,
  `        draft: ${brief(one.pair.draft)}`,
  `        reply: ${brief(one.pair.reply)}`,
  ...(one.pair.why ? [`        why:   ${one.pair.why}`] : []),
].join('\n')
const tally = (side: Miss['side'], kind: Pair['kind'], weight: Pair['weight']) =>
  misses.filter(one => one.side === side && one.pair.kind === kind && one.pair.weight === weight).length
const of = (want: Pair['want'], kind: Pair['kind']) => pairs.filter(pair => pair.want === want && pair.kind === kind).length

function report(): string {
  const accepted = misses.filter(one => one.side === 'accepted')
  const refused = misses.filter(one => one.side === 'refused')
  const byCategory = new Map<string, number>()
  for (const one of accepted) byCategory.set(one.pair.category ?? '?', (byCategory.get(one.pair.category ?? '?') ?? 0) + 1)
  const byRule = new Map<string, number>()
  for (const one of refused) byRule.set(one.rule.split(' ')[0]!, (byRule.get(one.rule.split(' ')[0]!) ?? 0) + 1)
  const list = (count: Map<string, number>) => [...count].sort((a, b) => b[1] - a[1]).map(([name, times]) => `${name} ${times}`).join(', ') || 'none'

  return [
    '',
    `FIX TEXT REPLAY CORPUS: ${pairs.length} pairs, ${misses.length} wrong (${fresh.length} new, ${healed.length} of the known ones are right now)`,
    `  WRONGLY ACCEPTED (should be refused, goes in the box): ${accepted.length} of ${of('refuse', 'live') + of('refuse', 'probe')}`,
    `    real model replies: ${tally('accepted', 'live', 'clear')} clear + ${tally('accepted', 'live', 'judgment')} judgment, of ${of('refuse', 'live')}`,
    `    probe pairs:        ${tally('accepted', 'probe', 'clear')} clear + ${tally('accepted', 'probe', 'judgment')} judgment, of ${of('refuse', 'probe')}`,
    `    by category: ${list(byCategory)}`,
    `  WRONGLY REFUSED (a good correction, the draft is left as it is): ${refused.length} of ${of('accept', 'live') + of('accept', 'probe')}`,
    `    real model replies: ${tally('refused', 'live', 'clear')} clear + ${tally('refused', 'live', 'judgment')} judgment, of ${of('accept', 'live')}`,
    `    probe pairs:        ${tally('refused', 'probe', 'clear')} clear + ${tally('refused', 'probe', 'judgment')} judgment, of ${of('accept', 'probe')}`,
    `    by rule: ${list(byRule)}`,
    '',
    'WRONGLY ACCEPTED',
    ...accepted.map(show),
    '',
    'WRONGLY REFUSED',
    ...refused.map(show),
    ...(healed.length === 0 ? [] : ['', `RIGHT NOW, take out of KNOWN: ${healed.join(' ')}`]),
    ...(fresh.length === 0 && healed.length === 0 ? [] : ['', 'KNOWN for this state of the rules:', `const KNOWN: readonly string[] = ${JSON.stringify([...wrong].sort())}`.replace(/","/g, '", "')]),
    '',
  ].join('\n')
}
say(report())

const failure = (side: Miss['side'], what: string) => {
  const bad = fresh.filter(one => one.side === side)
  if (bad.length > 0) throw new Error(`${bad.length} ${what}, not in KNOWN:\n${bad.map(show).join('\n')}`)
}

test('Fix text replay: no reply a careful person would refuse goes in the box, beyond the known ones', () => {
  failure('accepted', 'damaged replies would go in the box')
})

test('Fix text replay: no good correction is refused, beyond the known ones', () => {
  failure('refused', 'good corrections would be refused')
})

test('Fix text replay: the corpus is whole and the known list names real pairs', () => {
  const ids = new Set(pairs.map(pair => pair.id))
  const stray = KNOWN.filter(id => !ids.has(id) || pairs.find(pair => pair.id === id)?.want === 'either')
  if (ids.size !== pairs.length) throw new Error('Two pairs share an id. Run node tests/corpus-fix.build.mjs.')
  if (pairs.length < 500) throw new Error(`Only ${pairs.length} pairs: corpus-fix.data.ts is cut short.`)
  if (new Set(KNOWN).size !== KNOWN.length) throw new Error('KNOWN names a pair twice.')
  if (stray.length > 0) throw new Error(`KNOWN names pairs that are not counted: ${stray.join(' ')}`)
})
