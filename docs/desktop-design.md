# 商机运营台（Desktop）设计方案

> 版本 0.2 · 2026-12-07 · 状态：已定稿（v0.1 的 PyWebview/Python 方案见 `archive/desktop-design-v0.1-python.md`）
> 2026-12-13 增补：易查云改「账号一次保存 + 自动登录/续期」（桌面端 0.3.0），见 §6.6
> 定位：**独立桌面工具**，不依赖 skill 或 Python 脚本 · 自动化档位：**平衡档**

## 0. 相对 v0.1 的变更

| # | v0.1（Python） | v0.2（Electron） | 原因 |
|---|---|---|---|
| 1 | PyWebview + FastAPI，127.0.0.1 随机端口 + 一次性 token | Electron 主进程 + `contextBridge` IPC | 去掉本地 HTTP 面；本机任意进程无法调 API，比 token 更彻底 |
| 2 | Vue 3 + Element Plus（WebView2 内） | **不变** | 表格/表单密集，中文生态最合适 |
| 3 | SQLModel + Alembic | 纯 SQL migration（`schema_migrations` 表） | 单机单用户，迁移脚本 5 个文件足够，少一层 ORM |
| 4 | APScheduler + SQLAlchemyJobStore | Node 定时器 + `schedules`/`job_runs` 表 | 发送类任务必须「错过即跳过」；结构化频率（每天/工作日/每周/间隔）比 cron 表达式更容易让销售用 |
| 5 | keyring + DPAPI | Electron `safeStorage`（Windows DPAPI / macOS Keychain） | 零额外依赖，密钥只以密文入库 |
| 6 | pystray + win11toast | Electron `Tray` + `Notification` | 同一进程，托盘角标直接读未读数 |
| 7 | PyInstaller + Inno Setup | electron-builder（NSIS） | 免 Python 运行时，安装包只有一个 |

**不变的**：数据模型、五条红线、平衡档策略、CSV 作为交换格式、`leads/` 目录共用。

## 1. 目标与非目标

目标（P0–P1 范围内）：

1. 打开就能看到「商机 / 可联系邮箱 / 今日已发 / 未读回复」
2. 商机库可筛选、编辑、排除；联系人带 priority 与 MX 状态
3. 模板可编辑、可预览、可新建同一分段的备用模板；只有“使用中”的一套参与生成，变量缺失不允许启用
4. **平衡档**：priority 1（本域名 + 采购/买手/供应链/高管）自动通过，其余进人工待审
5. 手动发送：预检 → 逐封发送 → 计数 → 日志；五条红线在服务层强制
6. 收件箱：同步 IMAP、分类、关联联系人、系统通知、托盘显示未读

支持平台：Windows 10/11（NSIS 安装包）、macOS 13+（DMG/ZIP，Intel 与 Apple Silicon）。Linux 未打包。

独立能力：易查云海关数据、商机/联系人维护、官网找邮箱、MX 校验、开发信、待审、发送、收信。CSV 只是可选的批量导入格式。

非目标：多租户/云端/团队协作、通用邮件客户端、破解易查云验证码、Linux 发行版、调用 Python/skill。

## 2. 架构

```
┌──────────────── Renderer（Chromium / Vue 3）────────────────┐
│ 概览 · 商机库 · 待审队列 · 收件箱 · 模板 · 设置              │
│ Pinia 状态 · 只有 window.api，无 Node 能力                   │
└──────────────────────────▲──────────────────────────────────┘
                           │ contextBridge（白名单方法 + 事件）
┌──────────────────────────┴──────────────────────────────────┐
│ Electron 主进程                                              │
│  app / BrowserWindow / Tray / Notification                   │
│  services  红线策略 · 模板渲染 · SMTP 发信 · IMAP 收信        │
│            官网找邮箱 · MX 校验 · CSV 导入 · 收件分类          │
│  data      SQLite(WAL)  +  safeStorage 密文                   │
└──────────────────────────────────────────────────────────────┘
```

**进程边界即信任边界**：渲染进程没有 `fs`、没有 `require`、没有网络；所有写操作都过主进程的策略层。
所以红线不可能被「改前端」绕过——这是 v0.1 里 token 方案给不了的。

## 3. 技术栈

| 层 | 选型 | 说明 |
|---|---|---|
| 桌面外壳 | Electron 45（Chromium + Node 24） | 单一运行时；托盘/通知/打包原生支持 |
| 构建 | Vite 7 + TypeScript 5.9 | 主进程 `tsc` 出 CommonJS，渲染层 Vite 打包 |
| 前端 | Vue 3.5 + Vue Router 4 + Pinia 3 + Element Plus 2.11 | 表格、抽屉、表单、消息提示 |
| 数据库 | SQLite（WAL） | 见 §5；`synchronous=NORMAL`、`busy_timeout=5000`、`foreign_keys=ON` |
| 发信 | nodemailer 7 | SSL 465 / STARTTLS 587；`verify()` 做连接测试 |
| 收信 | imapflow 1 + mailparser 3 | 支持 IDLE；P1 用轮询兜底 |
| 密钥 | `safeStorage`（Windows DPAPI / macOS Keychain） | 授权码密文入库，渲染层只能拿到「已配置」布尔值 |
| 通知 | `Notification` + `Tray` | 新回复即时弹；Windows 托盘红点、macOS 菜单栏模板图标 |
| 海关数据 | 易查云 `cliExternal` API + 账号自动登录 | 账号密码经系统安全存储加密，主进程自动换 token 并续期；登录窗只作兜底 |
| 测试 | Vitest 3 | 策略/渲染/迁移/分类/配额单测，直接跑在 Node 上 |
| 打包 | electron-builder 26 | Windows NSIS；macOS DMG + ZIP（x64/arm64，需在 macOS 构建并签名/公证） |

不引入：Python 运行时、本地 HTTP 服务、云依赖、多语言构建工具链。

## 4. 目录结构

```
desktop/
├─ electron/                 # 主进程（TS → dist/electron）
│  ├─ main.ts                # 生命周期、单实例、窗口、托盘、冒烟模式
│  ├─ ipc.ts                 # 全部 IPC handler（唯一入口，统一 ok/error 包装）
│  ├─ preload.ts             # contextBridge 白名单
│  ├─ tray.ts  window.ts  logger.ts
│  ├─ shared/{types,constants,scheduleSpec}.ts
│  ├─ db/{index,migrations,seed}.ts
│  ├─ repos/*.ts             # companies/contacts/templates/messages/inbox/optouts/settings/counters
│  └─ services/
│     ├─ policy.ts           # 五条红线（纯函数，可单测）
│     ├─ render.ts           # 变量词典、渲染、未解析变量检测
│     ├─ csv.ts              # RFC4180 解析 + UTF-8/GB18030 兜底
│     ├─ csvImport.ts        # leads/*.csv → SQLite（幂等，支持 keep/overwrite）
│     ├─ leadsScan.ts        # 只读扫描、差异预览、文件指纹
│     ├─ leadsDoctor.ts      # 导入前检查（目录/CSV/待补邮箱/新鲜度）
│     ├─ emailFinder.ts      # 官网/联系页找邮箱 + DNS MX 校验
│     ├─ contacts.ts         # 联系人新增/批量加入/编辑/停用
│     ├─ tradeai.ts          # 易查云登录窗 + 海关数据客户端
│     ├─ customsImport.ts    # 采购商写入商机库 + 查询历史
│     ├─ customsAutomation.ts # 定时海关获客 → 官网/邮箱 → 草稿 → 发送
│     ├─ leadsSource.ts      # CSV 路径、指纹、optout 解析
│     ├─ sender.ts           # 队列执行、限速、计数、日志
│     ├─ imap.ts             # 连接测试 + 增量拉取
│     ├─ classify.ts         # reply/bounce/unsubscribe/auto
│     ├─ secrets.ts          # safeStorage 封装
│     ├─ scheduler.ts        # 收信轮询（内置任务）
│     ├─ jobRunner.ts        # 定时器、单实例、失败 3 次暂停
│     └─ tasks.ts            # send / report 任务处理器
├─ src/                      # 渲染层
│  ├─ views/{Dashboard,Customs,Companies,Queue,Schedules,LeadsSync,Inbox,Templates,Settings}View.vue
│  ├─ components/…  api.ts  stores/app.ts  styles/…
├─ tests/                    # vitest
├─ scripts/make-icons.mjs    # 生成 icon/tray PNG（零依赖）
└─ electron-builder.yml
```

## 5. 数据模型

### 表

| 表 | 关键字段 | 说明 |
|---|---|---|
| `companies` | code, name, country, nature, tickets, amount_usd, last_date, product_desc, domain, domain_confidence, status, notes, tier | 与 `buyers.csv` 1:1 |
| `contacts` | company_id, name, title, email(unique), email_domain, match_type, priority, has_proc_title, mx_ok, kind, linkedin, source_file, valid | 与 `emails_validated.csv` 1:1 |
| `templates` | name, segment, subject, body, enabled, is_active, version, updated_at | 同一分段可多套；“使用中”一套参与生成，segment + is_active 部分唯一索引 |
| `messages` | draft_code, company_id, contact_id, template_id, segment, to_*, subject, body, status, approved_at, sent_at, error, message_id | 待审/已发的一句话就是它 |
| `send_log` | message_id, to_email, status, error, duration_ms, created_at | 发送审计，去重依据 |
| `send_counters` | date(PK), sent, failed, bounced | 每日配额结算 |
| `inbound` | remote_uid, message_id(unique), from_email, from_name, subject, snippet, category, received_at, is_read, contact_id, company_id, in_reply_to | 只存摘要，附件不落地 |
| `optouts` | email(PK), reason, source | 永不发送名单 |
| `settings` | key(PK), value, is_secret | 密文以 `enc:v1:` 前缀存 |
| `schema_migrations` | version(PK), applied_at | 迁移版本 |
| `schedules` | kind(unique), name, spec(JSON), enabled, misfire_grace_seconds, last_run/next_run, last_status, fail_count | 定时任务，一个类型一条 |
| `job_runs` | schedule_id, kind, trigger, started_at/finished_at, status, detail, duration_ms | 每次执行/跳过都留痕 |
| `customs_runs` | hs_code, country_code, date_from/date_to, data_type, total, fetched, inserted, updated, skipped, status, error, created_at | 易查云导入历史 |

`schedules.spec` 为发送/日报存频率；海关任务在同一个 JSON 里多存 `customs: {hsCode,countryCode,months,maxBuyers,autoSend,maxSends}`。

索引：`contacts(email)`、`contacts(company_id)`、`messages(status)`、`messages(to_email)`、`inbound(is_read)`、`send_log(created_at)`。

### CSV → 表映射（一次性迁移，幂等）

| 来源 | 目标 | 规则 |
|---|---|---|
| `leads/buyers.csv` | `companies` | `id → code`；空 `amount_usd` 存 NULL；`status` 校验枚举，未知值落 `needs_domain` 并记警告 |
| `leads/emails_validated.csv` | `contacts` | 只导入 `priority IN (1,2)` 且 `match=exact`；其余计入「跳过条数」（17k 噪声不进库）。同邮箱跨买家保留 priority 最高 |
| `leads/drafts.csv` | `messages` | 按 `to_email` 去重；`status=pending`；保留当时的 subject/body（模板后来改了也不影响已生成的草稿） |
| `leads/sends.csv` | `messages` + `send_log` | `status=sent` 的标记已发；同时补当日计数 |
| `leads/optout.csv` | `optouts` | 追加 |
| `leads/sender.json` | `settings` | `sender.*` |
| `leads/smtp.json` | `settings` + 密文 | 授权码经 `safeStorage` 加密，明文不落库；同时识别常见企业邮（腾讯/阿里/网易/Google）预置参数 |

导入在「数据同步」页显式触发：先扫描预览（新增/字段变化/样本），再选冲突策略（保留本地修改 / 以 CSV 为准）后导入；重复执行只增不重复，文件指纹只用于「有没有新数据」提示。
数据库**不放进 `leads/`**：`leads/` 常在网盘同步目录下，WAL 文件被同步会损坏。Windows 默认 `%APPDATA%/商机运营台/data/leads.db`，macOS 默认 `~/Library/Application Support/商机运营台/data/leads.db`；设置页可打开目录。

## 6. 关键流程

### 6.1 生成待审队列（平衡档）

对每个 `valid=1` 且最近未联系的 `companies`，在该公司联系人里按
`priority ASC, 有姓名, 有职位, 邮箱字典序` 取**一个**（一封一公司），
套用对应 segment 的模板渲染：

- `priority = 1` 且 `match=exact` 且渲染无 `TODO_`/无未解析变量 → `approved`（自动通过）
- 其余 → `pending`（人工待审）
- 已有 `sent` 记录的公司 / 邮箱在 `optouts` 里的 → 跳过

返回 `{created, autoApproved, pending, skipped:[{email,reason}]}`。

### 6.2 模板与变量

变量：`{first} {company} {country} {spec_line} {sender_name} {sender_title} {sender_company} {sender_address} {sender_phone} {sender_email}`。

`render.ts` 三件事：给出变量清单 → 用联系人与发件人数据渲染 → 检测 `{[a-z_]+}` 形式的**未解析**变量。
模板保存时若含未知变量、或以 `TODO_` 开头，直接拒绝启用；发送前再独立校验一次（不信任前端）。

### 6.3 发送预检：五条红线

服务层 `policy.check(msg, ctx)` 返回 `{blockers, warnings}`，**与 UI 无关、可单测**：

| code | 触发 | 级别 |
|---|---|---|
| `TODO_PLACEHOLDER` | 主题/正文含 `TODO_` | 拦截 |
| `OPT_OUT` | 邮箱在 `optouts`，或联系人 `valid=0` | 拦截 |
| `CROSS_DOMAIN` | 收件域名 ≠ 公司域名；或 `match_type≠exact`；或公司域名为空（无法证明同域） | 拦截 |
| `DAILY_LIMIT` | 今日已发 ≥ 上限（平衡档 30） | 拦截 |
| `DOMAIN_LIMIT` | 该收件域名今日已发 ≥ 单域上限（默认 30） | 拦截 |
| `TEMPLATE_VARS` | 渲染后仍有 `{var}`，或 `company/first` 为空 | 拦截 |
| `SENDER_INCOMPLETE` | 发件人字段缺失或含 `TODO_` | 拦截 |
| `DUPLICATE_SEND` | 同邮箱/同公司已有 `sent` 记录 | 拦截 |
| `OUTSIDE_WINDOW` | 不在发送时段（工作日 09:00–17:30） | 警告（手动发送可确认继续） |
| `QUOTA_LOW` | 今日剩余额度 ≤ 3 | 警告 |

预检结果按消息聚合返回，UI 只负责展示。**`messages:send` 会在真正发送前再跑一次策略**，
所以「前端漏了检查」不构成风险；被拦截的消息不会发出去，也不会消耗配额。

### 6.4 发送执行

1. 取 `ids` → 逐条 `policy.check`（再次）→ 拦截项写 `failed` 并带 code 原因
2. nodemailer 建**一个**连接复用；每封 `From/To/Subject/Date/Message-ID/Reply-To/List-Unsubscribe`
3. 封间隔 `base ± 20%` 随机，`base` 默认 120s（设置可改）；支持取消
4. 成功：`messages.status=sent` + `sent_at` + `send_log` + 当日 `send_counters.sent+1`，**先写库再发下一封**
5. 失败：按 nodemailer 错误码归类 `auth/connection/rejected/temporary`；临时失败不自动重试（P1 由人决定）
6. 进度通过 `send:progress` 事件推给渲染层；完成后 `send:done`

### 6.5 收信归集

- `imapflow` 拉 `INBOX`，从 `last_sync_at` 起增量（按 UID），单次上限 200 封
- 解析：`mailparser` → 发件人、`Message-ID`、`In-Reply-To`、`References`、纯文本正文前 4000 字
- 分类（内置规则）：
  - `bounce`：发件人含 `mailer-daemon|postmaster`，或主题含 `undelivered|delivery status notification|returned mail|delivery failure|退信`
  - `unsubscribe`：主题 + 正文前 600 字含 `unsubscribe|remove me|opt out|退订|取消订阅|不要再发`
  - `auto`：`out of office|automatic reply|auto-reply|autoreply|自动回复|休假|annual leave`
  - 其余 `reply`
- 关联：`In-Reply-To` / `References` 命中 `messages.message_id` → 公司/联系人；否则按发件人邮箱匹配
- `reply` 且匹配不到已发名单 → 不记录（普通往来邮件不进收件箱）
- 副作用：`unsubscribe` → 自动进 `optouts` + 联系人 `valid=0`；`bounce` → 联系人 `valid=0`
- 新 `reply`：Electron 通知（点击聚焦窗口）+ 托盘图标红点 + 任务栏未读数

### 6.6 海关数据导入

1. `customs:save-account` 先调用 `/cliBms/auth/login` 真登录一次验证账号密码，成功后把账号写进 settings、
   密码用 `safeStorage` 加密入库；`customs:auto-login` 可随时用保存的账号重新换 token
2. 主进程用内嵌的站点 RSA 公钥（PKCS#1 v1.5）加密密码，只在本机执行；token 只留在内存，不落库、不写日志。
   JWT 带 `exp` 时提前 60 秒换新；接口返回 401 / code 10003 时用保存的账号重登并重试一次
3. `customs:login` 保留为兜底：用 Electron 持久分区打开易查云登录窗，用户手动账号/扫码登录，应用轮询
   `localStorage.token`；`customs:logout` 关闭自动登录并清会话，`customs:forget-account` 连同账号密码一起删除
4. 拿到 accessToken 后调 `/cli/cliExternal/tradeAnalysis/merchantAnalysisList`，条件为
   `hs_code`（type 4）、`query_date`（type 2）、可选 `destination_country_code`（type 1），`dataType=02`（中国出口）
5. 采购商聚合失败/字段不兼容时，用 `/trade/search` 明细按采购商+目的国汇总兜底
6. 结果只展示不自动入库；用户勾选后写入 `companies`，状态 `needs_domain`，记录 `customs_runs`
7. 已存在公司只补票数/金额/最近日期/来源备注，不改用户维护的域名、状态、联系人和优先级

### 6.7 定时海关自动获客

1. 调度器触发 `customs` 任务，读取 `spec.customs`
2. `tradeai.query` 按 HS/目的国/回溯月数抓采购商；已有邮件记录的商机跳过
3. 每个采购商用 `merchantId` 查 `cliCredit/enterpriseInfo/abstractInfo` 拿官网/公司邮箱
4. 官网域名做 MX 检查，再调 `cliEmail/emailScrape/listAccurateEmailInfo`
5. 只保留同域名、语法有效、非退信角色；按 procurement/purchasing/买手/compras 等识别采购角色，识别到设 priority 1
6. 生成开发信；只有 `autoSend` 且 SMTP/发送时段/额度都满足时才自动通过并发信
7. 自动发送仍逐条走 `policy.check`（五条红线）；无采购角色的公司不自动发送

### 6.8 应用内帮助

- `/guide` 完整使用指南：开始前准备、上手路径、页面说明、自动获客、红线、FAQ、数据备份、术语表
- 概览首次进入显示 3 步上手卡（localStorage 记忆「我知道了」）
- App 顶部 `?` 与左侧「使用指南」常驻入口
- `PageTip` 按路由显示本页提示，可关闭（按路由 localStorage 记忆），指南页不显示
- 帮助文案只描述真实行为，不承诺自动绕过红线/额度

## 7. 自动化档位

| 档位 | 行为 | P1 状态 |
|---|---|---|
| 保守 | 全部人工通过 | 可切（队列全部 pending） |
| **平衡（当前）** | priority 1 自动通过，其余人工；日上限 30 | 已实现 |
| 激进 | 全部自动，仅看日报 | 未开放，UI 置灰 |

红线五条与档位无关：`TODO_` 未填、optout、异域名、超日上限、模板变量缺失 —— 任何档位都不发。

## 8. 安全

- 渲染层 `sandbox: true`、`contextIsolation: true`、`nodeIntegration: false`、禁止 `window.open` 与外部导航
- preload 只暴露 §9 列出的方法；参数在主进程再校验一次
- 授权码只走 `safeStorage`；`settings:get` 对密文键只返回 `{configured:true}`，永不回传明文
- 日志脱敏：邮箱 `d***@domain`、授权码永不出现
- 数据库文件权限随用户目录；备份=SQLite 文件

## 9. IPC 契约（节选）

| 通道 | 入参 | 返回 |
|---|---|---|
| `app:info` | — | 版本、数据目录、档位、今日计数 |
| `settings:get` / `settings:save` | 分组 key | 设置（密文只给 configured） |
| `settings:testSmtp` / `testImap` | 临时凭据（不落库） | `{ok, detail, latencyMs}` |
| `migration:status` / `migration:run` | — | 迁移进度与明细 |
| `leads:scan` | sourceDir | 文件状态、新增/变化/样本、上次导入 |
| `leads:import` | sourceDir, policy | 导入报告（插入/更新/跳过） |
| `leads:doctor` | sourceDir | 前置检查项与计数 |
| `leads:choose-dir` | — | 目录选择结果 |
| `dashboard:stats` | — | 漏斗、健康度、国家/性质、发送状态、30 天趋势、失败原因 |
| `dashboard:drill` | dimension, key | 该分组下公司与最近邮件 |
| `customs:status` / `login` / `logout` | — | 易查云登录态（含登录方式/账号/过期时间）/ 登录窗兜底 / 关闭自动登录并清会话 |
| `customs:save-account` | user, password | 先真登录验证，成功后加密保存并返回登录态 |
| `customs:auto-login` / `forget-account` | — | 用保存账号重登 / 删除账号密码 |
| `customs:query` | HS、目的国、日期、数量 | 采购商列表、来源、警告 |
| `customs:import` | query + rows | 新增/更新/跳过 |
| `customs:history` | — | 最近导入记录 |
| `companies:list` | filters, page | 行 + 总数 + 分面 |
| `companies:update` / `exclude` | patch | 更新后的行 |
| `contacts:list` | companyId | 联系人（priority 排序） |
| `templates:list` / `save` / `create` / `activate` / `preview` / `testSend` | — | 模板变体 / 渲染结果 / 校验错误 |
| `messages:list` / `generate` / `approve` / `update` | — | 队列 |
| `messages:precheck` | ids | 每条 blockers/warnings + 汇总 |
| `messages:send` | ids, confirmWarnings | `{jobId}`；结果走事件 |
| `inbox:list` / `get` / `markRead` / `optout` / `sync` / `unread` | — | 收件箱 |
| 事件 | `send:progress` `send:done` `inbox:new` `unread` `sync:state` `schedule:changed` | — |

## 10. 定时与「错过即跳过」

- 收信轮询：内置任务，固定间隔（默认 5 分钟），状态在定时任务页可见；间隔在设置里改
- `schedules` 存发送 / 日报 / 海关获客：结构化频率（每天 / 工作日 / 每周 / 间隔）＋多个时间点；`schedules:enablePipeline` 先校验易查云/SMTP/IMAP/模板，再一次性开启三类任务
- 执行前判断 `now - plannedAt > grace`（发送 60s，日报 600s）→ 记 `skipped`，**不补发**
- 单任务不重入（`max_instances=1`）：上一轮没跑完，本轮直接记 skipped
- 每次执行写 `job_runs`；连续失败 3 次 → 通知 + 自动暂停
- 开机自启：应用内开关注册登录项。Windows 带 `--hidden`；macOS 用 `wasOpenedAtLogin` 判断登录启动并隐藏窗口。安装包不默认开启；Windows 卸载时清理注册表登录项

## 11. 验收标准

**P0**
- [x] 全新启动自动建库（WAL）、迁移版本可查
- [x] 一键迁移真实 `leads/`：55 家 / 13,100 个 priority 1–2 联系人 / 24 封草稿，明细可见，重复执行幂等
- [x] 设置页填发件人 + SMTP/IMAP，能分别测试连接并显示耗时与错误原文
- [x] 授权码不出现在数据库明文、不出现在 `settings:get` 返回里

**P1**
- [x] 商机库：筛选/搜索/分页/编辑/排除/查看联系人
- [x] 模板：多套变体、使用中切换、编辑、变量插入、样例预览、未解析变量即报错、发测试信
- [x] 待审队列：生成（平衡档自动通过 priority 1）、逐封/批量通过、编辑正文、按当前模板重渲染、跳过
- [x] 手动发送：预检（五条红线）→ 发送 → 计数 → 日志 → 失败原因
- [x] 收件箱：同步、分类、关联、标记已读、加入退订、Windows 通知、托盘未读
- [x] 服务层单测覆盖五条红线 + 渲染 + 分类 + 配额

**P2**
- [x] 定时任务页：发送（工作日 10:00 / 14:00）与日报（每天 18:30）可编辑、启停、立即运行
- [x] 执行历史、失败计数；连续失败 3 次自动暂停并通知
- [x] 错过执行点按 grace 记 skipped，不补发；单任务不重入
- [x] 收件箱轮询作为内置任务展示
- [x] 开机自启（安装包，`--hidden` 静默进托盘）、关闭窗口不退出

**海关数据（独立）**
- [x] 账号密码一次保存（safeStorage 加密），之后自动登录、token 过期自动续期；登录窗保留为扫码兜底
- [x] token 不落库/不写日志；账号密码只在主进程使用
- [x] 按 HS 编码 + 目的国 + 日期查询中国出口采购商，分页抓取，采购商聚合失败时用贸易明细兜底
- [x] 勾选导入商机库（`needs_domain`），记录导入历史
- [x] 定时海关自动获客：企业官网、邮箱挖掘、采购角色识别、自动生成开发信；可选自动发送
- [x] 自动发送保留五条红线、每日/单域上限、发送时段与 SMTP 检查
- [x] 不依赖 Python、bsk、Chrome 扩展

**P3-lite**
- [x] 数据同步页：扫描 leads 目录，预览新增公司/联系人/草稿/退订/发送记录与字段变化
- [x] 冲突策略：保留本地修改（只增不覆盖）/ 以 CSV 为准（只更新真的不同的公司）
- [x] 重复导入幂等；联系人、草稿、退订只增不改；本地改过的域名/状态/备注默认不被覆盖
- [x] 导入前检查：目录、buyers.csv、联系人 CSV、待补邮箱数量、数据新鲜度；CSV 全部可选
- [x] 官网找邮箱：联系/关于页抓取、mailto/实体编码、公开搜索（可选）、DNS MX、候选评分
- [x] 联系人手工新增/编辑/停用；勾选候选批量加入
- [x] 不依赖 Chrome、浏览器扩展、Python 或任何外部脚本

**P4（仪表盘部分）**
- [x] 健康度：近 30 天发送、回复率、退信率、失败数；点击跳对应队列/收件箱
- [x] 按国家 / 买家性质聚合（nature 先归一到矿山 / 经销商 / 中资集团 / 其他），退信率着色
- [x] 发送状态分布（待审/已通过/已发送/失败/已跳过）与失败原因
- [x] 点击国家/性质下钻：公司列表 + 最近邮件；点公司跳商机库搜索
- [x] 近 30 天趋势（发送 / 回复 / 退信 / 失败，本地时区，原生 SVG）
- [x] electron-builder NSIS 安装包（per-user、桌面/开始菜单快捷方式、卸载保留 `%APPDATA%` 并清理登录项）
- [x] macOS 适配：菜单栏模板图标、原生应用菜单、登录项隐藏启动、Keychain、平台化导入前检查
- [x] macOS DMG + ZIP（x64/arm64）+ entitlements 配置（产物需在 macOS 上构建/签名/公证）
- [x] 静默安装 → 启动 → 自启注册 → 卸载的完整验证（数据与数据库保留）

## 12. 独立运行

桌面端**不调用** skill、Python 脚本、Chrome 或 bsk。SQLite 是唯一事实来源；`leads/*.csv` 只是可选的批量导入格式，
数据同步页负责扫描与增量导入，不写回 CSV。

海关数据在应用内完成：主进程用保存的账号自动换 accessToken（站点同款 RSA 加密登录接口），
token 过期或被拒时静默重登；`cliExternal` 采购商聚合接口按 HS/国家/日期分页抓取，失败时用贸易明细汇总兜底。
token 只在内存里，不写数据库、不写日志；没有保存账号时才回退到 Electron 登录窗。

找邮箱在应用内完成：主进程抓公司官网首页/联系/关于页，解析 mailto、HTML 实体编码和页面文本；
可选搜索公开网页；用 DNS MX 判断域名是否可收信；候选由用户勾选后才成为联系人。
手工新增/编辑/停用联系人也完全在应用内。

## 13. 待确认（不阻塞 P0/P1）

> 易查云接口按 2026-12 的站点前端契约实现（`/cli/cliExternal/tradeAnalysis/merchantAnalysisList`、`/trade/search`）；平台改版时需同步核对字段与路径。

1. 多邮箱账号（不同产品线发件人）——当前单账号
2. 回复是否转发飞书/微信——当前只有系统通知
3. 日报推送渠道——当前只落本地并弹系统通知
