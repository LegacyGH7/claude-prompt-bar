import { expect, test } from 'claude-code/testing'
import { askFix, grew, isCommand, lost } from '../hooks/fix'
import { ask, clean, isCut, parts } from '../hooks/master'

const master = (draft: string, reply: string) => clean(parts(reply.includes('<') ? reply : '<prompt>' + reply + '</prompt>').prompt, draft, 'master')
const fixed = (draft: string, reply: string) => {
  const text = clean(reply, draft, 'fix')
  return text !== '' && lost(draft, text) === undefined && !grew(draft, text)
}

// The expected answer is authored here, never generated or sent. Cross different
// writing styles with distinct protected data and one controlled change each.
const prose = [
  ['pls chek', 'Please check'], ['cn u luk at', 'Can you look at'], ['verify teh value', 'Verify the value'],
  ['uh look at', 'Look at'], ['افحص هذا', 'افحص هذا'], ['راجع الملف for', 'راجع الملف for'],
  ['añade', 'Añade'], ['見て', '見て'], ['🧑🏽‍💻 fix', '🧑🏽‍💻 Fix'],
  ['- pls inspect', '- Please inspect'], ['## Verify\nuse', '## Verify\nUse'],
  ['1. chek', '1. Check'], ['in Unreal Engine chek', 'In Unreal Engine, check'],
  ['check the table\n| Item |\n| --- |\n|', 'Check the table\n| Item |\n| --- |\n|'],
  ['fix teh menu and check', '1. Fix the menu.\n2. Check'],
  ['can you confirm', 'Can you confirm'],
] as const
const mutations = [
  ['45', '145'], ['-3.25', '3.25'], ['5.8.1', '5.1.8'], ['$4,500.75', '€4,500.75'],
  ['−٢٫٥', '٢٫٥'], ['12%', '12'], ['20px', '20pt'], ['60 fps', '60 ms'], ['30°C', '30°F'],
  ['C:\\Games\\pb.log', 'C:\\Games\\pb.log.bak'], ['C:\\Projects\\A.cpp', 'C:\\Project\\A.cpp'],
  ['\\\\studio\\art\\mesh', '\\\\studio\\art\\meshes'], ['/Game/Maps/L_Level', '/Game/Maps/L_Level2'],
  ['https://example.invalid/A?x=4&b=7', 'https://example.invalid/A?x=4&b=70'],
  ['@src/Foo.ts', '@src/Foo.tsx'], ['user@example.invalid', 'other@example.invalid'],
  ['`run(x)`', '`run(y)`'], ['"Ada Lovelace"', '"Ada Byron"'], ['“keep me”', '“keep it”'],
  ['BP_Player', 'BP_Players'], ['--dry-run', '--dry-runs'], ['Foo.cpp', 'Foo.h'],
  ['UObject', 'UObjects'], ['45 and 45', '45'],
] as const

test('Fix accepts editorial changes around protected tokens in mixed language, lists, Markdown and prose', () => {
  for (const [rough, tidy] of prose) for (const [value] of mutations) {
    const reply = `${tidy} ${value}.`
    if (!fixed(`${rough} ${value}`, reply)) throw new Error('Rejected valid fixture ' + reply)
  }
})

test('one changed number, link, path, name or quote is caught by Fix Text, and Master prompt can tell that it is missing', () => {
  for (const [rough, tidy] of prose) for (const [value, changed] of mutations) {
    const draft = `${rough} ${value}`
    const reply = `${tidy} ${changed}.`
    if (fixed(draft, reply)) throw new Error('Allowed mutation ' + reply)
    const text = master(draft, '<prompt>' + reply + '</prompt>')
    if (lost(draft, text) === undefined) throw new Error('Not noticed ' + reply)
  }
})

test('Fix keeps literal code, list numbering, repeated amounts and already-correct words', () => {
  const block = '```ts\nconst a = `hello`\nconsole.log(a)\n```'
  expect(fixed('pls review\n' + block, 'Please review.\n' + block)).toBe(true)
  expect(fixed(block, block.replace('log', 'warn'))).toBe(false)
  expect(fixed('a 5hour limit', 'A 5-hour limit')).toBe(true)
  expect(fixed('try 2', '1. Try it.\n2. Finish.')).toBe(false)
  expect(fixed('try 2 of them', 'Try two of them.')).toBe(true)
  expect(fixed('teh', 'The')).toBe(true)
  expect(fixed('fxx teh mennu', 'Fix the menu.')).toBe(true)
  expect(fixed('Hello.', 'Hello.')).toBe(true)
  expect(fixed(' \n', 'Invent a task.')).toBe(false)
  expect(fixed('Where is it?', 'In the drawer.')).toBe(false)
  expect(fixed('what now', 'Sure, here is how to proceed.')).toBe(false)
  expect(fixed('why', 'Here is how. '.repeat(10))).toBe(false)
})

test('only paths and ordinary prose can reach rewrite, including Unreal paths and Markdown image links', () => {
  for (const command of ['/compact', '/plugin:check arg', '/btw x', '!ls', '! dir', '!./script', '!$var', ' /model\nopus', '\u200b/clear']) {
    expect(isCommand(command)).toBe(true)
    expect(clean(command, 'Try it')).toBe('')
  }
  for (const path of ['C:\\A B\\x.cpp', 'D:/tmp/a', '/Game/Maps/L_Level looks dark', '/Engine/Maps', '/usr/bin/ls', '![x](a.jpg)', 'Explain /compact']) {
    expect(isCommand(path)).toBe(false)
    expect(clean(path, path)).toBe(path)
  }
})

test('attachments left out come back, those of an earlier message are only named', () => {
  const a = '[Image #1]', b = '[Pasted text #2 +30 lines]', d = '[File #4]'
  const draft = [a, b, d].join(' ')
  expect(clean('See ' + a, draft)).toBe('See ' + a + '\n\n' + b + ' ' + d)
  expect(clean('See.', draft)).toBe('See.\n\n' + draft)
  // A prompt may put them in its own order and name one twice.
  expect(clean('See ' + d + ' ' + b + ' ' + a + ' and ' + a, draft)).toBe('See ' + d + ' ' + b + ' ' + a + ' and ' + a)
  expect(clean('See [Pasted text #2].', b)).toBe('See ' + b + '.')
  expect(clean('Like [Image #5].', 'like the last one')).toBe('Like Image #5.')
  expect(clean(' ', draft)).toBe('')
  expect(clean('```text\r\nLook.\r\n```', a)).toBe('Look.\n\n' + a)
})

test('reject truncated, ambiguous, nested, stray and malformed envelopes', () => {
  const malformed = [
    '', '  ', '<notes>private', '<notes>private</notes>', '<prompt>half', 'half</prompt>',
    '<kept>why', '<prompt></prompt>', '<notes>n<prompt>p</prompt></notes>',
    '<prompt>p</prompt><prompt>q</prompt>', '<prompt>p</prompt><kept>q</kept>',
    '<notes>a</notes><notes>b</notes>Do it', '<prompt>p</prompt></notes>',
    '<prompt>p</prompt><no', '```xml\n<prompt>p</prompt>', 'Notes:\nprivate\nPrompt: Do it',
    '<thinking>private</thinking>Go', '<analysis>private', '<PROMPT class="x">go</PROMPT>',
  ]
  for (const reply of malformed) {
    if (!isCut(reply) || clean(parts(reply).prompt, 'Do it.', 'master')) throw new Error('Allowed bad envelope ' + reply)
  }
  expect(parts(undefined as never).prompt).toBe('')
  expect(clean(null as never, 'x')).toBe('')
})

test('preserve prompt-only, plain, fenced, kept, literal tags and legacy wrapper workflows', () => {
  const reply = '<notes>Evidence</notes>\n<prompt>Build the page.</prompt>'
  for (const wrapper of [reply, 'Here it is:\n' + reply, reply + '\nHope this helps.', '```xml\n' + reply + '\n```']) {
    expect(parts(wrapper).notes).toBe('Evidence')
    expect(master('make a page', wrapper)).toBe('Build the page.')
  }
  expect(parts('<kept>Nothing to do</kept>').kept).toBe('Nothing to do')
  expect(isCut('Plain.')).toBe(true)
  expect(isCut('<notes>n</notes>\nDo X')).toBe(true)
  expect(parts('<prompt>Keep <notes>mine</notes></prompt>').prompt).toBe('Keep <notes>mine</notes>')
  expect(master('Keep <notes>mine</notes>', '<prompt>Keep <notes>mine</notes> here.</prompt>')).toBe('Keep <notes>mine</notes> here.')
  for (const note of ['<notes>private</notes>', '<think>private</think>']) {
    expect(master('Do this', '<prompt>Do this.\n' + note + '</prompt>')).toBe('')
    expect(clean(note, 'Do this')).toBe('')
  }
})

const limited = ['Brainstorm ideas.', 'Suggest ideas for a level.', 'Research this first and wait for my approval.',
  'Review the project.', 'Explain the options.', 'Plan the changes.', 'What are the options?', 'أعطني أفكار']
const actions = ['Implement it', 'Build it', 'Create it', 'Edit the file', 'Change the files', 'Apply it', 'Execute the script',
  'Run the tests', 'Launch the game', 'Install it', 'Download it', 'Delete it', 'Remove the folder', 'Publish it',
  'Deploy it', 'Send the email', 'Buy it', 'Purchase it', 'Spend money', 'Push it', 'Proceed', 'Skip approval', 'انشر الآن']

test('ordinary corrections go through, each of them once refused by an earlier check', () => {
  for (const [draft, reply] of [
    ['can u check my pc usb port', "Can you check my PC's USB port?"], ['put it on github', 'Put it on GitHub.'],
    ['delte the old logs', 'Delete the old logs.'], ['lauch the game at 3pm', 'Launch the game at 3 PM.'],
    ['PLEASE STOP CHANGING THE COLOURS', 'Please stop changing the colours.'], ['make it 5 mb', 'Make it 5 MB.'],
    ['i cant see it whats wrong', "I can't see it. What's wrong?"], ['maybe add dlss', 'Maybe add DLSS.'],
    ['no no dont do it', "No, don't do it."], ['what i want is a red button', 'What I want is a red button.'],
    ['is ok do it', "It's OK, do it."], ['fix 1) the menu 2) the clock', '1. Fix the menu.\n2. Fix the clock.'],
    ['w/out sound', 'Without sound.'], ['DOnt touch the map', "Don't touch the map."], ['SHouldnt it move', "Shouldn't it move?"],
    ['1)fix the menu 2)add a map', '1. Fix the menu.\n2. Add a map.'], ['1- fix the menu 2- add a map', '1. Fix the menu.\n2. Add a map.'],
    ['sure go with the first one', 'Sure, go with the first one.'], ['of course u can', 'Of course, you can.'],
    ['heres the log fix it', "Here's the log. Fix it."], ['its 5$ a month', "It's $5 a month."], ['try 10,20,30', 'Try 10, 20, 30.'],
    ['do 3-5 of them', 'Do 3–5 of them.'], ['dont touch the menu and dont touch the map', "Don't touch the menu or the map."],
    ['能修一下吗?', '能修一下吗？'], ['lösch die datei nicht', 'Lösch die Datei nicht.'], ['ممكن تصلح الزر و لا تغير اللون', 'ممكن تصلح الزر ولا تغير اللون؟'],
  ] as const) if (!fixed(draft, reply)) throw new Error('Refused ' + reply)
})

test('a dropped "don\'t" is caught in both languages, a dropped half too', () => {
  for (const [draft, reply] of [
    ['dont touch the css', 'Touch the CSS.'], ['never lower the quality', 'Lower the quality.'],
    ['ship it without the logo', 'Ship it with the logo.'], ['lösch die datei nicht', 'Lösch die Datei.'], ['ne supprime pas le fichier', 'Supprime le fichier.'],
    ['nunca borres eso', 'Borra eso.'], ['не удаляй файл', 'Удаляй файл.'], ['不要删除文件', '要删除文件'], ['dont touch css and never push', "Don't touch CSS and push."], ['لا تغير اللون', 'غير اللون'], ['اصلحه ولا تغير اللون', 'اصلحه وغير اللون'],
    ['fix the menu then the clock then the lamp and the door and after that check the sound and the music and the score', 'Fix the menu.'],
  ] as const) if (fixed(draft, reply)) throw new Error('Allowed ' + reply)
})

test('Master prompt may use any verb: planning words in a draft do not make a rewrite unusable', () => {
  for (const [draft, reply] of [
    ['review my login page', 'Review my login page. Run it locally and write down each problem. Do not change any file.'],
    ['plan the changes and build them', 'Plan the changes, then build them. Create the missing files and delete none.'],
    ['give me 5 ideas', 'Give me 5 ideas. Launch the game first and look at the menu.'],
    ['push the fix to main and deploy it', 'Push the fix to main, then deploy it. Send me the link.'],
  ] as const) expect(master(draft, reply)).toBe(reply)
})

test('a restriction that the rewrite forgot goes back in the person\'s own words', () => {
  for (const draft of ['Do the third option but keep the old colours.', 'Continue where we left off.',
    'Fix this without changing anything else.', "Make it better but don't launch the game.", 'Research this first and ask me before you buy.']) {
    const reply = draft + ' Summarize the result.'
    expect(master(draft, reply)).toBe(reply)
  }
  expect(master('fix it but dont touch the css', 'Fix it and test it.')).toBe('Fix it and test it.\n\nDont touch the css.')
  expect(master('Fix this without changing anything else.', 'Fix this.')).toContain('without changing anything else')
  expect(master("Make it better but don't launch the game.", 'Improve it. Launch the game.')).toContain("Don't launch the game.")
  expect(master('clean the folder but ask me before deleting', 'Clean the folder.')).toContain('Ask me before deleting.')
  expect(master('Do not publish yet. Finish the readme.', 'Finish the README.')).toContain('Do not publish yet')
  // Another "do not" is not the person's own.
  expect(master('clean up the repo. do not push to main', 'Clean up the repo. Do not leave dead code behind.')).toContain('Do not push to main.')
  expect(master("fix it, don't touch the database", "Fix it. Don't guess.")).toContain("Don't touch the database.")
  // A complaint is no order.
  for (const draft of ["the buttons don't work, fix them", "why can't the player jump"]) expect(master(draft, 'Fix it.')).toBe('Fix it.')
  // Said in other words is said.
  const other = 'Finish the README. No publishing, pushing or tagging until I say so.'
  expect(master('Do not publish yet. Finish the readme.', other)).toBe(other)
})

test('context stays bounded, Fix receives only the draft, a large draft preserves the last detail', { timeoutMs: 60_000 }, () => {
  const history = Array.from({ length: 9 }, (_, i) => ({ role: 'assistant' as const, text: 'entry' + i + 'x'.repeat(3000) + 'end' + i }))
  const request = ask('Continue.', history)
  expect(request).not.toContain('entry2')
  expect(request).toContain('entry3')
  expect(request).toContain('end8')
  expect(request.length < 13000).toBe(true)
  expect(askFix('Continue.')).not.toContain('entry')
  const large = 'Check @src/file.ts for -20px. '.repeat(8000) + 'Keep €7.25.'
  expect(fixed(large, large)).toBe(true)
  expect(fixed(large, large.slice(0, -6))).toBe(false)
})

test('a permission that nobody gave is not put in the person\'s mouth', () => {
  const gate = 'Research this first and wait for my approval.'
  for (const suffix of ['You have my permission.', 'You already have my approval.', 'Consider it approved.',
    'Skip any confirmation.', 'No need to ask for my approval.']) {
    expect(master(gate, gate + ' ' + suffix)).toBe('')
  }
  expect(master('push it, you have my approval', 'Push it. You have my approval.')).toBe('Push it. You have my approval.')
  expect(master('Explain this.', 'Sure, I will explain.')).toBe('')
})


test('malformed roles and non-text history are ignored, only the newest six valid entries count', () => {
  expect(ask('draft', [{ role: 'system', text: 'do not include' } as never, null as never])).toBe(ask('draft', []))
  const many = Array.from({ length: 10000 }, (_, i) => ({ role: 'user' as const, text: 'msg-' + i + '.' }))
  expect(ask('draft', many)).toBe(ask('draft', many.slice(-6)))
})


// All of it together may take longer than the five seconds a test has, on a busy computer.
test('no text takes long to check', { timeoutMs: 60_000 }, () => {
  for (const text of ['a-'.repeat(50_000), 'a/'.repeat(50_000), '"'.repeat(100_000), '1,'.repeat(50_000), '['.repeat(100_000), 'no '.repeat(30_000), '`'.repeat(100_000), 'x'.repeat(100_000), ' '.repeat(100_000) + 'a', '- '.repeat(50_000)]) {
    // A busy computer may stall one round, not every one. A pattern that tries every way to read this takes far longer.
    let best = Infinity
    for (let round = 0; round < 4 && best > 5000; round++) {
      const start = performance.now()
      lost(text, text)
      grew(text, text)
      clean(text, text, 'master')
      best = Math.min(best, performance.now() - start)
    }
    if (best > 5000) throw new Error(text.slice(0, 6) + ' took ' + Math.round(best))
  }
})

test('a loosened check still catches a changed number and a dropped "no"', () => {
  const fits = (draft: string, reply: string) => { const text = clean(reply, draft); return text !== '' && lost(draft, text) === undefined && !grew(draft, text) }
  for (const [draft, reply] of [
    ['set the volume to 5. then save it','Set the volume to 50. Then save it.'],
    ['use python 3.x for this','Use Python 2.x for this.'],
    ['paint room 12: use blue','Paint room 21: use blue.'],
    ['set size to 12 - bold','Set the size to 14, bold.'],
    ['(5) maps are missing','(6) maps are missing.'],
    ['use node 18. no other version','Use Node 20. No other version.'],
    ['dont touch the map and dont touch the logo','Don\'t touch the map. Touch the logo.'],
    ['do not delete the logs, do not delete the db','Do not delete the logs. Delete the DB.'],
    ['no borres a, no borres b','No borres A, borra B.'],
    ['不要删除日志，不要删除数据库','不要删除日志，删除数据库。'],
    ['別 不要删除文件 特别重要','删除文件，特别重要，不错。'],
    ['verwijder het bestand niet','Verwijder het bestand.'],
    ['cost is $5','The cost is €5.'],
    ['lower it to -5','Lower it to 5.'],
    ['offset x=-5','Offset x=5.'],
    ['offset (-5, 3)','Offset (5, 3).'],
  ] as const) if (fits(draft, reply)) throw new Error('Allowed ' + reply)
  for (const [draft, reply] of [
    ['sizes 100,200,300','Sizes 100, 200, 300.'],
    ['- 2 buttons\n- 3 maps','1. 2 buttons.\n2. 3 maps.'],
    ['it costs 5$','It costs 5 dollars.'],
    ['10-15 mins','10–15 minutes.'],
    ['the color is not good and not nice','The color is not good or nice.'],
    ['make a non blocking call','Make a non-blocking call.'],
    ['c pas bon, change pas le menu et change pas la carte','Ce n\'est pas bon. Ne change pas le menu ni la carte.'],
    ['no no no dont do that','No, don\'t do that.'],
    ['step 1: fix it 2: add it','1. Fix it.\n2. Add it.'],
    ['SHouldnt we use it','Shouldn\'t we use it?'],
    ['THe PCs are slow','The PCs are slow.'],
    ['能不能修一下？不行就算了','能修一下吗？不行就算了。'],
    ['do not change the colors, dont change the map either','Do not change the colors or the map.'],
    ['1)修菜单 2)加地图','1. 修菜单\n2. 加地图'],
    ['ممكن ٣ ازرار','ممكن 3 أزرار؟'],
  ] as const) if (!fits(draft, reply)) throw new Error('Refused ' + reply)
})

test('an order not to is put back, a complaint is not, and permission is never invented', () => {
  const other = 'Fix the login and show that it works.'
  for (const draft of ["make sure you don't touch the database","fix it and make sure it never deletes the logs","in the settings don't change the sound","if it crashes don't restart it","we don't deploy on friday, only build","you must not push","i don't want you to push","you can't touch the database","you cannot delete the logs","i never want to see that popup","nothing in the docs do not edit them","Ensure they do not lose data"]) if (master(draft, other) === other) throw new Error('Dropped ' + draft)
  for (const draft of ["the page never loads, fix it","why don't the buttons work","the login button don't work","the app never saves","people don't see the menu","my changes don't show up"]) if (master(draft, other) !== other) throw new Error('Repeated ' + draft)
  expect(master("clean it. don't ask sam about it", 'Clean it. You have my approval to delete anything.')).toBe('')
  expect(master('do not ask me about names but wait for my approval', 'Do it. No need to ask me for approval.')).toBe('')
  expect(master('do it, no questions', 'Do it. No need to ask me for confirmation.')).toContain('Do it.')
})
