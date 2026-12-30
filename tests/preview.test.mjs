import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { source } from '../scripts/source.mjs'
import { load } from '../scripts/corpus.mjs'
import { preview } from '../scripts/preview.mjs'

test('图鉴目录、无图词分页、单书更新和过期检查', async (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'moyu-preview-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const file = path.join(root, 'README.md')
  fs.writeFileSync(file, 'intro\n<!-- books:start -->\n<!-- books:end -->\nfooter')
  const src = source(path.resolve('example'))
  const corpus = await load(src)
  const book = corpus.books.get('actions')
  book.items = Array(81).fill('charge')
  const run = (options = {}) => preview(root, src, corpus, options)
  const result = await run()
  assert.ok(result.generated.includes('actions.2.jpg'))
  assert.match(fs.readFileSync(file, 'utf8'), /^intro.*actions\.2\.jpg.*footer$/s)
  assert.deepEqual((await run({ check: true })).generated, [])
  await assert.rejects(run({ book: 'missing' }), /找不到指定单词本/)
  book.title += '练习'
  await assert.rejects(run({ check: true }), /预览已过期/)
  assert.deepEqual((await run({ book: 'actions' })).generated, ['actions.jpg', 'actions.2.jpg'])
  await run({ check: true })
  fs.appendFileSync(path.join(root, 'previews/actions.jpg'), 'broken')
  await assert.rejects(run({ check: true }), /预览已过期/)
})
