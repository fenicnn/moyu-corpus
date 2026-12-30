import fs from 'node:fs'
import { execFileSync } from 'node:child_process'
import { source } from './source.mjs'
import { load } from './corpus.mjs'
import { preview } from './preview.mjs'

const root = process.cwd()
const tracked = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
  encoding: 'utf8',
})
  .split('\0')
  .filter((file) => file && fs.lstatSync(file, { throwIfNoEntry: false }))
const allowed = /^(?:example\/)?assets\/[0-9a-f]{64}\.webp$/
const misplaced = tracked.filter(
  (file) =>
    /^(?:work|reviews|dist|candidates|revisions)\//i.test(file) ||
    /(^|\/)(?:revision-\d+|batch-\d+\.md)(?:\/|$)/i.test(file) ||
    (/\.(?:png|jpe?g|webp|gif|avif|heic|svg|html?|zip)$/i.test(file) &&
      !allowed.test(file) &&
      !/^previews\/[a-z0-9-]+(?:\.\d+)?\.jpg$/.test(file)),
)
if (misplaced.length) {
  console.error('请将以下过程文件移至 work/，已跟踪的文件还需从索引移除。\n' + misplaced.join('\n'))
  process.exitCode = 1
} else {
  const src = source(root)
  const corpus = await load(src)
  console.log(JSON.stringify(await preview(root, src, corpus, { check: true })))
}
