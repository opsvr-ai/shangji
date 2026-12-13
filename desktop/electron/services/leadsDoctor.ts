import fs from 'node:fs'
import path from 'node:path'
import type { Database } from '../db'
import type { LeadCheck, LeadsDoctor } from '../shared/types'
import { readStoredFileState, resolveLeadsFiles } from './leadsSource'

function count(db: Database, sql: string): number {
  return db.prepare(sql).get<{ n: number }>()?.n ?? 0
}

function fileCheck(
  id: string,
  label: string,
  file: string,
  options: { required?: boolean; hint?: string } = {},
): LeadCheck {
  const exists = Boolean(file) && fs.existsSync(file)
  return {
    id,
    label,
    status: exists ? 'ok' : options.required ? 'fail' : 'warn',
    detail: exists ? path.basename(file) : '文件不存在',
    hint: exists ? undefined : options.hint,
  }
}

/**
 * 导入前检查：只看本地文件和数据库，不依赖 Chrome、浏览器扩展或任何外部脚本。
 * CSV 只是可选的批量导入格式；没有它也能在应用里手工新增商机/联系人和找邮箱。
 */
export async function checkLeadsEnvironment(db: Database, sourceDir: string): Promise<LeadsDoctor> {
  const checks: LeadCheck[] = []
  const files = resolveLeadsFiles(sourceDir)

  const dirExists = Boolean(sourceDir) && fs.existsSync(sourceDir)
  checks.push({
    id: 'dir',
    label: 'CSV 导入目录（可选）',
    status: dirExists ? 'ok' : 'warn',
    detail: dirExists ? sourceDir : '还没选择目录',
    hint: dirExists ? undefined : '只有批量导入 CSV 时才需要；手工新增商机不受影响',
  })

  checks.push(
    fileCheck('buyers', 'buyers.csv', files.buyers, {
      required: dirExists,
      hint: '没有 buyers.csv 也可以手工新增商机，或稍后再导入',
    }),
  )
  checks.push(
    fileCheck('contacts', '联系人 CSV（可选）', files.contacts, {
      hint: '可以在商机详情里点「找邮箱」自动抓取，或手工新增联系人',
    }),
  )
  checks.push(fileCheck('drafts', 'drafts.csv（可选）', files.drafts))
  checks.push(fileCheck('optout', 'optout.csv（可选）', files.optout))
  checks.push(fileCheck('sends', 'sends.csv（可选）', files.sends))

  const readyWithDomain = count(
    db,
    `SELECT COUNT(*) AS n FROM companies c
     WHERE c.status IN ('ready', 'mining') AND c.domain <> ''
       AND NOT EXISTS (SELECT 1 FROM contacts ct WHERE ct.company_id = c.id AND ct.valid = 1)`,
  )
  const needsDomain = count(db, "SELECT COUNT(*) AS n FROM companies WHERE status = 'needs_domain'")
  checks.push({
    id: 'queue',
    label: '待补邮箱',
    status: readyWithDomain > 0 ? 'ok' : needsDomain > 0 ? 'warn' : 'ok',
    detail:
      readyWithDomain > 0
        ? `${readyWithDomain} 家有域名但还没有可联系邮箱`
        : needsDomain > 0
          ? `${needsDomain} 家待补域名`
          : '当前没有待补邮箱的商机',
    hint:
      readyWithDomain > 0
        ? '商机库 → 打开公司 → 找邮箱；也可以手工新增联系人'
        : needsDomain > 0
          ? '编辑商机补上官网域名后即可自动找邮箱'
          : undefined,
  })

  const stored = readStoredFileState(db)
  if (!stored) {
    checks.push({
      id: 'freshness',
      label: '数据新鲜度',
      status: 'warn',
      detail: '还没有通过 CSV 导入过数据',
      hint: '只用应用内新增/找邮箱的话，这一项不影响使用',
    })
  } else {
    const changed: string[] = []
    for (const [key, file] of Object.entries(files)) {
      if (!fs.existsSync(file)) continue
      const stat = fs.statSync(file)
      const previous = stored[key]
      if (!previous || previous.mtimeMs !== stat.mtimeMs || previous.size !== stat.size) changed.push(key)
    }
    checks.push({
      id: 'freshness',
      label: '数据新鲜度',
      status: changed.length ? 'warn' : 'ok',
      detail: changed.length ? `${changed.join('、')} 在上次导入后有更新` : 'CSV 没有新改动',
      hint: changed.length ? '到数据同步页扫描预览并导入新数据' : undefined,
    })
  }

  return {
    checkedAt: new Date().toISOString(),
    sourceDir,
    checks,
    counts: {
      readyWithDomain,
      needsDomain,
      contacts: count(db, 'SELECT COUNT(*) AS n FROM contacts WHERE valid = 1'),
      pendingDrafts: count(db, "SELECT COUNT(*) AS n FROM messages WHERE status = 'pending'"),
      optouts: count(db, 'SELECT COUNT(*) AS n FROM optouts'),
    },
  }
}
