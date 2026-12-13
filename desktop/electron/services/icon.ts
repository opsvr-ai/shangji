import zlib from 'node:zlib'

type RGB = [number, number, number]

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length, 0)
  const typeBuffer = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0)
  return Buffer.concat([length, typeBuffer, data, crc])
}

export function encodePng(width: number, height: number, rgba: Buffer): Buffer {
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
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function hex(value: string): RGB {
  const n = parseInt(value.replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

const BRAND = hex('#0F766E')
const BRAND_DEEP = hex('#0B5F59')
const BAR = hex('#F0FDFA')
const BUBBLE = hex('#5EEAD4')
const DANGER = hex('#DC2626')
const WHITE = hex('#FFFFFF')

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

function inRoundedRect(x: number, y: number, rx: number, ry: number, rw: number, rh: number, radius: number): boolean {
  if (x < rx || x > rx + rw || y < ry || y > ry + rh) return false
  const nx = clamp(x, rx + radius, rx + rw - radius)
  const ny = clamp(y, ry + radius, ry + rh - radius)
  const dx = x - nx
  const dy = y - ny
  return dx * dx + dy * dy <= radius * radius
}

function inCircle(x: number, y: number, cx: number, cy: number, radius: number): boolean {
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= radius * radius
}

interface Layer {
  color: RGB
  test: (x: number, y: number) => boolean
}

/** 图标：深青圆角方块 + 三根递增的柱（商机漏斗）+ 右上气泡；未读时右上红点。 */
export function renderIconPx(size: number, unread = false): Buffer {
  const bars = [
    { x: 0.23, w: 0.145, h: 0.2 },
    { x: 0.415, w: 0.145, h: 0.3 },
    { x: 0.6, w: 0.145, h: 0.42 },
  ]
  const baseline = 0.78
  const layers: Layer[] = [
    { color: BRAND, test: (x, y) => inRoundedRect(x, y, 0, 0, 1, 1, 0.235) },
  ]
  for (const bar of bars) {
    const y = baseline - bar.h
    layers.push({
      color: BAR,
      test: (x, yy) => inRoundedRect(x, yy, bar.x, y, bar.w, bar.h, 0.032),
    })
  }
  layers.push({ color: BUBBLE, test: (x, y) => inCircle(x, y, 0.735, 0.235, 0.062) })
  if (unread) {
    layers.push({ color: WHITE, test: (x, y) => inCircle(x, y, 0.795, 0.205, 0.175) })
    layers.push({ color: DANGER, test: (x, y) => inCircle(x, y, 0.795, 0.205, 0.132) })
  }

  const samples = 4
  return rasterize(size, layers, samples)
}

function rasterize(size: number, layers: Layer[], samples = 4): Buffer {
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
          let color: RGB | null = null
          for (const layer of layers) {
            if (layer.test(x, y)) color = layer.color
          }
          if (color) {
            r += color[0]
            g += color[1]
            b += color[2]
            hits += 1
          }
        }
      }
      const index = (py * size + px) * 4
      const total = samples * samples
      if (hits === 0) {
        data[index + 3] = 0
        continue
      }
      data[index] = Math.round(r / hits)
      data[index + 1] = Math.round(g / hits)
      data[index + 2] = Math.round(b / hits)
      data[index + 3] = Math.round((hits / total) * 255)
    }
  }
  return encodePng(size, size, data)
}

/**
 * macOS 菜单栏用模板图：只有 alpha 有意义，系统会自动按深浅色反相。
 * 画和彩色图标同样的三柱 + 气泡，未读时右上角加一个实心点。
 */
export function renderTemplatePx(size: number, unread = false): Buffer {
  const black: RGB = [0, 0, 0]
  const bars = [
    { x: 0.14, w: 0.14, h: 0.36 },
    { x: 0.38, w: 0.14, h: 0.52 },
    { x: 0.62, w: 0.14, h: 0.68 },
  ]
  const baseline = 0.86
  const layers: Layer[] = bars.map((bar) => ({
    color: black,
    test: (x, y) => inRoundedRect(x, y, bar.x, baseline - bar.h, bar.w, bar.h, 0.04),
  }))
  if (unread) {
    layers.push({ color: black, test: (x, y) => inCircle(x, y, 0.87, 0.2, 0.11) })
  }
  return rasterize(size, layers, 4)
}

export function renderIcon(): Buffer {
  return renderIconPx(256, false)
}

export { BRAND_DEEP }
