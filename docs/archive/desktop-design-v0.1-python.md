# 商机运营台（Desktop）设计方案

> 版本 0.1 · 2026-12-07 · 状态：待评审
> 关联：`xanthate-leadgen` skill v1.0.0

## 1. 目标与非目标

### 目标

给不写代码的销售/外贸人员一个**常驻后台的运营台**：

1. 打开就能看到「现在有多少商机、发了多少、回了多少」
2. 用**固定模板**把已挖到的商机邮箱批量发出去，节奏可控
3. **有人回信时系统通知我**，退信/退订自动处理
4. **定时无人值守**：每周挖新商机、每天按窗口发信、每 5 分钟同步收件箱

### 非目标

- 不做多租户 / 云端 / 团队协作（单机单用户）
- 不做通用邮件客户端（只处理与商机相关的往来）
- 不做通用爬虫平台（只服务易查云这一条链路）
- **不内置浏览器内核，不碰易查云登录与验证码**（原因见 §2）

## 2. 关键判断：挖掘不该塞进桌面端

整条链路有两种性质完全不同的工作：

| | 挖掘（A 半） | 发送/收信/调度（B 半） |
|---|---|---|
| 依赖 | 登录态 Chrome + bsk 扩展 + 第三方 SPA | 本地 SMTP/IMAP |
| 稳定性 | 平台改版就坏 | 协议二十年没变 |
| 需要判断 | 域名对不对、这家值不值得挖 | 确定性的批处理 |
| 失败代价 | 挖不到，重试即可 | 发错人 / 进垃圾箱 |

把 A 硬塞进桌面端，意味着桌面程序要内嵌 Chromium、管理登录态、
对抗滑动验证码——体积、脆弱性、合规风险三样全占，而且**平台一改版就得重新发版**。

**结论：桌面端做 B 半，A 半通过子进程调用现有的 `mine_emails.py`。**
用户保持 Chrome 常开、扩展常连即可；桌面端负责在 A 半跑完后接管数据。

这样做的额外好处：A 半的每一次迭代（选择器、筛选规则）都不用重新打包桌面程序。

## 3. 三个架构方案

### 方案甲：PyWebview + FastAPI（推荐）

```
WebView2 窗口（Vue 3 页面）
      │ HTTP 127.0.0.1:随机端口 + 一次性 token
FastAPI + Uvicorn（同进程）
      ├── APScheduler     定时任务
      ├── smtplib / imap  收发信
      ├── SQLite          全部状态
      ├── pystray + toast 托盘与通知
      └── subprocess      bsk / mine_emails.py / normalize / validate
```

- **优点**：单一语言（Python），现有 9 个脚本 100% 复用；Win10/11 自带 WebView2；
  PyInstaller 打包成目录即可分发；UI 就是普通网页，改样式不用重建工程。
- **缺点**：不是原生控件（但对这种表格型业务工具无感）；WebView2 在极老的
  Win10 上需要装运行时（打包时可附带 bootstrapper）。

### 方案乙：Tauri 2 + Python sidecar

- **优点**：体积小（10–20MB）、原生窗口、自动更新成熟。
- **缺点**：需要 Rust 工具链；Python 要作为 sidecar 单独打包和管理生命周期；
  两套构建系统，迭代成本明显更高。
- **适用**：如果这是要对外卖的商业软件，值得。内部工具则过度。

### 方案丙：Electron + Python sidecar

- **优点**：生态最成熟，UI 上限最高，打包（electron-builder）最省心。
- **缺点**：安装包 100MB+，内存常驻 200MB+，同样要管 Python 子进程。
  对一个单机单用户的业务工具，这层壳的成本换不回等值收益。

### 推荐

**方案甲**，并且把 UI 写成纯静态 HTML（Vue 打包产物），
这样将来若要升到 Tauri，只换壳不改 UI 和 API。

## 4. 功能清单

### M1 商机库

- 列表：公司、国家、性质、票数、金额、最近一票、域名、状态、联系人数
- 筛选：状态 / 国家 / 性质 / 有无域名 / 优先级
- 导入 `buyers.csv`（保留 ID 与状态机），导出 Excel
- 手动新增、编辑、剔除（货代/物流一键排除）
- 状态机：`needs_domain → ready → mining → done`，另有 `no_domain` / `portal_only` / `excluded`
- 域名助手：输入公司名 → 打开 Google/官网搜索结果 → 人工确认后写回（记录置信度与来源）

### M2 挖掘（子进程）

- 前置检查卡：bsk 守护进程、浏览器连接、易查云登录态，任一失败给出**一键修复**按钮
  （`bsk daemon start --foreground` / 唤醒扩展 / 打开平台页）
- 选中若干公司 → 「开始挖掘」→ 逐家执行，实时日志与进度（解析脚本 stdout）
- 自动串起 normalize → validate，完成后提示「新增 N 个可联系邮箱，其中 M 个决策人」
- 额度显示：已用 / 总量（从 `buyers.csv` 侧记 + 平台首页读取）
- 失败重试：单项重跑，不整批重来

### M3 模板

- 多套模板，按 segment 绑定（矿山 / 经销商 / 中资中文）
- 变量：`{company}` `{first}` `{country}` `{spec_line}` `{sender_*}`
- 预览：填入样例数据渲染，**变量缺失时高亮并禁止启用**
- 「发给自己测试」按钮（走真实 SMTP，验证送达与排版）
- 模板版本化：改动留痕，已发邮件保留当时渲染的最终正文

### M4 发送

- 两种模式（见 §7 的自动化档位）：
  - 人工审批：生成待审队列，逐封通过/编辑/跳过
  - 固定模板直发：通过预检后按队列自动发
- 发送窗口：只在配置的时间段内发（如工作日 09:00–17:00）
- 限速：每封间隔 + 每小时上限 + 每日上限 + 单域名每日上限
- 去重：同一邮箱/同一联系人永不重复发送
- 过滤：`optout.csv`、退信过的地址、`priority 3/4` 一律不发
- 发送前预检：SPF/DKIM/DMARC 检查、模板变量完整性、收件人有效性
- 日志与重试：失败原因分类（连接/认证/被拒/临时），临时失败自动重试 2 次

### M5 收件箱

- 拉取：IMAP IDLE 准实时（不可用时降级为 5 分钟轮询）
- 分类：`reply` / `bounce` / `unsubscribe` / `auto`（复用 `collect_replies.py` 规则）
- 关联：按发件人邮箱匹配到联系人 → 公司 → 本次商机
- 通知：Windows Toast + 托盘角标 + 应用内未读
- 退订：一键进黑名单（也自动识别正文里的退订意图）
- 退信：自动把地址标记为不可用，并更新商机状态

### M6 定时任务

- 可视化配置：任务类型 + 频率（每天/每周/间隔）+ 时间窗 + 启停
- 内置四类任务：
  1. `mine` 每周挖新商机（子进程）
  2. `send` 按窗口发信（可多次，自动跳过已发）
  3. `sync_inbox` 每 5 分钟收信
  4. `report` 每天生成日报（本地存档 + 通知）
- 任务历史：上次运行时间、耗时、结果、失败原因；连续失败 3 次告警
- 开机自启 + 最小化到托盘 + 关闭窗口不退出（真正无人值守）
- 错过补跑：机器休眠/关机导致错过时，启动后按策略补跑一次（发送类任务不补跑，避免集中爆发）

### M7 仪表盘

- 漏斗：发现 → 有域名 → 有可联系邮箱 → 已发 → 已回复 → 退订
- 健康度：今日发送量 / 退信率 / 回复率 / 距上限余额
- 按国家、按买家性质的下钻

### M8 设置

- SMTP/IMAP 配置 + **连接测试**（分别测发和收）
- 发件人身份
- 限速与安全阈值
- 自动化档位（见 §7）
- 数据目录、备份/恢复、日志导出

## 5. 技术栈

| 层 | 选型 | 理由 |
|---|---|---|
| 桌面外壳 | **PyWebview 5**（WebView2） | 复用 Python 栈，Win10/11 自带运行时 |
| 前端 | **Vue 3 + Vite + Element Plus** | 表格/表单密集，中文生态好，产物是纯静态 |
| 后端 | **FastAPI + Uvicorn** | 只监听 127.0.0.1，自带 OpenAPI 便于调试 |
| 数据库 | **SQLite（WAL）+ SQLModel** | 单机零运维；WAL 允许读写并发 |
| 迁移 | Alembic | 版本升级不丢数据 |
| 定时 | **APScheduler 3**（BackgroundScheduler + SQLAlchemyJobStore） | 进程内、可持久化、支持 cron |
| 发信 | smtplib + email（SSL 465 / STARTTLS 587） | 服务商无关；沿用现有实现 |
| 收信 | **imapclient**（支持 IDLE），兜底轮询 | 比 imaplib 好用，IDLE 免轮询 |
| 通知 | win11toast | 原生 Windows 通知，无需常驻额外进程 |
| 托盘 | pystray + Pillow | 轻量、成熟 |
| 密钥 | **keyring（Windows Credential Manager）/ DPAPI** | 授权码不落明文 |
| 日志 | loguru + 按日轮转 | 排查问题靠它 |
| 打包 | PyInstaller（onedir）+ Inno Setup | 目录式启动快；安装器做快捷方式与自启 |
| 子进程 | subprocess + stdout 解析 | 复用 mine/normalize/validate 三个脚本 |

不引入：Node 运行时、Rust 工具链、Electron、任何云端依赖。

## 6. 数据模型（SQLite）

```
companies    id, name, country, nature, tickets, amount_usd, last_date,
             product_desc, domain, domain_confidence, status, notes,
             created_at, updated_at
contacts     id, company_id, name, title, email, email_domain, match,
             priority, mx_ok, kind, linkedin, source_file, valid(0/1),
             created_at
templates    id, name, segment, subject, body, is_default, enabled,
             updated_at
messages     id, company_id, contact_id, template_id, subject, body,
             status(pending|approved|sending|sent|failed|skipped),
             approved_at, sent_at, error, message_id, campaign
inbound      id, message_id, from_email, to_name, subject, snippet,
             category, received_at, is_read, contact_id, company_id
optouts      email, reason, created_at
schedules    id, kind, cron, enabled, window_start, window_end,
             next_run, last_run, last_status, fail_count
job_runs     id, schedule_id, started_at, finished_at, status, detail
settings     key, value, is_secret
send_counters date, sent, failed, bounced   -- 每日配额结算
```

迁移自 CSV 的一次性导入脚本保留在 `migrate_from_csv.py`，导入后 CSV 仅作导出格式。

## 7. 自动化档位（产品决策，需用户确认）

固定模板直发和「发错人」之间需要用户自己选平衡点：

| 档位 | 行为 | 适用 |
|---|---|---|
| 保守 | 每封都要人工点通过 | 首月、新话术 |
| 平衡（默认） | `priority 1` 自动通过，其余人工；单日上限 30 | 跑顺之后 |
| 激进 | 全部自动，仅看日报 | 已验证话术、量大 |

无论哪档，以下红线不变：`TODO_` 未填不发、`optout` 不发、异域名不发、
超过单日上限不发、模板变量缺失不发。

## 8. 定时任务设计

| 任务 | 默认频率 | 说明 |
|---|---|---|
| `sync_inbox` | 每 5 分钟 | IDLE 可用时改为推送触发，轮询兜底 |
| `send` | 工作日 10:00 / 14:00 | 每次跑至窗口额度用尽或队列空 |
| `mine` | 每周一 08:30 | 先检查浏览器通道，不可用则跳过并告警 |
| `report` | 每天 18:30 | 汇总当日发送/回复/退信，写本地并弹通知 |

实现要点：

- APScheduler 的 job 全部 `max_instances=1`、`coalesce=True`，避免休眠唤醒后堆积
- 发送类任务 `misfire_grace_time` 设小（60s），错过就跳过而不是补发
- 每次任务写 `job_runs`，连续失败 3 次弹通知并暂停该任务
- 所有任务执行前先做前置检查（网络、SMTP、bsk），失败快速退出

## 9. 收发信细节

**发送**

- 单连接复用 + 间隔 `random.uniform(base*0.8, base*1.2)` 打散，避免机械节奏
- 每封加 `List-Unsubscribe`、`Reply-To`、唯一 `Message-ID`（存库，用于匹配回复）
- 发送后立即写 `messages.status=sent` + `send_counters`，崩溃后可续跑不重发

**收信**

- 优先 IMAP IDLE；连接断开自动重连，重连失败降级轮询
- 只拉取「发件人在 contacts/sent 名单内」或有 `In-Reply-To` 命中的邮件
- 正文只存前 4000 字摘要，附件不落地（安全 + 体积）
- 退订与退信即时更新状态，不回写邮件服务商

## 10. 安全与合规

- API 只绑 `127.0.0.1` + 启动时生成一次性 token，防止本机其他程序调用
- SMTP 授权码存 Windows 凭据管理器，DB 里只存引用
- 日志脱敏：邮箱打码、授权码永不落盘
- 发送红线（§7）在服务层强制，不依赖 UI 隐藏
- 数据全本地；备份为单个 SQLite 文件 + 一份 JSON 配置（不含密钥）

## 11. 分期交付

| 阶段 | 内容 | 预估 |
|---|---|---|
| P0 | SQLite 建模 + CSV 迁移 + 设置页 + 连接测试 | 2–3 天 |
| P1 | 商机库 + 模板 + 待审队列 + 手动发送 + 收件箱 | 4–5 天 |
| P2 | APScheduler + 托盘 + 通知 + 自动化档位 | 3 天 |
| P3 | 挖掘子进程集成 + 前置检查 + 进度日志 | 2–3 天 |
| P4 | 仪表盘 + PyInstaller 打包 + Inno Setup | 2 天 |

P1 结束即可日常使用（手动发、手动收），P2 之后才真正「无人值守」。

## 12. 待确认

1. **自动化档位**选哪一档？（决定 P1 的审批 UI 做到什么程度）
2. 收信提醒除了 Windows 通知，是否还要**转发到微信/飞书**？
3. 是否需要**多邮箱账号**（不同产品线用不同发件人）？
4. 只在 Windows 上用，还是也要 macOS？
5. SMTP 用哪家？（腾讯/阿里/网易企业邮，或自建）——影响连接参数与配额上限

---

**配套关系**：桌面端与 `xanthate-leadgen` skill 共用同一套数据目录。
skill 负责「AI 在对话里驱动挖掘与起草」，桌面端负责「7×24 的发送、收信与调度」。
两者通过 `leads/` 下的 SQLite 与 CSV 交换数据，互不阻塞。
