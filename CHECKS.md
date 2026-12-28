# 校验与反例

下面的 Node.js 示例从含有 schema.json 的目录运行，需能解析 ajv 8。默认检查 example，改用仓库数据时设置 CORPUS_ROOT=. 。命令只读，不安装依赖。它验证样本的结构、主图摘要、主要引用与连续挖空。正式发布还要做下文的完整检查。

```js
const fs = require('node:fs')
const assert = require('node:assert/strict')
const Ajv = require('ajv')
const crypto = require('node:crypto')
const validate = new Ajv({allErrors:true}).compile(require('./schema.json'))
const root = process.env.CORPUS_ROOT || 'example'
const norm = s => s.normalize('NFKC').toLowerCase().replace(/[‘’]/g,"'").trim().replace(/\s+/g,' ')
const unique = xs => assert.equal(new Set(xs).size,xs.length,JSON.stringify(xs))
function load(dir) {
  const list = fs.readdirSync(root+'/'+dir).filter(f=>f!=='.gitkeep').map(file => {
    const path = root+'/'+dir+'/'+file
    const x = JSON.parse(fs.readFileSync(path,'utf8'))
    assert(validate(x),path+' '+JSON.stringify(validate.errors))
    assert.equal(file,x.id+'.json')
    assert.equal('kind' in x,dir==='entries')
    return x
  })
  assert(list.length)
  unique(list.map(x=>x.id))
  return list
}
const entries = load('entries'), books = load('books')
const byId = new Map(entries.map(x=>[x.id,x]))
unique(entries.map(e=>norm(e.text)))
for (const e of entries) {
  if (e.mainImage) {
    const hash = e.mainImage.sha256
    const data = fs.readFileSync(root+'/assets/'+hash+'.webp')
    assert.equal(crypto.createHash('sha256').update(data).digest('hex'),hash)
  }
  unique(e.senses.map(s=>s.id))
  unique(e.relations.map(r=>r.type+':'+r.entryId))
  for (const r of e.relations) assert(r.entryId!==e.id && byId.has(r.entryId),e.id)
  const forms = [e.text,...(e.forms||[])].map(norm)
  unique(forms)
  for (const s of e.senses) for (const x of s.examples) {
    assert(forms.includes(norm(x.target)),e.id)
    const parts = x.en.split(x.target)
    assert.equal(parts.length,2,x.en)
    assert(!/[a-z]$/i.test(parts[0]) && !/^[a-z]/i.test(parts[1]),x.en)
  }
}
for (const b of books) {
  const items = b.items
  unique(items)
  for (const id of items) assert(byId.has(id),b.id+' '+id)
}
if (root === 'example') {
  const manifest = require('./example/manifest.json')
  assert(new Ajv().validate(require('./manifest.schema.json'),manifest))
  const paths = ['assets','books','entries'].flatMap(dir =>
    fs.readdirSync(root+'/'+dir).map(name => dir+'/'+name)).sort()
  assert.deepEqual(manifest.files.map(f=>f.path),paths)
  assert.deepEqual(manifest.counts,{entries:entries.length,books:books.length,
    images:paths.filter(p=>p.startsWith('assets/')).length})
  for (const file of manifest.files) {
    const bytes = fs.readFileSync(root+'/'+file.path)
    assert.equal(bytes.length,file.bytes)
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),file.sha256)
  }
}
console.log('OK',entries.length,'entries',books.length,'books')
```

## 正式校验器验收表

| 测试变更 | 预期 |
|---|---|
| 原始 example，或在同一主题添加第 21 个不同的合法词条 | 通过，无图合法 |
| 添加未知字段、空字符串、重复 JSON 键、文件名与 ID 不一致 | 拒绝，给出文件和字段路径 |
| charge 只保留 physics、power 的例句清空 | 分别拒绝无核心义、核心义无例句 |
| phone 引用不存在的词条、同书重复引用 charge | 拒绝 |
| 书内设置配图、画风、义项或例句，或义项单独配图 | 拒绝，仅词条顶层允许一张 mainImage |
| 第二本书引用 charge | 通过，预期仍只有一张个人词卡 |
| ran out of 改成 run out of，或 target 在句中出现两次 | 拒绝 |
| 重复词头、无效词形、答案藏在其他位置、错误 IPA 或词义 | 自动检测能判定的冲突，其余由内容评审阻止发布 |
| 已引用图片缺失、摘要不符、伪装 WebP、动画或超限 | 拒绝，旧线上版本继续服务 |
| 移除上版一本书、切换核心义、替换词头 | 须列入发布差异并获得明确确认 |
| ID 复用、失效关联、语料目录内未列入清单的文件、路径逃逸、未知协议版本 | 拒绝 |

示例采用 JSON.parse，不能发现重名对象键。正式校验器须在解析阶段检测重复键，检查 Unicode 词边界、所有文件及图片、上版历史 ID、变更许可和人工评审结果。任何阻断项均返回非零状态，输出文件、JSON 路径、错误代码与修正建议。
