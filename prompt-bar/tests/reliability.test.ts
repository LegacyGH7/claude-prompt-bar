import { expect, test } from 'claude-code/testing'
import { register, rewrite } from '../hooks/register'
import { MODELS, efforts } from '../hooks/float'
import { SYSTEM } from '../hooks/master'

const good = { isAnswered: true, text: 'Improve this page.', usage: {} }
function desktop() {
  const events: Record<string, Function> = {}
  const on = (name: string, ...args: any[]) => { events[args[0]?.component ?? name] = args.at(-1) }
  register(on as any, { frame: false, updates: false } as any)
  const w = {
    calls: [] as any[], store: {} as Record<string, unknown>, draft: 'improve page',
    logs: [] as string[], messages: [] as string[], copies: [] as string[], draws: 0, fills: 0,
    usage: {} as any, answer: async (): Promise<any> => good, history: [] as unknown[],
    every: new Set<Function>(), after: new Set<Function>(), now: 5000,
  }
  const timer = (a: Set<Function>) => (_ms: number, f: Function) => {
    a.add(f)
    return { cancel() { a.delete(f) } }
  }
  const engine: any = {
    clock: { now: async () => w.now, every: timer(w.every), after: timer(w.after) },
    ui: {
      log: (s: string) => w.logs.push(s), toast: (s: string) => w.messages.push(s),
      invalidate: () => w.draws++, resolve: () => ({ Box:'Box', Button:'Button', Text:'Text', Svg:'Svg', Client:'Client' }),
      copy: async ({ text }: any) => { w.copies.push(text); return { isCopied: true } },
    },
    prompt: {
      read: async () => ({ text: w.draft }),
      fill: async ({text}:any) => { w.fills++; w.draft = text; return { isFilled:true } },
    },
    model: { complete: async (r:any) => {
      w.calls.push(r)
      const reply = await w.answer()
      // Master prompt answers inside its tag; a test that is not about that writes the text alone.
      return r.system === SYSTEM && typeof reply?.text === 'string' && reply.text && !reply.text.includes('<') ? { ...reply, text: '<prompt>' + reply.text + '</prompt>' } : reply
    } },
    store: { get: async (k:string) => w.store[k] ?? (k === 'master.mode' ? 'standard' : undefined), set: async (k:string, v:any) => { w.store[k]=v } },
    session: { messages: async () => w.history, usage: async () => w.usage },
  }
  const fire = (key:string, args:object = {}) => events[key]!(engine,{surface:'desktop', ...args},()=>null)
  // The next press comes a second after this one is done: sooner it would be a double click.
  const press = async (press:string) => { await fire('ui.message',{element:'bar',data:{press}}); w.now += 1000 }
  const start = () => fire('session.start')
  const above = (width=100,hasSurvey=false) => fire('AbovePrompt',{props:{bodyColumns:width,hasSurvey}})
  const beside = () => fire('BesidePrompt',{props:{maxColumns:14,floatColumns:100}})
  const fault = (module='hooks/bar.tsx') => fire('ui.fault',{module})
  start()
  return {w,engine,fire,press,start,above,beside,fault}
}

test('unknown saved versions and broken effort preferences cannot trigger a paid default', async () => {
  const {w,press} = desktop()
  for (const [key,value] of [['master.model','claude-retired-0'],['master.effort','extreme'],['master.model',{}]] as const) {
    w.store = { [key]:value }
    await press('master')
    expect(w.calls.length).toBe(0)
    expect(w.messages.at(-1)).toContain('Model/Effort')
  }
  await press('pick:master:model:haiku')
  await press('master')
  expect(w.calls[0].model).toBe('haiku')
})

test('every exact chooser version is passed through and never requests an unavailable effort',async()=>{
  const {w,press} = desktop()
  for (const family of MODELS) for (const v of family.versions) {
    w.store = {'master.model':v.id,'master.effort':'xhigh'}
    w.draft = 'improve page'
    await press('master')
    expect(w.calls.at(-1).model).toBe(v.id)
    const allowed = efforts(v.id)
    expect(allowed.length ? allowed.includes(w.calls.at(-1).effort) : w.calls.at(-1).effort === undefined).toBe(true)
  }
})

test('API errors are actionable and redact raw responses, including tokens and private text',async()=>{
  const {w,press}=desktop()
  for (const status of [400,401,403,404,408,429,500,502,503,504,529]) {
    const count = w.calls.length
    w.answer=async()=>({isAnswered:false,reason:'api-error',error:'opaque-private-fixture',status})
    await press('master')
    expect(w.calls.length).toBe(count+1)
    expect(w.draft).toBe('improve page')
    expect(w.logs.at(-1)).toContain(String(status))
    expect([...w.messages,...w.logs].join(' ')).not.toContain('opaque-private-fixture')
  }
  w.answer=async()=>good
  await press('master')
  expect(w.draft).toBe(good.text)
})

test('offline, malformed, cancelled and timed out responses release both locks without retries',async()=>{
  const {w,press}=desktop()
  for(const job of ['fix','master']) {
    for (const error of [null,{}, {isAnswered:true,text:7},{isAnswered:false,reason:'timeout'},{isAnswered:false,reason:'cancelled'},new Error('private network fixture')]) {
      const n=w.calls.length
      w.answer=async()=>{if(error instanceof Error)throw error;return error}
      await press(job)
      expect(w.calls.length).toBe(n+1)
      expect(w.fills).toBe(0)
    }
  }
  expect(w.messages.join(' ')).not.toContain('private network fixture')
  w.answer=async()=>good
  await press('fix')
  expect(w.draft).toBe(good.text)
})

test('a conversation restart invalidates the in-flight rewrite even if both drafts match', async()=>{
  const {w,start,press}=desktop()
  w.answer=async()=>{start();return good}
  await press('master')
  expect(w.fills).toBe(0)
  expect(w.copies.length).toBe(0)
  w.answer=async()=>good
  await press('fix')
  expect(w.draft).toBe(good.text)
  start()
  await press('undo-fix')
  expect(w.draft).toBe(good.text)
})

test('tabs, fresh lines, deletion, paste and attachments supersede a late rewrite without clipboard access',async()=>{
  const {w,press,fire}=desktop()
  for(const text of ['improve page\n','improve page\t','','[Image #1]','[Pasted text #2]','New text.']) {
    await fire('prompt.submit')
    w.draft='improve page'
    w.answer=async()=>{w.draft=text;return good}
    await press('master')
    expect(w.draft).toBe(text)
    // It was paid for, so it can still be read in the chat. The clipboard is not touched.
    expect(w.logs.at(-1)).toContain(good.text)
    expect(w.copies.length).toBe(0)
  }
})

test('bad telemetry and failed preference reads never hide both controls or silently bill a model', async()=>{
  const {w,engine,above,beside,press}=desktop()
  for(const usage of [{rateLimits:{}},{rateLimits:[null],context:{percent:-1}},{rateLimits:'bad',promptCache:{expiresAt:'bad'}}]){
    w.usage=usage
    await above(80)
    expect(Boolean(await beside())).toBe(true)
  }
  engine.store.get=async()=>{throw new Error('storage unreachable')}
  expect(Boolean(await beside())).toBe(true)
  await press('fix')
  expect(w.calls.length).toBe(0)
})

test('restarts cancel stale recovery and leave a single live tick', async()=>{
  const {start,w,fault,above,beside}=desktop()
  await above()
  await fault()
  await fault('hooks/side.tsx')
  expect(w.after.size).toBe(1)
  start()
  expect(w.after.size).toBe(0)
  expect(w.every.size).toBe(1)
  expect(Boolean(await above())).toBe(false)
  expect(Boolean(await beside())).toBe(true)
  expect(w.calls.length).toBe(0)
})

test('a feedback survey and repeated paired timeouts never bring the framed bar: the floating one returns',async()=>{
  const {w,above,beside,fault,start}=desktop()
  try {
    await above()
    for (let i=0;i<2;i++) { await fault(); for (const retry of w.after) { w.after.delete(retry); retry() } }
    await fault()
    await fault('hooks/side.tsx')
    expect(Boolean(await above(77,true))).toBe(false)
    expect(Boolean(await beside())).toBe(false)
    expect(w.after.size).toBe(1)
    for (const retry of w.after) { w.after.delete(retry); retry() }
    expect(Boolean(await above(77,true))).toBe(false)
    expect(Boolean(await beside())).toBe(true)
  } finally {start()}
})


test('12 simulated hours: 2880 timer ticks, streaming bursts, survey, compaction, sleep and recovery', async()=>{
  const {w,engine,above,beside,fire,fault,start} = desktop()
  let now=0
  engine.clock.now=async()=>now
  let top=0, side=0, failures=0
  for(let i=0;i<2880;i++){
    if(i && i%720===0) start()
    now+=15_000
    for(const tick of w.every) tick()
    if(i%720===150){
      await fault('hooks/bar.tsx')
      await fault('hooks/side.tsx')
      expect(w.after.size).toBe(1)
      failures++
    }
    if(i%720===158) for(const retry of w.after){w.after.delete(retry);retry()}
    if (i===1270) now+=300_000
    if (i===1450) now-=300_000
    w.usage={context:{percent:i%101}, rateLimits:i%80===0?null:[{kind:'five_hour',percentUsed:i%99}],
      promptCache:{ttl:'5m',expiresAt:now+(i%22-1)*15000,isWarm:true}}
    for(let burst=0;burst<4;burst++) await fire('session.measure')
    const row=await above(45+(i*37)%135,i%30===0)
    const floating=await beside()
    if(row) top++
    if(floating) side++
    // One fault in hours: the few ticks before the retry show nothing, never the framed bar, and never both.
    const paused=i%720>=150 && i%720<158
    if(row || Boolean(floating)===paused) throw new Error('missing or framed render at tick '+i)
    if(i%40===0) await fire('prompt.submit',{origin:{kind:'background'}})
  }
  expect({top,side,failures}).toEqual({top:0,side:2848,failures:4})
  expect(w.every.size).toBe(1)
  expect(w.after.size).toBe(0)
  expect(w.calls.length).toBe(0)
  expect(w.fills).toBe(0)
})

test('a box that takes no text keeps the draft, and the rewrite is shown in the chat',async()=>{
  const {engine,w,press}=desktop()
  engine.prompt.fill=async()=>({isFilled:false,refusal:'dialog'})
  await press('master')
  expect(w.draft).toBe('improve page')
  expect(w.logs.at(-1)).toContain(good.text)
  expect(w.copies).toEqual([])
  // The next press is a new request, not a hidden second meaning of the button.
  await press('master')
  expect(w.calls.length).toBe(2)
})

test('text that landed without an answer from the app still has its Undo',async()=>{
  const {engine,w,press}=desktop()
  engine.prompt.fill=async({text}:any)=>{w.draft=text;return {isFilled:false,refusal:'unanswered'}}
  await press('master')
  expect(w.draft).toBe(good.text)
  await press('undo-master')
  expect(w.draft).toBe('improve page')
})

test('Master prompt says which exact detail it left out',async()=>{
  const {w,press}=desktop()
  w.draft='improve page https://example.invalid/a'
  await press('master')
  expect(w.draft).toBe(good.text)
  expect(w.messages.at(-1)).toContain('https://example.invalid/a')
})

test('a limit past 100 reads 100%, and one without a reset time is shown',async()=>{
  const {w,above,beside}=desktop()
  w.usage={rateLimits:[{kind:'five_hour',percentUsed:104,resetsAt:null},{kind:'seven_day',percentUsed:7}]}
  await above()
  const tree=JSON.stringify(await beside())
  expect(tree).toContain('100%')
  expect(tree).toContain('7%')
})

test('a mid-request model change, tool result and compaction keep Undo tied to the actual draft',async()=>{
  const {w,press,fire}=desktop()
  w.history = Array.from({length:80},(_,n)=>({role:n%10?'tool':'assistant',text:n%10?'DO_NOT_INCLUDE'.repeat(5000):'Decision '+n}))
  w.answer=async()=>{
    await press('pick:master:model:sonnet')
    await fire('session.measure')
    await fire('prompt.submit',{origin:{kind:'background'}})
    return good
  }
  await press('master')
  expect(w.calls[0].prompt).not.toContain('DO_NOT_INCLUDE')
  expect(w.calls[0].prompt).toContain('Decision 70')
  expect(w.calls[0].model).not.toBe('sonnet')
  await press('undo-master')
  expect(w.draft).toBe('improve page')
  await press('master')
  expect(w.calls[1].model).toBe('sonnet')
})

test('the original send and a delayed error cannot release a new session lock',async()=>{
  const {w,press,start}=desktop()
  const resolvers: Function[]=[]
  const starters: Function[]=[]
  w.answer=async()=>new Promise(resolve=>{resolvers.push(resolve);starters.shift()!()})
  const begin=async()=>{
    const entered=new Promise<void>(r=>starters.push(r))
    const task=press('master')
    await entered
    return {task}
  }
  const first=await begin()
  start()
  const second=await begin()
  resolvers[0]!({isAnswered:false,reason:'timeout'})
  await first.task
  expect(w.logs).toEqual([])
  w.answer=async()=>good
  await press('fix')
  expect(w.calls.length).toBe(2)
  resolvers[1]!(good)
  await second.task
  expect(w.fills).toBe(1)
})

test('a real command or blank draft never enters either rewrite pipeline',async()=>{
  const {w,press}=desktop()
  // Behind Side chat's /btw stands a draft like any other (flow.test.ts): a command behind it, or nothing, is still left alone.
  for(const text of ['  ','/compact','/review diff','! fetch','!echo 1','\u200b/clear','/btw /compact','/btw ','/plugins','/plugins install x']){
    w.draft=text
    await press('fix')
    await press('master')
  }
  expect(w.calls.length).toBe(0)
  for(const text of ['/Game/Maps/Cafe looks dark','C:\\Games\\Main.cpp needs review']){
    w.draft=text
    await press('fix')
    await press('master')
  }
  expect(w.calls.length).toBe(4)
  // Fix Text lost the path, so it left the draft. Master prompt is delivered, and says that the path is missing.
  expect(w.fills).toBe(2)
  expect(w.messages.at(-1)).toContain('Main.cpp')
})


test('session end cancels tick, recovery and all pending edits', async()=>{
  const {w,fire,fault,press}=desktop()
  w.answer=async()=>{await fault();await fire('session.end');return good}
  await press('fix')
  expect(w.fills).toBe(0)
  expect(w.after.size).toBe(0)
  expect(w.every.size).toBe(0)
})

test('late concurrent floating render cannot remount the discarded frame over the fallback',async()=>{
  const {above,beside,fault,start,engine}=desktop()
  await above()
  let finish!:(x:object)=>void
  engine.session.usage=()=>new Promise(r=>{finish=r})
  try {
    const view=beside()
    await fault()
    finish({})
    expect(Boolean(await view)).toBe(false)
  } finally {start()}
})


test('Side chat cannot restore a stale draft across typing, submit or reconnect',async()=>{
  for(const event of ['typing','session.start','prompt.submit']) {
    const {w,engine,fire}=desktop()
    let first=true
    engine.prompt.read=async()=>{
      const text=w.draft
      if(first){first=false;if(event!=='typing')await fire(event);w.draft='newer'}
      return {text}
    }
    await fire('ui.message',{element:'side',data:'press'})
    expect(w.fills).toBe(0)
    expect(w.draft).toBe('newer')
  }
})

test('edits in transit survive both the final rewrite read and the Undo read',async()=>{
  for(const job of ['fix','undo-fix']) {
    const {w,engine,press}=desktop()
    if(job==='undo-fix')await press('fix')
    let n=0
    engine.prompt.read=async()=>{
      const text=w.draft
      if(++n===1)w.draft='latest'
      return {text}
    }
    await press(job)
    expect(w.draft).toBe('latest')
  }
})

test('notes and reasons are shown whole, without control characters and not without end',async()=>{
  const {w,press}=desktop()
  w.answer=async()=>({...good,text:'<notes>1. Improve the page\u001b[31m first.\n'+'x'.repeat(4000)+'</notes><prompt>Improve this page.</prompt>'})
  await press('master')
  expect(w.logs.at(-1)).toContain('1. Improve the page')
  expect(w.logs.at(-1)).not.toContain('\u001b')
  expect(w.logs.at(-1)!.length < 1700).toBe(true)
  w.answer=async()=>({...good,text:'<kept>"Yes" does not say which one: reply A or B.</kept>'})
  await press('master')
  expect(w.messages.at(-1)).toContain('reply A or B')
  expect(w.logs.at(-1)).toContain('reply A or B')
})

test('malformed client messages cannot trigger a rewrite, flip Side chat or change preferences',async()=>{
  const {w,fire}=desktop()
  for (const data of [null, {}, 'bogus', {press:42}, {press:'pick:fix:model:opus:unexpected'}]) {
    await fire('ui.message',{element:'side',data})
    await fire('ui.message',{element:'bar',data})
  }
  expect(w.calls.length).toBe(0)
  expect(w.fills).toBe(0)
  expect(w.store).toEqual({})
  await fire('ui.message',{element:'side',data:'press'})
  expect(w.draft).toBe('/btw improve page')
})

test('invalid or refused preference writes never open an unrelated action or leak an error', async()=>{
  const {w,press,engine}=desktop()
  engine.store.set=async()=>{throw new Error('sensitive store error')}
  for (const action of ['fold','pick:fix:model:opus','pick:look:tone:dark']) {
    await press(action)
    expect(w.messages.at(-1)).toContain('settings')
  }
  expect(w.messages.join(' ')).not.toContain('sensitive store error')
  expect(w.calls.length).toBe(0)
  expect(w.fills).toBe(0)
})

test('/clear keeps the bar, its width and its one timer; leaving the session stops all of it', async () => {
  const { w, fire, above, beside } = desktop()
  await above()
  for (const reason of ['clear', 'resume', 'clear']) {
    await fire('session.end', { reason })
    expect(w.every.size).toBe(1)
    expect(await beside()).not.toBe(null)
  }
  await fire('session.end', { reason: 'prompt_input_exit' })
  expect(w.every.size).toBe(0)
})

test('a long draft gets room for its answer, and an answer that hit the limit never goes in the box', async () => {
  const { w, press } = desktop()
  w.draft = 'fix teh menu and the clock. '.repeat(500)
  w.answer = async () => ({ isAnswered: true, text: w.calls.at(-1).prompt.slice(8, 9000), usage: { output_tokens: w.calls.at(-1).maxTokens } })
  await press('fix')
  expect(w.calls[0].maxTokens).toBe(w.draft.length)
  expect(w.fills).toBe(0)
  expect(w.messages.at(-1)).toContain('incomplete')
})

test('a text that lands late has its Undo, and one that never lands does not block the Undo before it', async () => {
  const { engine, w, press } = desktop()
  await press('fix')
  expect(w.draft).toBe(good.text)
  let late = ''
  const fill = engine.prompt.fill
  engine.prompt.fill = async ({ text }: any) => { late = text; return { isFilled: false, refusal: 'unanswered' } }
  w.answer = async () => ({ ...good, text: 'Improve this page more.' })
  await press('master')
  expect(w.draft).toBe(good.text)
  engine.prompt.fill = fill
  w.draft = late
  await press('undo-master')
  expect(w.draft).toBe(good.text)
  engine.prompt.fill = async () => ({ isFilled: false, refusal: 'unanswered' })
  await press('fix')
  await press('master')
  engine.prompt.fill = fill
  await press('undo-master')
  await press('undo-fix')
  await press('undo-fix')
  expect(w.draft).toBe('improve page')
})

test('Master prompt never puts a question to the person in the box', async () => {
  const { w, press } = desktop()
  w.answer = async () => ({ ...good, text: 'I need to know which login you mean. <br>' })
  await press('master')
  expect(w.fills).toBe(0)
  expect(w.logs.at(-1)).toContain('which login you mean')
})

test('the terminal gets each line of a note or a shown rewrite as an entry of its own, the desktop app one entry', async () => {
  const picks = { model: 'claude-opus-5-6', effort: 'medium' } as const
  for (const surface of ['terminal', 'desktop'] as const) {
    const { w, engine } = desktop()
    const press = () => rewrite(engine, surface, 'master', { fix: picks, master: picks, advanced: picks } as any, false)
    w.answer = async () => ({ ...good, text: '<notes>1. First.\n\n2. Second.</notes><prompt>Improve this page.</prompt>' })
    await press()
    expect(w.logs).toEqual(surface === 'terminal' ? ['How a pro would take this (for you only, not sent):', '1. First.', '2. Second.'] : ['How a pro would take this (for you only, not sent):\n1. First.\n\n2. Second.'])
    w.logs.length = 0
    w.now += 1000 // sooner it would be a double click
    w.draft = 'improve page'
    w.answer = async () => ({ ...good, text: '<prompt>Improve this page.\nKeep the logo.</prompt>' })
    engine.prompt.fill = async () => ({ isFilled: false, refusal: 'dialog' })
    await press()
    expect(w.draft).toBe('improve page')
    expect(w.logs.length).toBe(surface === 'terminal' ? 3 : 1)
    expect(w.logs.at(-1)).toContain('Keep the logo.')
  }
})
