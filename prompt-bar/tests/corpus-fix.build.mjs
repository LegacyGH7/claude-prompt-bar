// Writes corpus-fix.data.ts from corpus-fix.json: the engine that runs the tests loads no .json file.
// Run after every edit of corpus-fix.json:  node tests/corpus-fix.build.mjs
import { readFileSync, writeFileSync } from 'node:fs'

const here = import.meta.dirname
const corpus = JSON.parse(readFileSync(here + '/corpus-fix.json', 'utf8'))
const ids = new Set()
for (const pair of corpus.pairs) {
  if (ids.has(pair.id)) throw new Error('Two pairs are called ' + pair.id)
  ids.add(pair.id)
  if (!['accept', 'refuse', 'either'].includes(pair.want)) throw new Error(pair.id + ' wants ' + pair.want)
  if (typeof pair.draft !== 'string' || typeof pair.reply !== 'string' || !pair.draft || !pair.reply) throw new Error(pair.id + ' has no draft or reply')
  if (pair.want === 'refuse' && !pair.category) throw new Error(pair.id + ' is refused without a category')
}
const row = pair => JSON.stringify({ id: pair.id, kind: pair.kind, want: pair.want, weight: pair.weight, category: pair.category, why: pair.why, from: pair.from[0], draft: pair.draft, reply: pair.reply })
  .replace(/[\u2028\u2029]/g, one => '\\u' + one.charCodeAt(0).toString(16))
writeFileSync(here + '/corpus-fix.data.ts', `// Made from corpus-fix.json by corpus-fix.build.mjs. Do not edit: change the .json and run the script again.
export type Pair = {
  id: string
  kind: 'live' | 'probe'
  want: 'accept' | 'refuse' | 'either'
  weight?: 'clear' | 'judgment'
  category?: string
  why?: string
  from: string
  draft: string
  reply: string
}

export const pairs: readonly Pair[] = [
${corpus.pairs.map(pair => '  ' + row(pair) + ',').join('\n')}
]
`)
console.log(`corpus-fix.data.ts: ${corpus.pairs.length} pairs`)
