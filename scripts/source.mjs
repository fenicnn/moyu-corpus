import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { visit } from 'jsonc-parser'
import Ajv from 'ajv'

export function check(ok, location, code, message) {
  if (!ok) throw new Error(location + ' [' + code + '] ' + message)
}
export const hash = (data) => createHash('sha256').update(data).digest('hex')
export const kinds = ['entries', 'books']
const dirs = [...kinds, 'assets']
const schema = (name) => JSON.parse(fs.readFileSync(new URL('../' + name, import.meta.url)))
const dataSchema = schema('schema.json')
const manifestSchema = schema('manifest.schema.json')
const ajv = new Ajv({ allErrors: true, ownProperties: true })
const validators = { manifest: ajv.compile(manifestSchema) }
for (const [dir, key] of [
  ['entries', 'entry'],
  ['books', 'book'],
]) {
  validators[dir] = ajv.compile({ definitions: dataSchema.definitions, $ref: '#/definitions/' + key })
}

export function validateShape(x, type, file) {
  const validate = validators[type]
  if (!validate(x))
    throw new Error(
      validate.errors
        .map(
          (e) => file + '#' + e.instancePath + ' [schema] ' + e.message + ' ' + JSON.stringify(e.params),
        )
        .join('\n'),
    )
}

export function parse(data, file) {
  check(
    !data.subarray(0, 3).equals(Buffer.from([239, 187, 191])) && !data.includes(13),
    file,
    'encoding',
    '请用无 BOM 的 UTF-8 和 LF',
  )
  let text, value
  try {
    text = new TextDecoder('utf8', { fatal: true }).decode(data)
    value = JSON.parse(text)
  } catch (e) {
    throw new Error(file + ' [json] ' + e.message)
  }
  // JSON.parse silently keeps the last occurrence. Inspect decoded keys before trusting it.
  const stack = []
  visit(text, {
    onObjectBegin() {
      stack.push(new Set())
    },
    onObjectEnd() {
      stack.pop()
    },
    onObjectProperty(key, offset, len, line, col) {
      const keys = stack.at(-1)
      check(
        !keys.has(key),
        file + ':' + (line + 1) + ':' + (col + 1),
        'duplicate-key',
        '删除重复键 ' + key,
      )
      keys.add(key)
    },
    onLiteralValue(v, offset, len, line, col) {
      if (typeof v === 'string')
        check(
          v.isWellFormed() && !/[\x00-\x1f]|<\/?[a-z][^>]*>/iu.test(v),
          file + ':' + (line + 1) + ':' + (col + 1),
          'text',
          '使用单行纯文本',
        )
    },
  })
  return value
}

const git = (root, ...args) =>
  execFileSync('git', args, {
    cwd: root,
    maxBuffer: 128 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  })
const allowed = new RegExp(manifestSchema.properties.files.items.properties.path.pattern)

// Both source types expose raw bytes. Never check out or execute a historical revision.
export function source(root, ref) {
  check(
    fs.lstatSync(root, { throwIfNoEntry: false })?.isDirectory(),
    root,
    'root',
    '请指定存在的常规目录',
  )
  const files = new Map()
  const add = (name, size, read) => {
    const image = name.startsWith('assets/')
    check(
      name === 'manifest.json' || allowed.test(name) || dirs.some((d) => name === d + '/.gitkeep'),
      name,
      'path',
      '仅允许规范的词条、书目和主图路径',
    )
    check(!image || size <= 2 * 1024 * 1024, name, 'size', '图片须小于等于 2 MiB')
    files.set(name, read)
  }
  if (ref) {
    const commit = git(root, 'rev-parse', '--verify', '--end-of-options', ref + '^{commit}')
      .toString()
      .trim()
    const rows = git(root, 'ls-tree', '-rlz', commit, '--', ...dirs, 'manifest.json')
      .toString()
      .split('\0')
    for (const row of rows.filter(Boolean)) {
      const [meta, name] = row.split('\t')
      const [mode, type, id, size] = meta.trim().split(/\s+/)
      check(
        row.split('\t').length === 2 && type === 'blob' && mode === '100644',
        name,
        'file',
        '仅允许普通文件',
      )
      add(name, Number(size), () => git(root, 'cat-file', 'blob', id))
    }
    return { files, commit }
  }
  for (const dir of [...dirs, 'manifest.json']) {
    const item = path.join(root, dir)
    const stat = fs.lstatSync(item, { throwIfNoEntry: false })
    if (!stat) continue
    const manifest = dir === 'manifest.json'
    check(manifest ? stat.isFile() : stat.isDirectory(), dir, 'file', '禁止符号链接或错误文件类型')
    for (const name of manifest ? [dir] : fs.readdirSync(item).map((f) => dir + '/' + f)) {
      const full = path.join(root, name)
      const info = fs.lstatSync(full)
      check(info.isFile() && !(info.mode & 0o111), name, 'file', '只允许不可执行的普通文件')
      add(name, info.size, () => fs.readFileSync(full))
    }
  }
  return { files }
}
