import { describe, expect, it } from 'vitest'
import { activateTemplate, createTemplate, getTemplateBySegment, listTemplates } from '../electron/repos/templates'
import { createTestDb } from './helpers'

const base = {
  name: 'Mining variant',
  segment: 'mining' as const,
  subject: 'Supply for {company}',
  body: 'Dear {first}, hello.',
}

describe('模板变体', () => {
  it('新建备用模板不会替换当前使用中模板', () => {
    const db = createTestDb()
    const before = getTemplateBySegment(db, 'mining')
    expect(before?.isActive).toBe(true)
    const created = createTemplate(db, { ...base, enabled: true, active: false })
    expect(created.isActive).toBe(false)
    expect(listTemplates(db).filter((item) => item.segment === 'mining')).toHaveLength(2)
    expect(getTemplateBySegment(db, 'mining')?.id).toBe(before?.id)
  })

  it('设为使用中后只保留一条 active', () => {
    const db = createTestDb()
    const created = createTemplate(db, { ...base, active: false })
    const activated = activateTemplate(db, created.id)
    expect(activated?.isActive).toBe(true)
    const active = listTemplates(db).filter((item) => item.segment === 'mining' && item.isActive)
    expect(active).toHaveLength(1)
    expect(active[0].id).toBe(created.id)
    expect(getTemplateBySegment(db, 'mining')?.id).toBe(created.id)
  })

  it('新建时直接勾选使用中会切换原模板', () => {
    const db = createTestDb()
    const before = getTemplateBySegment(db, 'dealer')!
    const created = createTemplate(db, { ...base, segment: 'dealer', active: true })
    expect(created.isActive).toBe(true)
    expect(listTemplates(db).find((item) => item.id === before.id)?.isActive).toBe(false)
    expect(getTemplateBySegment(db, 'dealer')?.id).toBe(created.id)
  })
})
