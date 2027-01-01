import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import sharp from 'sharp'
import { load, stats } from '../scripts/corpus.mjs'
import { source, hash } from '../scripts/source.mjs'
import { readManifest } from '../scripts/versions.mjs'
import { convert, verifyImage } from '../scripts/images.mjs'

function fixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'corpus-test-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  fs.cpSync('example', root, { recursive: true })
  return root
}
function cli(root, command, ...args) {
  return spawnSync(process.execPath, ['scripts/cli.mjs', command, '--root', root, ...args], {
    encoding: 'utf8',
  })
}
function good(result) {
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout)
}
function edit(file, fn) {
  const x = JSON.parse(fs.readFileSync(file))
  fn(x)
  fs.writeFileSync(file, JSON.stringify(x))
}

test('样例及跨书复用', async () => {
  const src = source('example')
  const c = await load(src, { strict: true })
  assert.equal(stats(c).reusedReferences, 1)
  assert.equal(stats(c).extended, 1)
  assert.equal(readManifest(src, c).manifest.version, 'corpus-v1.1')
})

for (const [file, change, error] of [
  ['books/phone', (b) => b.items.push('absent'), /missing/],
  ['books/phone', (b) => b.items.push('charge'), /schema/],
  ['books/phone', (b) => (b.items[0] = { entryId: 'charge', imageOverride: {} }), /schema/],
  ['books/phone', (b) => (b.cover = {}), /schema/],
  ['entries/charge', (e) => (e.senses[0].image = {}), /schema/],
  ['entries/charge', (e) => (e.senses = e.senses.slice(2)), /schema/],
  ['entries/charge', (e) => (e.senses[1].id = 'power'), /duplicate/],
  ['entries/charge', (e) => (e.relations[0].entryId = 'charge'), /relation/],
  ['entries/charge', (e) => (e.mainImage = null), /schema/],
  ['entries/circle', (e) => (e.mainImage.sha256 = '0'.repeat(64)), /missing/],
  ['entries/run-out-of', (e) => (e.forms = []), /form/],
  [
    'entries/run-out-of',
    (e) => (e.senses[0].examples[0].en = 'Ran out of time, ran out of luck.'),
    /blank/,
  ],
  ['entries/charge', (e) => (e.senses[0].examples[0].en = 'aécharge!'), /blank/],
  ['entries/charge', (e) => (e.senses[0].examples[0].hint = 'charge'), /hint/],
  ['entries/circle', (e) => (e.text = 'ＣHARGE'), /headword/],
])
  test(file + ' ' + error + ' ' + change, async (t) => {
    const root = fixture(t)
    edit(path.join(root, file + '.json'), change)
    await assert.rejects(load(source(root)), error)
  })

test('拒绝转义后同名的嵌套 JSON 键、链接及非语料文件', async (t) => {
  const root = fixture(t),
    file = path.join(root, 'entries/bad.json')
  fs.writeFileSync(file, '{"x":{"k":1,"\\u006b":2}}')
  await assert.rejects(load(source(root)), /duplicate-key/)
  fs.symlinkSync('bad.json', path.join(root, 'entries/link.json'))
  assert.throws(() => source(root), /file/)
})

test('校验图片编码及摘要，重复转换不覆盖原件', async (t) => {
  const root = fixture(t),
    output = path.join(root, 'out')
  const src = path.join(root, 'photo.png')
  await sharp({ create: { width: 1500, height: 900, channels: 3, background: '#219673' } })
    .png()
    .toFile(src)
  const original = hash(fs.readFileSync(src))
  const a = await convert(src, output)
  assert.deepEqual(await convert(src, output), a)
  assert.equal(hash(fs.readFileSync(src)), original)
  const meta = await sharp(a.file).metadata()
  assert.equal(meta.format, 'webp')
  assert(meta.width <= 1280 && meta.height <= 720)
  await assert.rejects(verifyImage(fs.readFileSync(src), 'fake.webp'), /format/)
  await assert.rejects(verifyImage(Buffer.alloc(2097153), 'large.webp'), /size/)
  fs.copyFileSync(a.file, path.join(root, 'assets', a.sha256 + '.webp'))
  await assert.rejects(load(source(root)), /unused/)
  fs.writeFileSync(a.file, 'existing')
  await assert.rejects(convert(src, output), /collision/)
  assert.equal(fs.readFileSync(a.file, 'utf8'), 'existing')
})

test('空库可统计，不能发布', (t) => {
  const root = fixture(t)
  const empty = path.join(root, 'empty')
  fs.mkdirSync(empty)
  assert.equal(good(cli(empty, 'stats')).entries, 0)
  assert.match(cli(empty, 'manifest', '--version', 'corpus-v1.1').stderr, /empty/)
})

test('清单可重复构建，验证能检测字节变化', (t) => {
  const root = fixture(t)
  const gen = () => good(cli(root, 'manifest', '--version', 'corpus-v1.1')).sha256
  assert.equal(gen(), gen())
  assert.equal(good(cli(root, 'verify')).sha256, gen())
  fs.appendFileSync(path.join(root, 'books/phone.json'), '\n')
  assert.match(cli(root, 'verify').stderr, /mismatch/)
})

test('从 Git 基线生成版本，检查下架确认、内容差异及累计记录', (t) => {
  const root = fixture(t)
  const git = (...args) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd: root },
    )
  git('init', '-q')
  const commit = () => {
    git('add', '.')
    git('commit', '-qm', 'test')
  }
  commit()
  fs.unlinkSync(path.join(root, 'books/actions.json'))
  edit(path.join(root, 'entries/charge.json'), (e) => (e.senses[0].zh = '充电'))
  const changes = good(cli(root, 'diff', '--base', 'HEAD'))
  assert.deepEqual(changes.coreChanged, ['charge'])
  assert.deepEqual(changes.books.removed, ['actions'])
  const args = ['--base', 'HEAD', '--version', 'corpus-v1.2']
  const before = fs.readFileSync(path.join(root, 'manifest.json'))
  assert.match(cli(root, 'manifest', ...args).stderr, /review/)
  assert.deepEqual(fs.readFileSync(path.join(root, 'manifest.json')), before)
  good(cli(root, 'manifest', ...args, '--approve-changes'))
  good(cli(root, 'verify', '--base', 'HEAD'))
  commit()
  good(cli(root, 'verify', '--ref', 'HEAD', '--base', 'HEAD~1'))
  good(cli(root, 'manifest', '--base', 'HEAD', '--version', 'corpus-v1.3'))
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'))).withdrawn.books, [
    'actions',
  ])
  edit(path.join(root, 'manifest.json'), (m) => (m.withdrawn.books = []))
  assert.match(cli(root, 'verify', '--base', 'HEAD').stderr, /history/)
})

test('无图书目允许超过一批，词条总量与书目引用分开统计', async (t) => {
  const root = fixture(t)
  const ids = []
  for (let i = 0; i < 21; i++) {
    const e = JSON.parse(fs.readFileSync(path.join(root, 'entries/charge.json')))
    e.id = 'sample-' + i
    e.text = 'test' + i
    e.forms.push('charge')
    fs.writeFileSync(path.join(root, 'entries', e.id + '.json'), JSON.stringify(e))
    ids.push(e.id)
  }
  edit(path.join(root, 'books/phone.json'), (b) => (b.items = ids))
  const c = await load(source(root))
  assert.equal(c.books.get('phone').items.length, 21)
  assert.equal(stats(c).entries, 24)
})

test('路径错误不误报空库', (t) => {
  assert.throws(() => source(path.join(fixture(t), 'missing')), /root/)
})

test('从标签打包可重现，排除工作区，增量只含变化文件', t => {
  const root = fixture(t)
  const git = (...args) => execFileSync('git', ['-c','user.name=Test','-c','user.email=test@example.invalid',...args],{cwd:root})
  const pack = (...args) => spawnSync(process.execPath,[path.resolve('scripts/pack.mjs'),'--version',...args],{cwd:root,encoding:'utf8'})
  git('init','-q')
  git('add','.')
  git('commit','-qm','initial')
  assert.notEqual(pack('HEAD').status,0)
  assert.notEqual(pack('corpus-v1.1').status,0)
  git('tag','corpus-v1.1')
  const first = good(pack('corpus-v1.1'))
  assert.equal(first.sha256,hash(fs.readFileSync(path.join(root,first.zip))))
  edit(path.join(root,'books/phone.json'),b=>{b.title+='新版'})
  assert.equal(first.sha256,good(pack('corpus-v1.1')).sha256)
  good(cli(root,'manifest','--version','corpus-v1.2','--base','corpus-v1.1'))
  git('add','books','manifest.json')
  git('commit','-qm','update')
  git('tag','-a','corpus-v1.2','-m','release')
  const delta=good(pack('corpus-v1.2','--base','corpus-v1.1'))
  assert.equal(delta.changedFiles,1)
  assert.deepEqual(delta.base,first.target)
  assert.notEqual(pack('corpus-v1.1','--base','corpus-v1.2').status,0)
})

test('V2 轻量关联与义项约束', async (t) => {
  const root = fixture(t)
  const entry = path.join(root, 'entries/charge.json')
  edit(entry, e => {
    e.schemaVersion = 2
    e.relations.push({ type:'synonym', senseId:e.senses[0].id, text:'recharge', zh:'再充电', note:'强调重新充电。' })
    e.senses[0].phrases = [{text:'on charge',zh:'正在充电'}]
    e.senses[0].mistakes = [{wrong:'He charge it.', correct:'He charges it.',note:'第三人称单数。'}]
  })
  await load(source(root))
  const original = fs.readFileSync(entry)
  for (const change of [
    e => delete e.relations[1].zh,
    e => delete e.relations[1].senseId,
    e => e.relations[1].senseId='absent',
    e => e.relations[1].text='CHARGE',
    e => e.relations[1].entryId='absent',
    e => e.relations[1].ipa='invalid',
    e => e.relations.push({...e.relations[1],text:'Recharge'}),
    e => e.senses[0].mistakes[0].correct='He charge it.',
    e => e.schemaVersion=1,
  ]) {
    fs.writeFileSync(entry,original)
    edit(entry,change)
    await assert.rejects(load(source(root)),/schema|relation|mistake|duplicate/)
  }
})
