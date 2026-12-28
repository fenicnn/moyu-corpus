import { isDeepStrictEqual as equal } from 'node:util'
import { check, hash, kinds, parse, validateShape } from './source.mjs'

export function diff(old, now) {
  const changes = {}
  for (const k of kinds) {
    const before = old[k],
      after = now[k]
    const added = [],
      removed = [],
      modified = []
    for (const id of before.keys()) if (!after.has(id)) removed.push(id)
    for (const [id, v] of after) {
      if (!before.has(id)) added.push(id)
      else if (!equal(before.get(id), v)) modified.push(id)
    }
    changes[k] = { added, removed, modified }
  }
  const changed = changes.entries.modified
  const core = (e) => e.senses.filter((s) => s.level === 'core')
  const affected = new Set([...changed, ...changes.entries.removed, ...changes.entries.added])
  changes.coreChanged = changed.filter(
    (id) => !equal(core(old.entries.get(id)), core(now.entries.get(id))),
  )
  changes.imageChanged = changed.filter(
    (id) => !equal(old.entries.get(id).mainImage, now.entries.get(id).mainImage),
  )
  changes.headChanged = changed.filter((id) => old.entries.get(id).text !== now.entries.get(id).text)
  changes.affectedBooks = [
    ...new Set(
      [...old.books.values(), ...now.books.values()]
        .filter((b) => b.items.some((id) => affected.has(id)))
        .map((b) => b.id),
    ),
  ].sort()
  return changes
}

export function manifestFor(corpus, version, base) {
  const withdrawn = { entries: [], books: [] }
  if (base) {
    for (const kind of kinds) {
      const prior = new Set([...base.manifest.withdrawn[kind], ...base[kind].keys()])
      withdrawn[kind] = [...prior].filter((id) => !corpus[kind].has(id)).sort()
    }
  }
  const m = { schemaVersion: 1, version, counts: corpus.counts, files: corpus.files, withdrawn }
  validateShape(m, 'manifest', 'manifest.json')
  check(
    base
      ? BigInt(version.split('.')[1]) > BigInt(base.manifest.version.split('.')[1])
      : version === 'corpus-v1.1',
    'manifest.json#/version',
    'version',
    '首版使用 corpus-v1.1，后续指定 --base 且版本号须递增',
  )
  return m
}

export function readManifest(src, corpus) {
  const read = src.files.get('manifest.json')
  check(read, 'manifest.json', 'missing', '缺少清单')
  const raw = read()
  const m = parse(raw, 'manifest.json')
  validateShape(m, 'manifest', 'manifest.json')
  check(equal(m.counts, corpus.counts), 'manifest.json#/counts', 'counts', '核对文件数量')
  for (let i = 0; i < Math.max(m.files.length, corpus.files.length); i++) {
    check(
      equal(m.files[i], corpus.files[i]),
      'manifest.json#/files/' + i,
      'mismatch',
      '路径、顺序、字节数或摘要不符 ' + (corpus.files[i]?.path ?? m.files[i].path),
    )
  }
  for (const k of kinds)
    for (const id of m.withdrawn[k]) {
      check(!corpus[k].has(id), 'manifest.json#/withdrawn/' + k, 'withdrawn', '下架条目仍存在 ' + id)
    }
  return { ...corpus, manifest: m, digest: hash(raw) }
}
