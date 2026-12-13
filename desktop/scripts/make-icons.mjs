import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'

/** 与应用内图标同一套几何，生成 electron-builder 需要的 build/icon.png（512）。 */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let c = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const typeBuffer = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0)
  return Buffer.concat([length, typeBuffer, data, crc])
}

function encodePng(width, height, rgba) {
  const stride = width * 4
  const raw = Buffer.alloc((stride + 1) * height)
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, y * stride + stride)
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

const BRAND = [15, 118, 110]
const BAR = [240, 253, 250]
const BUBBLE = [94, 234, 212]
const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

function inRoundedRect(x, y, rx, ry, rw, rh, radius) {
  if (x < rx || x > rx + rw || y < ry || y > ry + rh) return false
  const nx = clamp(x, rx + radius, rx + rw - radius)
  const ny = clamp(y, ry + radius, ry + rh - radius)
  const dx = x - nx
  const dy = y - ny
  return dx * dx + dy * dy <= radius * radius
}

function inCircle(x, y, cx, cy, radius) {
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= radius * radius
}

function render(size) {
  const bars = [
    { x: 0.23, w: 0.145, h: 0.2 },
    { x: 0.415, w: 0.145, h: 0.3 },
    { x: 0.6, w: 0.145, h: 0.42 },
  ]
  const baseline = 0.78
  const layers = [
    { color: BRAND, test: (x, y) => inRoundedRect(x, y, 0, 0, 1, 1, 0.235) },
    ...bars.map((bar) => ({
      color: BAR,
      test: (x, y) => inRoundedRect(x, y, bar.x, baseline - bar.h, bar.w, bar.h, 0.032),
    })),
    { color: BUBBLE, test: (x, y) => inCircle(x, y, 0.735, 0.235, 0.062) },
  ]
  const samples = 4
  const data = Buffer.alloc(size * size * 4)
  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let r = 0
      let g = 0
      let b = 0
      let hits = 0
      for (let sy = 0; sy < samples; sy += 1) {
        for (let sx = 0; sx < samples; sx += 1) {
          const x = (px + (sx + 0.5) / samples) / size
          const y = (py + (sy + 0.5) / samples) / size
          let color = null
          for (const layer of layers) if (layer.test(x, y)) color = layer.color
          if (color) {
            r += color[0]
            g += color[1]
            b += color[2]
            hits += 1
          }
        }
      }
      const index = (py * size + px) * 4
      if (!hits) continue
      data[index] = Math.round(r / hits)
      data[index + 1] = Math.round(g / hits)
      data[index + 2] = Math.round(b / hits)
      data[index + 3] = Math.round((hits / (samples * samples)) * 255)
    }
  }
  return encodePng(size, size, data)
}


/** ICNS：每种尺寸一个 PNG 条目，macOS 与 electron-builder 都能直接读。 */
function icnsEntry(type, png) {
  const header = Buffer.alloc(8)
  header.write(type, 0, 'ascii')
  header.writeUInt32BE(png.length + 8, 4)
  return Buffer.concat([header, png])
}

function buildIcns() {
  const entries = [
    ['ic11', 32],
    ['ic12', 64],
    ['ic07', 128],
    ['ic13', 256],
    ['ic09', 512],
    ['ic14', 512],
    ['ic10', 1024],
  ]
  const body = Buffer.concat(entries.map(([type, size]) => icnsEntry(type, render(size))))
  const header = Buffer.alloc(8)
  header.write('icns', 0, 'ascii')
  header.writeUInt32BE(body.length + 8, 4)
  return Buffer.concat([header, body])
}

const target = path.resolve(process.cwd(), 'build')
fs.mkdirSync(target, { recursive: true })
fs.writeFileSync(path.join(target, 'icon.png'), render(512))
fs.writeFileSync(path.join(target, 'tray.png'), render(32))
fs.writeFileSync(path.join(target, 'icon.icns'), buildIcns())
console.log(`icons -> ${target}`)
