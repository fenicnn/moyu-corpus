import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import sharp from 'sharp'
import { check, hash } from './source.mjs'

const perPage = 80
const start = '<!-- books:start -->'
const end = '<!-- books:end -->'
const escape = (value) => value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
const ink = '#222441'
const purple = '#584acb'

function write(file, data) {
  const temp = file + '.' + randomUUID() + '.tmp'
  fs.writeFileSync(temp, data, { flag: 'wx' })
  fs.renameSync(temp, file)
}

function text(value, x, y, size, color, maxWidth, bold = false) {
  const units = [...value].reduce((n, ch) => n + (ch.charCodeAt(0) < 128 ? 0.65 : 1), 0)
  const px = Math.min(size, Math.floor(maxWidth / Math.max(1, units)))
  const label = px < 14 ? value.slice(0, Math.floor(maxWidth / 14) - 1) + '…' : value
  return `<text x="${x}" y="${y}" font-size="${Math.max(14, px)}" font-weight="${bold ? 700 : 400}" fill="${color}">${escape(label)}</text>`
}

async function render(book, entries, offset, files) {
  const width = 1400
  const height = 180 + Math.ceil(entries.length / 4) * 288
  const images = []
  let body = '<rect width="100%" height="100%" fill="#f2f2fa"/>'
  body += text('MOYU   /   WORD BOOKS', 36, 48, 20, purple, 480, true)
  body += text(book.title, 34, 111, 46, ink, 980, true)
  body += text(
    [offset + 1, offset + entries.length].join(' – ') + '   /   ' + book.items.length,
    1110,
    107,
    27,
    purple,
    246,
    true,
  )
  for (const [i, entry] of entries.entries()) {
    const x = 36 + (i % 4) * 336,
      y = 144 + Math.floor(i / 4) * 288
    body += `<rect x="${x}" y="${y}" width="320" height="272" rx="16" fill="#fff"/>`
    if (entry.mainImage) {
      const bytes = files.get('assets/' + entry.mainImage.sha256 + '.webp')()
      const input = await sharp(bytes)
        .resize(320, 180, { fit: 'contain', background: '#eeeefa' })
        .png()
        .toBuffer()
      images.push({ input, left: x, top: y })
    } else {
      body += text(entry.text, x + 16, y + 87, 34, purple, 288, true)
      body += text(entry.ipa, x + 16, y + 128, 22, ink, 288)
    }
    body += text(entry.mainImage ? entry.text : '释义', x + 15, y + 217, 28, ink, 228, true)
    body += text(String(offset + i + 1).padStart(2, '0'), x + 268, y + 215, 17, purple, 44, true)
    const meanings = [...new Set(entry.senses.filter((s) => s.level === 'core').map((s) => s.zh))].join('；')
    body += text(meanings, x + 15, y + 251, 20, '#464961', 290)
  }
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" font-family="Arial, Heiti SC, PingFang SC, Noto Sans CJK SC, sans-serif">${body}</svg>`
  return sharp(Buffer.from(svg)).composite(images).jpeg({ quality: 88, mozjpeg: true }).toBuffer()
}

export async function preview(root, src, corpus, options) {
  const { books, entries } = corpus
  const selected = options.book
  check(selected === undefined || books.has(selected), 'preview', 'book', '找不到指定单词本')
  const dir = path.join(root, 'previews')
  const readme = path.join(root, 'README.md')
  const original = fs.readFileSync(readme, 'utf8')
  const a = original.indexOf(start),
    b = original.indexOf(end)
  check(a >= 0 && b > a, 'README.md', 'catalog', '缺少单词本目录标记')
  if (!options.check) fs.mkdirSync(dir, { recursive: true })
  check(fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory(), 'previews', 'path', '请使用普通目录')
  const rows = ['| 单词本 | 词条 | 配图 | 图鉴预览 |', '|---|---:|---:|---|']
  const outputs = []
  const expected = new Set()
  for (const book of books.values()) {
    const items = book.items.map((id) => entries.get(id))
    const digest = hash(
      JSON.stringify([
        book.title,
        items.map((e) => [
          e.text,
          e.ipa,
          e.mainImage?.sha256,
          e.senses.filter((s) => s.level === 'core').map((s) => s.zh),
        ]),
      ]),
    )
    const links = [],
      sums = []
    const generate = !options.check && (!selected || selected === book.id)
    for (let offset = 0; offset < items.length; offset += perPage) {
      const page = offset / perPage + 1
      const name = book.id + (page === 1 ? '' : '.' + page) + '.jpg'
      const file = path.join(dir, name)
      expected.add(name)
      if (generate) {
        write(file, await render(book, items.slice(offset, offset + perPage), offset, src.files))
        outputs.push(name)
      }
      check(fs.lstatSync(file, { throwIfNoEntry: false })?.isFile(), name, 'missing', '请运行 pnpm preview')
      sums.push(hash(fs.readFileSync(file)))
      links.push(
        '[' + (items.length > perPage ? '第 ' + page + ' 页' : '查看全图') + '](previews/' + name + ')',
      )
    }
    const stamp = '<!-- ' + book.id + ' ' + digest + ' ' + hash(sums.join(',')) + ' -->'
    check(generate || original.includes(stamp), book.id, 'stale', '预览已过期，请运行 pnpm preview')
    const title = escape(book.title)
      .replaceAll('|', '&#124;')
      .replaceAll('[', '&#91;')
      .replaceAll(']', '&#93;')
    rows.push(
      '| [' +
        title +
        '](books/' +
        book.id +
        '.json) | ' +
        items.length +
        ' | ' +
        items.filter((e) => e.mainImage).length +
        ' | ' +
        links.join(' ') +
        ' ' +
        stamp +
        ' |',
    )
  }
  for (const name of fs.readdirSync(dir))
    if (name.endsWith('.jpg')) check(expected.has(name), name, 'unused', '请把多余预览移到 work/')
  const updated = original.slice(0, a) + [start, ...rows, ''].join('\n') + original.slice(b)
  if (options.check) check(original === updated, 'README.md', 'catalog', '目录需要更新，请运行 pnpm preview')
  else if (original !== updated) write(readme, updated)
  return { ok: true, books: books.size, pages: expected.size, generated: outputs }
}
