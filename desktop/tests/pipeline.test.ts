import { describe, expect, it } from 'vitest'
import { applyPipeline, pipelineBlockers } from '../electron/services/pipeline'
import { createTestDb, createTestSettings } from './helpers'
import { listSchedules } from '../electron/repos/schedules'

const sender = {
  name: 'Li Wei',
  title: 'Sales Manager',
  company: 'Greentag Chem',
  address: 'Tianjin, China',
  phone: '+86 138 0000 0000',
  email: 'li.wei@greentagchem.com',
}

describe('一键流水线', () => {
  it('配置齐全时没有 blocker', () => {
    expect(
      pipelineBlockers({
        sender,
        smtpReady: true,
        imapReady: true,
        customsLoggedIn: true,
        activeTemplates: 3,
      }),
    ).toEqual([])
  })

  it('缺配置时分别给出可定位的 blocker', () => {
    const blockers = pipelineBlockers({
      sender: { ...sender, email: '' },
      smtpReady: false,
      imapReady: false,
      customsLoggedIn: false,
      activeTemplates: 0,
    })
    expect(blockers.map((item) => item.code)).toEqual(['sender', 'smtp', 'imap', 'customs', 'templates'])
    expect(blockers[0].to).toBe('/settings')
    expect(blockers[3].to).toBe('/customs')
    expect(blockers[4].to).toBe('/templates')
  })

  it('应用后开启海关自动发送、发信任务和收件同步', () => {
    const db = createTestDb()
    const settings = createTestSettings(db)
    applyPipeline(db, settings)
    const schedules = listSchedules(db)
    const customs = schedules.find((item) => item.kind === 'customs')
    const send = schedules.find((item) => item.kind === 'send')
    expect(customs?.enabled).toBe(true)
    expect(customs?.spec.customs?.autoSend).toBe(true)
    expect(send?.enabled).toBe(true)
    expect(settings.inbox().autoSync).toBe(true)
    expect(settings.inbox().syncIntervalMinutes).toBe(5)
  })
})
