import fs from 'node:fs'
import path from 'node:path'
import { parseArgs, isDeepStrictEqual } from 'node:util'
import { randomUUID } from 'node:crypto'
import { check, hash, source } from './source.mjs'
import { convert } from './images.mjs'
import { load, stats } from './corpus.mjs'
import { diff, manifestFor, readManifest } from './versions.mjs'

const print = (value) => console.log(JSON.stringify(value, null, 2))
const usage = {
  preview: '[--book ID] [--check]',
  validate: '[--root DIR] [--ref REV]',
  stats: '[--root DIR] [--ref REV]',
  images: 'INPUT... [--out work/images]',
  diff: '--base REV [--ref REV] [--root DIR]',
  manifest: '--version corpus-v1.N [--base REV] [--root DIR] [--approve-changes]',
  verify: '[--ref REV] [--base REV] [--root DIR]',
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2)
  check(Object.hasOwn(usage, cmd), 'cli', 'command', Object.keys(usage).join(' | '))
  const options = { help: { type: 'boolean' } }
  for (const [, key] of usage[cmd].matchAll(/--([\w-]+)/g)) {
    options[key] = { type: key === 'approve-changes' || key === 'check' ? 'boolean' : 'string' }
  }
  const { values: v, positionals } = parseArgs({ args, options, allowPositionals: cmd === 'images' })
  if (v.help) return console.log('pnpm ' + cmd + ' ' + usage[cmd])
  if (cmd === 'images') {
    check(positionals.length, 'images', 'input', '请提供 PNG、JPEG 或 WebP 路径')
    for (const input of positionals) print(await convert(input, v.out ?? 'work/images'))
    return
  }
  const root = path.resolve(v.root ?? '.')
  const src = source(root, v.ref)
  const strict = cmd === 'manifest' || cmd === 'verify'
  const corpus = await load(src, { strict })
  if (cmd === 'preview') {
    const { preview } = await import('./preview.mjs')
    return print(await preview(root, src, corpus, v))
  }
  if (cmd === 'validate' || cmd === 'stats') {
    return print({ ok: true, commit: src.commit, ...(cmd === 'stats' ? stats(corpus) : corpus.counts) })
  }

  let base, changes
  if (v.base) {
    const prev = source(root, v.base)
    const old = await load(prev, { strict })
    if (strict) {
      base = readManifest(prev, old)
      if (v.base.startsWith('corpus-v1.'))
        check(v.base === base.manifest.version, 'manifest.json', 'tag', '基线标签与版本不一致')
    }
    changes = diff(old, corpus)
    if (cmd === 'diff') return print({ from: prev.commit, to: src.commit ?? 'working-tree', ...changes })
    changes.restored = {}
    for (const k of ['entries', 'books'])
      changes.restored[k] = base.manifest.withdrawn[k].filter((id) => corpus[k].has(id))
    const risks = [
      changes.entries.removed,
      changes.books.removed,
      changes.coreChanged,
      changes.headChanged,
      ...Object.values(changes.restored),
    ]
    if (cmd === 'manifest' && risks.some((xs) => xs.length) && !v['approve-changes']) {
      print(changes)
      throw new Error('[review] 下架、恢复、核心义或词头变化，请人工核对后使用 --approve-changes')
    }
  }
  check(cmd !== 'diff', 'diff', 'base', '请指定 --base REV')
  if (cmd === 'verify') {
    const current = readManifest(src, corpus)
    const expected = manifestFor(corpus, current.manifest.version, base)
    check(
      isDeepStrictEqual(expected, current.manifest),
      'manifest.json#/withdrawn',
      'history',
      '下架清单与基线不一致',
    )
    if (v.ref?.startsWith('corpus-v1.'))
      check(v.ref === expected.version, 'manifest.json', 'tag', '标签和版本不一致')
    return print({
      ok: true,
      version: expected.version,
      commit: src.commit,
      sha256: current.digest,
      changes,
      ...corpus.counts,
    })
  }
  check(v.version, 'manifest', 'version', '请指定 --version corpus-v1.N')
  const expected = manifestFor(corpus, v.version, base)
  if (src.files.has('manifest.json')) {
    const prior = JSON.parse(src.files.get('manifest.json')().toString())
    check(
      !prior.version?.match(/^corpus-v1\.[1-9][0-9]*$/) ||
        BigInt(prior.version.split('.')[1]) <= BigInt(v.version.split('.')[1]),
      'manifest.json',
      'downgrade',
      '禁止覆盖更高版本的清单',
    )
  }
  const text = JSON.stringify(expected, null, 2) + '\n'
  const target = path.join(root, 'manifest.json')
  const temp = target + '.' + randomUUID() + '.tmp'
  fs.writeFileSync(temp, text, { flag: 'wx' })
  try {
    fs.renameSync(temp, target)
  } finally {
    fs.rmSync(temp, { force: true })
  }
  print({ path: target, version: v.version, sha256: hash(text), changes, ...corpus.counts })
}
main().catch((err) => {
  console.error(err.message)
  process.exitCode = 1
})
