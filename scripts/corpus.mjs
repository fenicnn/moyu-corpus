import { check, hash, parse, validateShape } from './source.mjs'
import { verifyImage } from './images.mjs'

const norm = (s) => s.normalize('NFKC').toLowerCase().replace(/[‘’]/g, "'").trim().replace(/\s+/g, ' ')
function unique(values, at) {
  const seen = new Set()
  for (const [i, v] of values.entries()) {
    check(!seen.has(v), at + '/' + i, 'duplicate', '移除重复值 ' + v)
    seen.add(v)
  }
}
// Reject a target embedded in another word, including possessives and compounds.
function hits(text, target) {
  const escaped = target.replace(/[.*+?^$\\{}()|[\]]/g, '\\$&')
  const edge = "[\\p{L}\\p{M}\\p{N}_'’-]"
  return [...text.matchAll(new RegExp('(?<!' + edge + ')' + escaped + '(?!' + edge + ')', 'gu'))].length
}

function inspect(e, entries, heads, images) {
  const file = 'entries/' + e.id + '.json#'
  const head = norm(e.text)
  check(!heads.has(head), file + '/text', 'headword', '复用现有词条 ' + heads.get(head))
  heads.set(head, e.id)
  check(/^\/[^/]+\/$/u.test(e.ipa), file + '/ipa', 'ipa', '请用斜杠包围美式音标')
  const forms = [head, ...(e.forms ?? []).map(norm)]
  unique(forms, file + '/formsWithHead')
  unique(
    e.senses.map((s) => s.id),
    file + '/senses',
  )
  if (e.schemaVersion === 1) {
    check(
      !e.wordParts &&
        !e.senses.some((s) => s.phrases || s.mistakes) &&
        !e.relations.some(
          (r) => !r.entryId || r.senseId || r.text || r.zh || r.ipa || r.type === 'confusable',
        ),
      file,
      'relation',
      '新增知识字段请使用 schemaVersion 2',
    )
  }
  const relations = []
  for (const [i, r] of e.relations.entries()) {
    const at = file + '/relations/' + i
    const target = r.entryId ? entries.get(r.entryId) : null
    if (r.entryId) {
      check(target && r.entryId !== e.id, at, 'relation', '请引用其他有效词条 ' + r.entryId)
      check(!r.text || norm(r.text) === norm(target.text), at, 'relation', '关联词头与目标词条不符')
    } else {
      check(
        e.schemaVersion === 2 && r.text && r.zh && norm(r.text) !== head,
        at,
        'relation',
        '轻量关联需填写其他词头和中文释义',
      )
    }
    if (r.senseId)
      check(
        e.senses.some((s) => s.id === r.senseId),
        at,
        'relation',
        '关联义项不存在',
      )
    if (e.schemaVersion === 2 && ['synonym', 'antonym'].includes(r.type))
      check(r.senseId, at, 'relation', '近义词和反义词需指定义项')
    relations.push([r.senseId || '', r.type, norm(target?.text ?? r.text)].join(':'))
  }
  unique(relations, file + '/relations')
  for (const [i, s] of e.senses.entries()) {
    unique(
      (s.phrases ?? []).map((p) => norm(p.text)),
      file + '/senses/' + i + '/phrases',
    )
    for (const m of s.mistakes ?? [])
      check(m.wrong !== m.correct, file + '/senses/' + i, 'mistake', '正误示例不能相同')
  }
  for (const [i, s] of e.senses.entries())
    for (const [j, x] of s.examples.entries()) {
      const at = file + '/senses/' + i + '/examples/' + j
      const target = norm(x.target)
      check(forms.includes(target), at + '/target', 'form', '目标必须为词头或已登记变形')
      check(
        hits(x.en, x.target) === 1 && forms.reduce((n, f) => n + hits(norm(x.en), f), 0) === 1,
        at + '/target',
        'blank',
        '使用原句大小写一致且唯一的完整词形，移除重复线索',
      )
      check(!forms.some((f) => hits(norm(x.hint), f)), at + '/hint', 'hint', '提示中不能给出答案')
    }
  if (e.mainImage) {
    const name = 'assets/' + e.mainImage.sha256 + '.webp'
    check(images.has(name), file + '/mainImage', 'missing', '请补充 ' + name)
  }
}

export async function load(src, { strict = false } = {}) {
  const files = [],
    entries = new Map(),
    books = new Map(),
    images = new Set(),
    used = new Set()
  for (const name of [...src.files.keys()].sort()) {
    if (name === 'manifest.json') continue
    if (name.endsWith('/.gitkeep')) {
      check(!strict, name, 'placeholder', '正式发布前移除占位文件')
      continue
    }
    const data = src.files.get(name)()
    const sha256 = hash(data)
    files.push({ path: name, bytes: data.length, sha256 })
    const [dir, base] = name.split('/')
    if (dir === 'assets') {
      check(base === sha256 + '.webp', name, 'hash', '按文件实际摘要命名 ' + sha256)
      await verifyImage(data, name)
      images.add(name)
    } else {
      const x = parse(data, name)
      validateShape(x, dir, name)
      check(base === x.id + '.json', name + '#/id', 'id', '文件名与 ID 必须相同')
      const index = dir === 'entries' ? entries : books
      index.set(x.id, x)
    }
  }
  check(!strict || (entries.size && books.size), 'manifest.json', 'empty', '正式版本至少需要一本书和一个词条')
  const heads = new Map()
  for (const e of entries.values()) {
    inspect(e, entries, heads, images)
    if (e.mainImage) used.add('assets/' + e.mainImage.sha256 + '.webp')
  }
  for (const name of images) check(used.has(name), name, 'unused', '主图未引用，请移到 work/ 或补充引用')
  for (const b of books.values())
    for (const [i, id] of b.items.entries()) {
      check(entries.has(id), 'books/' + b.id + '.json#/items/' + i, 'missing', '补充缺失词条 ' + id)
    }
  return {
    files,
    entries,
    books,
    counts: { entries: entries.size, books: books.size, images: images.size },
  }
}

export function stats(corpus) {
  const words = [...corpus.entries.values()]
  const senses = words.flatMap((e) => e.senses)
  const core = senses.filter((s) => s.level === 'core')
  const ids = [...corpus.books.values()].flatMap((b) => b.items)
  return {
    ...corpus.counts,
    phrases: words.filter((e) => e.kind === 'phrase').length,
    core: core.length,
    extended: senses.length - core.length,
    withoutImage: words.filter((e) => !e.mainImage).length,
    bookReferences: ids.length,
    reusedReferences: ids.length - new Set(ids).size,
    imageBytes: corpus.files.reduce((n, f) => n + (f.path.startsWith('assets/') ? f.bytes : 0), 0),
  }
}
