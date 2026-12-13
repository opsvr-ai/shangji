import fs from 'node:fs'

/** RFC4180 解析：支持引号内逗号/换行、"" 转义、CRLF，首行 BOM。 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let inQuotes = false
  const input = text.replace(/^\uFEFF/, '')

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') {
          field += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        field += ch
      }
      continue
    }
    if (ch === '"') {
      inQuotes = true
    } else if (ch === ',') {
      row.push(field)
      field = ''
    } else if (ch === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (ch === '\r') {
      // 等 \n 或结束
    } else {
      field += ch
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((cell) => String(cell).trim() !== ''))
}

export interface CsvTable {
  headers: string[]
  rows: Record<string, string>[]
}

export function parseCsvTable(text: string): CsvTable {
  const rows = parseCsv(text)
  if (!rows.length) return { headers: [], rows: [] }
  const headers = rows[0].map((h) => h.trim())
  const out: Record<string, string>[] = []
  for (let i = 1; i < rows.length; i += 1) {
    const cells = rows[i]
    const record: Record<string, string> = {}
    headers.forEach((h, idx) => {
      record[h] = (cells[idx] ?? '').trim()
    })
    out.push(record)
  }
  return { headers, rows: out }
}

/** UTF-8 优先；解码失败回退 GB18030（Excel 另存的 CSV 常是 GBK）。 */
export function decodeCsvBuffer(buffer: Buffer): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    try {
      return new TextDecoder('gb18030').decode(buffer)
    } catch {
      return buffer.toString('utf8')
    }
  }
}

export function readCsvFile(file: string): CsvTable | null {
  if (!fs.existsSync(file)) return null
  return parseCsvTable(decodeCsvBuffer(fs.readFileSync(file)))
}

export function readJsonFile<T = Record<string, unknown>>(file: string): T | null {
  if (!fs.existsSync(file)) return null
  try {
    return JSON.parse(decodeCsvBuffer(fs.readFileSync(file))) as T
  } catch {
    return null
  }
}

/** 导出用：UTF-8 BOM，Excel 直接打开不乱码 */
export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  const esc = (value: string | number | null | undefined): string => {
    const s = value === null || value === undefined ? '' : String(value)
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const lines = [headers.map(esc).join(',')]
  for (const row of rows) lines.push(row.map(esc).join(','))
  return '\uFEFF' + lines.join('\r\n') + '\r\n'
}
