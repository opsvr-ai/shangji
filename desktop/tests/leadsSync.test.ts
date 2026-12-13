import fs from 'node:fs'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { scanLeads } from '../electron/services/leadsScan'
import { importLeadsCsv } from '../electron/services/csvImport'
import { createTestDb, createTestSettings } from './helpers'

const dir = fs.mkdtempSync(path.join(process.cwd(), '.leadssync-'))

const BUYERS_HEADER =
  'id,tier,company,country,nature,tickets,amount_usd,last_date,product_desc,domain,domain_confidence,status,notes'
const CONTACTS_HEADER =
  'buyer_id,company,country,query_domain,name,title,email,email_domain,match,priority,has_proc_title,linkedin,source_file,mx_ok,mx_host,kind,verdict'
const DRAFTS_HEADER = 'draft_id,buyer_id,company,country,segment,to_name,to_title,to_email,subject,body,status,created'

function write(name: string, content: string): void {
  fs.writeFileSync(path.join(dir, name), content, 'utf8')
}

function writeRound1(): void {
  write(
    'buyers.csv',
    `${BUYERS_HEADER}\nB001,A,Alpha Mining,秘鲁,矿山,10,1000000,2026-10-01,SIBX 90% PELLET,alpha.example.com,verified,ready,\nB002,B,Beta Dealer,加纳,经销商,5,200000,2026-09-01,PAX 90% PELLET,beta.example.com,high,done,\n`,
  )
  write(
    'emails_validated.csv',
    `${CONTACTS_HEADER}\n` +
      'B001,Alpha Mining,秘鲁,alpha.example.com,Dennis,Procurement Manager,dennis@alpha.example.com,alpha.example.com,exact,1,1,,a.xlsx,1,mx,person,ok\n' +
      'B002,Beta Dealer,加纳,beta.example.com,Patricia,Buyer,patricia@beta.example.com,beta.example.com,exact,2,0,,b.xlsx,1,mx,person,ok\n' +
      'B001,Alpha Mining,秘鲁,alpha.example.com,Noise,CEO,noise@gmail.com,gmail.com,other,3,0,,a.xlsx,1,mx,person,ok\n',
  )
  write(
    'drafts.csv',
    `${DRAFTS_HEADER}\nD001,B001,Alpha Mining,秘鲁,mining,Dennis,Procurement Manager,dennis@alpha.example.com,Hello Alpha,Dear Dennis,pending,2026-12-01\n`,
  )
  write('optout.csv', 'old@alpha.example.com\n')
  write(
    'sends.csv',
    'draft_id,email,company,sent_at,status,error\n' +
      `D001,dennis@alpha.example.com,Alpha Mining,${new Date().toISOString()},sent,\n`,
  )
}

function writeRound2(): void {
  write(
    'buyers.csv',
    `${BUYERS_HEADER}\nB001,A,Alpha Mining v2,秘鲁,矿山,12,2000000,2026-10-05,SIBX 90% PELLET,alpha.example.com,verified,ready,\nB002,B,Beta Dealer,加纳,经销商,5,200000,2026-09-01,PAX 90% PELLET,beta.example.com,high,done,\nB003,B,Gamma Mining,印尼,矿山,8,500000,2026-11-01,SBX 90% PELLET,gamma.example.com,verified,ready,\n`,
  )
  write(
    'emails_validated.csv',
    `${CONTACTS_HEADER}\n` +
      'B001,Alpha Mining,秘鲁,alpha.example.com,Dennis,Procurement Manager,dennis@alpha.example.com,alpha.example.com,exact,1,1,,a.xlsx,1,mx,person,ok\n' +
      'B002,Beta Dealer,加纳,beta.example.com,Patricia,Buyer,patricia@beta.example.com,beta.example.com,exact,2,0,,b.xlsx,1,mx,person,ok\n' +
      'B003,Gamma Mining,印尼,gamma.example.com,Sari,Procurement Head,sari@gamma.example.com,gamma.example.com,exact,1,1,,c.xlsx,1,mx,person,ok\n',
  )
}

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true })
})

describe('数据同步：扫描 / 预览 / 增量导入', () => {
  it('扫描只读，不写库；首次导入后转成增量', () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    writeRound1()

    const preview = scanLeads(db, dir)
    expect(preview.companies.newCount).toBe(2)
    expect(preview.contacts.newCount).toBe(2)
    expect(preview.contacts.skipped).toBe(1)
    expect(preview.drafts.newCount).toBe(1)
    expect(preview.optouts.newCount).toBe(1)
    expect(preview.sends.newCount).toBe(1)
    expect(preview.needsImport).toBe(true)
    expect(db.prepare('SELECT COUNT(*) AS n FROM companies').get<{ n: number }>()?.n).toBe(0)

    const report = importLeadsCsv(db, settings, dir, false, { policy: 'keep', mode: 'initial' })
    expect(report.ok).toBe(true)
    expect(report.companies.inserted).toBe(2)
    expect(report.contacts.inserted).toBe(2)
    expect(report.messages.inserted).toBe(1)
    expect(report.optouts.imported).toBe(1)
    expect(report.sends.imported).toBe(1)
    const todayRow = db
      .prepare("SELECT sent FROM send_counters WHERE day = date('now', 'localtime')")
      .get<{ sent: number }>()
    expect(todayRow?.sent).toBe(1)
    expect(settings.getBool('migration.done', false)).toBe(true)

    const again = scanLeads(db, dir)
    expect(again.companies.newCount).toBe(0)
    expect(again.contacts.newCount).toBe(0)
    expect(again.drafts.newCount).toBe(0)
    expect(again.optouts.newCount).toBe(0)
    expect(again.needsImport).toBe(false)
    expect(again.lastImport?.companies).toBe(2)
    expect(again.lastImport?.contacts).toBe(2)
  })

  it('保留本地修改：新增照常进来，已存在公司不被覆盖', () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    writeRound1()
    importLeadsCsv(db, settings, dir, false, { policy: 'keep', mode: 'initial' })

    db.prepare(
      "UPDATE companies SET name = 'Alpha Mining (local)', status = 'excluded', notes = '本地备注' WHERE code = 'B001'",
    ).run()

    writeRound2()
    const preview = scanLeads(db, dir)
    expect(preview.companies.newCount).toBe(1)
    expect(preview.companies.changedCount).toBe(1)
    expect(preview.contacts.newCount).toBe(1)

    const report = importLeadsCsv(db, settings, dir, true, { policy: 'keep', mode: 'incremental' })
    expect(report.companies.inserted).toBe(1)
    expect(report.companies.updated).toBe(0)

    const b001 = db
      .prepare("SELECT name, status, notes FROM companies WHERE code = 'B001'")
      .get<{ name: string; status: string; notes: string }>()
    expect(b001?.name).toBe('Alpha Mining (local)')
    expect(b001?.status).toBe('excluded')
    expect(b001?.notes).toBe('本地备注')
    expect(db.prepare("SELECT COUNT(*) AS n FROM companies WHERE code = 'B003'").get<{ n: number }>()?.n).toBe(1)

    // 保留策略下，字段差异仍然存在
    expect(scanLeads(db, dir).companies.changedCount).toBe(1)
  })

  it('以 CSV 为准：只更新真的不同的公司', () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    writeRound1()
    importLeadsCsv(db, settings, dir, false, { policy: 'keep', mode: 'initial' })
    db.prepare("UPDATE companies SET name = 'Alpha Mining (local)', notes = '本地备注' WHERE code = 'B001'").run()

    writeRound2()
    const report = importLeadsCsv(db, settings, dir, true, { policy: 'overwrite', mode: 'incremental' })
    expect(report.companies.inserted).toBe(1)
    expect(report.companies.updated).toBe(1)

    const b001 = db
      .prepare("SELECT name, status, notes, amount_usd AS amount FROM companies WHERE code = 'B001'")
      .get<{ name: string; status: string; notes: string; amount: number }>()
    expect(b001?.name).toBe('Alpha Mining v2')
    expect(b001?.status).toBe('ready')
    expect(b001?.notes).toBe('')
    expect(b001?.amount).toBe(2000000)

    // 再导一次没有变化，不该再记 updated
    const noop = importLeadsCsv(db, settings, dir, true, { policy: 'overwrite', mode: 'incremental' })
    expect(noop.companies.updated).toBe(0)
  })

  it('重复导入不产生重复联系人/草稿/退订', () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    writeRound1()
    importLeadsCsv(db, settings, dir, false, { policy: 'keep', mode: 'initial' })
    importLeadsCsv(db, settings, dir, true, { policy: 'keep', mode: 'incremental' })

    expect(db.prepare('SELECT COUNT(*) AS n FROM contacts').get<{ n: number }>()?.n).toBe(2)
    expect(db.prepare('SELECT COUNT(*) AS n FROM messages').get<{ n: number }>()?.n).toBe(1)
    expect(db.prepare('SELECT COUNT(*) AS n FROM optouts').get<{ n: number }>()?.n).toBe(1)
  })

  it('目录不存在时给出可读错误', () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    const preview = scanLeads(db, path.join(dir, 'nope'))
    expect(preview.companies.total).toBe(0)
    expect(preview.warnings[0]).toContain('目录不存在')
    const report = importLeadsCsv(db, settings, path.join(dir, 'nope'), false)
    expect(report.ok).toBe(false)
  })
})
