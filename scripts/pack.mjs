import fs from 'node:fs'
import path from 'node:path'
import { crc32, deflateRawSync } from 'node:zlib'
import { parseArgs, isDeepStrictEqual } from 'node:util'
import { createHash, randomUUID } from 'node:crypto'
import { check, source } from './source.mjs'
import { load } from './corpus.mjs'
import { manifestFor, readManifest } from './versions.mjs'

const MiB = 1024 ** 2
async function tagged(version) {
  check(typeof version === 'string' && /^corpus-v1\.[1-9]\d{0,17}$/.test(version),
    'version', 'tag', '请指定已审核的 corpus-v1.N 标签')
  const src = source('.', 'refs/tags/' + version)
  const data = readManifest(src, await load(src, { strict: true }))
  check(data.manifest.version === version, version, 'tag', '标签和清单不匹配')
  return { src, data, revision: { version, commitId: src.commit, manifestSha256: data.digest } }
}

// Deterministic ZIP32 profile. No archive paths come from the working tree.
function archive(fd, files) {
  const hash = createHash('sha256')
  let offset = 0, total = 0, text = 0
  const directory = []
  function write(buf) {
    check(offset + buf.length <= 512 * MiB, 'zip', 'size', '压缩包超过 512 MiB')
    for (let start = 0; start < buf.length;) start += fs.writeSync(fd,buf,start,buf.length-start)
    offset += buf.length
    hash.update(buf)
  }
  check(files.size < 65535, 'zip', 'count', '超出 ZIP32 文件数范围')
  for (const [name, read] of files) {
    const raw = read()
    const limit = name === 'manifest.json' ? 32 : name.startsWith('assets/') ? 2 : 1
    total += raw.length
    if (name.endsWith('.json')) text += raw.length
    check(raw.length <= limit*MiB && total <= 1024*MiB && text <= 128*MiB && name.length <= 512, name, 'size', '文件超出协议范围')
    const method = name.endsWith('.json') ? 8 : 0
    const bytes = method ? deflateRawSync(raw) : raw
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(20,4)
    local.writeUInt16LE(method,8)
    local.writeUInt16LE(33,12) // 1980-01-01
    local.writeUInt32LE(crc32(raw),14)
    local.writeUInt32LE(bytes.length,18)
    local.writeUInt32LE(raw.length,22)
    local.writeUInt16LE(name.length,26)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50)
    central.writeUInt16LE(20,4)
    local.copy(central,6,4)
    central.writeUInt32LE(offset,42)
    directory.push(central,Buffer.from(name))
    write(local)
    write(Buffer.from(name))
    write(bytes)
  }
  const start = offset
  for (const part of directory) write(part)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(files.size,8)
  end.writeUInt16LE(files.size,10)
  end.writeUInt32LE(offset-start,12)
  end.writeUInt32LE(start,16)
  write(end)
  return { bytes: offset, sha256: hash.digest('hex') }
}

async function main() {
  const {values:{version,base,help}} = parseArgs({options:{version:{type:'string'},base:{type:'string'},help:{type:'boolean'}}})
  if (help) return console.log('pnpm pack:corpus --version corpus-v1.N [--base corpus-v1.M]')
  const target = await tagged(version)
  const prior = base !== undefined ? await tagged(base) : null
  if (prior || version === 'corpus-v1.1') {
    const expected = manifestFor(target.data,version,prior?.data)
    check(isDeepStrictEqual(expected,target.data.manifest),version,'history','下架记录与基线不符')
  }
  const previous = new Map(prior?.data.files.map(f=>[f.path,f.sha256]))
  const header = { format:1, target:target.revision, base:prior?.revision ?? null }
  const files = new Map([
    ['package.json',()=>Buffer.from(JSON.stringify(header)+'\n')],
    ['manifest.json',target.src.files.get('manifest.json')],
  ])
  for (const file of target.data.files) {
    if (previous.get(file.path) !== file.sha256) files.set(file.path,target.src.files.get(file.path))
  }
  const stem = 'moyu-'+version+(prior?'-from-'+base:'')
  const zip = path.join('dist',stem+'.zip')
  fs.mkdirSync('dist',{recursive:true})
  check(fs.lstatSync('dist').isDirectory(),'dist','path','请使用普通目录')
  const tmp = zip+'.'+randomUUID()+'.tmp'
  try {
    const fd = fs.openSync(tmp,'wx')
    let result
    try { result = archive(fd, files) } finally { fs.closeSync(fd) }
    fs.renameSync(tmp,zip)
    fs.writeFileSync(tmp,result.sha256+'  '+path.basename(zip)+'\n',{flag:'wx'})
    fs.renameSync(tmp,path.join('dist',stem+'.sha256'))
    console.log(JSON.stringify({zip,...header,changedFiles:files.size-2,...result},null,2))
  } finally { fs.rmSync(tmp,{force:true}) }
}
main().catch(err=>{console.error(err.message);process.exitCode=1})
