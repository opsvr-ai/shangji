/** 三套内置默认模板，桌面端独立使用，不依赖外部脚本。 */
export const DEFAULT_TEMPLATES = [
  {
    name: '矿山 · 英文',
    segment: 'mining',
    subject: 'Xanthate supply — PAX / SIBX 90% pellet for {company}',
    body: `Dear {first},

I am {sender_name}, {sender_title} at {sender_company} in Tianjin, China. We manufacture
xanthate collectors: potassium amyl xanthate (PAX), sodium isobutyl xanthate (SIBX) 90%
pellet, sodium isopropyl xanthate (SIPX) and sodium butyl xanthate.

Our pelletised grade is produced to a consistent assay, with COA and MSDS issued per
batch, packed in 25 kg drums or 500 kg bulk bags, and shipped FCL worldwide.

{spec_line}If you are reviewing collectors for the coming season, I can send our technical data
sheet and a quotation against your preferred Incoterm and packing. Would that be useful?

Best regards,
{sender_name}
{sender_title} · {sender_company}
{sender_address}
{sender_phone} · {sender_email}

If you would rather not receive further emails from us, reply "unsubscribe" and we will
remove your address.
`,
  },
  {
    name: '经销商 · 英文',
    segment: 'dealer',
    subject: 'Xanthate (PAX / SIBX / SIPX) — bulk supply for {company}',
    body: `Dear {first},

I am {sender_name}, {sender_title} at {sender_company} in Tianjin, China. We manufacture
the full xanthate range: PAX, SIBX (90% pellet), SIPX and SBX.

We support distributors who consolidate mining chemicals into mixed containers. For
{company} we can provide the full spec range under one PO, pellet form for easier
handling and storage, COA and MSDS per lot, and shipment combined with your other
product lines.

{spec_line}If you are sourcing xanthates this season, may I send pricing, lead times and packing
options for the grades you move most?

Best regards,
{sender_name}
{sender_title} · {sender_company}
{sender_address}
{sender_phone} · {sender_email}

If you would rather not receive further emails from us, reply "unsubscribe" and we will
remove your address.
`,
  },
  {
    name: '中资集团 · 中文',
    segment: 'cn',
    subject: '选矿药剂黄原酸酯（PAX / SIBX / SIPX）供应 — {company}',
    body: `{first}您好：

我是{sender_company}的{sender_name}（{sender_title}）。我们在天津生产选矿用黄原酸酯系列：
戊基黄原酸钾（PAX）、异丁基黄原酸钠（SIBX，90% 颗粒）、异丙基黄原酸钠（SIPX）、
丁基黄原酸钠（SBX）。

我们了解到贵司在选矿环节有黄原酸酯的持续采购需求。我们的颗粒剂型批次稳定，随批提供
COA 与 MSDS，25kg 纸桶或 500kg 吨袋包装，可整柜发运，交期稳定。

如果贵司正在评估新的黄原酸酯供应商，我可以先发一份技术资料与报价，按您指定的
贸易术语和包装方式报。方便的话回我一封邮件即可。

顺祝商祺

{sender_name}
{sender_title} · {sender_company}
{sender_address}
{sender_phone} · {sender_email}

如不希望再收到此类邮件，请直接回复「退订」，我们会移除您的地址。
`,
  },
]
