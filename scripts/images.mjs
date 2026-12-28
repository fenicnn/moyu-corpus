import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'
import { check, hash } from './source.mjs'

async function open(data, file, formats) {
  try {
    const image = sharp(data, { limitInputPixels: 16000000, failOn: 'warning' })
    const meta = await image.metadata()
    check(
      formats.includes(meta.format) && (meta.pages ?? 1) === 1 && !meta.delay,
      file,
      'format',
      '只支持单帧 ' + formats.join('/'),
    )
    return { image, meta }
  } catch (e) {
    throw new Error(file + ' [decode] ' + e.message)
  }
}

export async function verifyImage(data, file) {
  check(data.length <= 2097152, file, 'size', '压缩到 2 MiB 以内')
  const { image, meta } = await open(data, file, ['webp'])
  check(!meta.exif && !meta.xmp && !meta.iptc, file, 'metadata', '清除图片元数据')
  try {
    await image.raw().toBuffer()
  } catch (e) {
    throw new Error(file + ' [decode] ' + e.message)
  }
}

export async function convert(input, output) {
  const { image } = await open(fs.readFileSync(input), input, ['png', 'jpeg', 'webp'])
  const data = await image
    .rotate()
    .resize(1280, 720, { fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer()
  const sha256 = hash(data)
  const file = path.join(output, sha256 + '.webp')
  await verifyImage(data, file)
  fs.mkdirSync(output, { recursive: true })
  check(fs.lstatSync(output).isDirectory(), output, 'output', '请选择常规输出目录')
  try {
    fs.writeFileSync(file, data, { flag: 'wx' })
  } catch (e) {
    if (e.code !== 'EEXIST') throw e
    check(
      fs.lstatSync(file).isFile() && fs.readFileSync(file).equals(data),
      file,
      'collision',
      '输出存在且内容不符，拒绝覆盖',
    )
  }
  return { input, file, sha256, bytes: data.length }
}
