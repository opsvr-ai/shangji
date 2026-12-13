import type { InboundCategory } from '../shared/constants'
import {
  AUTO_REPLY_KEYWORDS,
  BOUNCE_SENDERS,
  BOUNCE_SUBJECTS,
  UNSUBSCRIBE_KEYWORDS,
} from '../shared/constants'

/** 按发件人/主题/正文关键词分类；规则内置在桌面端。 */
export function classifyMessage(fromEmail: string, subject: string, body: string): InboundCategory {
  const from = String(fromEmail || '').toLowerCase()
  const subj = String(subject || '').toLowerCase()
  const text = subj + ' ' + String(body || '').toLowerCase().slice(0, 600)

  if (BOUNCE_SENDERS.some((x) => from.includes(x))) return 'bounce'
  if (BOUNCE_SUBJECTS.some((x) => subj.includes(x))) return 'bounce'
  if (UNSUBSCRIBE_KEYWORDS.some((x) => text.includes(x))) return 'unsubscribe'
  if (AUTO_REPLY_KEYWORDS.some((x) => text.includes(x))) return 'auto'
  return 'reply'
}
