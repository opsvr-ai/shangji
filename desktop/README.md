# 商机运营台（Desktop）

黄原酸酯（PAX / SIBX / SIPX / SBX）海外买家开发流程的 Windows / macOS 桌面端。
**独立可用**：海关数据、商机、联系人、找邮箱、MX 校验、开发信、待审、发送、收信、定时任务都在应用内完成，不依赖 skill、Python 或浏览器扩展。

- 技术栈：Electron 45 + TypeScript + Vue 3 + Element Plus + SQLite(WAL) + nodemailer + imapflow
- 档位：**平衡档**——priority 1（本域名 + 采购/买手/供应链/高管）自动通过，其余人工待审；单日上限 30 封
- 设计文档：[`../docs/desktop-design.md`](../docs/desktop-design.md)

## 独立工作流

0. **海关数据**：填一次易查云账号（之后自动登录、过期自动续期）→ 按 HS 编码/目的国/时间查采购商 → 勾选导入商机库
1. **商机**：手工新增、从 CSV 批量导入（可选），或由海关数据导入
2. **找邮箱**：打开商机 → 找邮箱；抓官网首页/联系/关于页，解析 mailto、实体编码和页面文本，并做 DNS MX 校验
3. **联系人**：勾选加入，或手工新增/编辑/停用；第三方域名邮箱会标成 `other`，不参与精确匹配
4. **开发信**：模板渲染 → 平衡档自动通过 / 人工待审 → 预检 → 发送
5. **收信**：IMAP 轮询、分类、退订；定时任务与日报全在应用内

CSV 只是批量导入格式，不是运行前提。

## 界面

| 概览 | 商机与联系人 |
|---|---|
| ![概览](../docs/screenshots/dashboard.png) | ![商机库](../docs/screenshots/companies.png) |

| 新增联系人 | 找邮箱（官网 + MX） |
|---|---|
| ![新增联系人](../docs/screenshots/contact-add.png) | ![找邮箱](../docs/screenshots/email-finder.png) |

| 待审详情（红线拦截） | 发送预检 |
|---|---|
| ![待审详情](../docs/screenshots/queue-detail.png) | ![发送预检](../docs/screenshots/send-precheck.png) |

| 定时任务（含海关获客） | 海关任务配置 |
|---|---|
| ![定时任务](../docs/screenshots/schedules.png) | ![海关任务](../docs/screenshots/schedules-customs.png) |

| 首次上手引导 | 完整使用指南 |
|---|---|
| ![首次引导](../docs/screenshots/welcome.png) | ![使用指南](../docs/screenshots/guide.png) |

| 一键流水线（缺配置提示） | 新建模板 |
|---|---|
| ![一键流水线](../docs/screenshots/pipeline.png) | ![新建模板](../docs/screenshots/template-create.png) |

| 跨境海关数据 | 数据同步（可选 CSV） |
|---|---|
| ![海关数据](../docs/screenshots/customs.png) | ![数据同步](../docs/screenshots/leads-sync.png) |

| 仪表盘下钻 | 30 天趋势 |
|---|---|
| ![下钻](../docs/screenshots/dashboard-drill.png) | ![趋势](../docs/screenshots/dashboard-trend.png) |

完整截图（含收件箱、模板、设置、深色模式）在 [`../docs/screenshots/`](../docs/screenshots/)。

## 安装包（P4）

**Windows**：`release/商机运营台-0.3.0-setup.exe`（约 122 MB，未签名）。

| 项 | 行为 |
|---|---|
| 安装方式 | NSIS，per-user 安装，不需要管理员权限 |
| 快捷方式 | 桌面 + 开始菜单，卸载时一并删除 |
| 开机自启 | 应用内「定时任务 → 启动与后台」手动开启；安装包不默认勾选 |
| 卸载 | 删除程序与快捷方式，**保留** `%APPDATA%\商机运营台`（数据库/日志/日报） |
| 卸载清理 | 删除 `HKCU\...\Run\商机运营台` 与旧的 `com.greentag.leadops` 登录项，避免残留指向已删 exe 的自启项 |
| 运行中升级 | 安装器会自动结束运行中的商机运营台（只按本产品 exe 名匹配），无需手动退出 |
| SmartScreen | 没有代码签名证书，首次运行可能提示"未知发布者"；正式分发建议买证书 |

SHA256 见 `release/SHA256SUMS.txt`。静默安装/卸载可用 `setup.exe /S /D=<目录>` / `Uninstall 商机运营台.exe /S`。

> 任务栏图标：安装版使用品牌图标；开发态通过 `electron.exe` 启动时 Windows 会显示 Electron 默认图标，正式使用请从安装版快捷方式启动。

**macOS 13+（Ventura）**：DMG + ZIP 配置已就绪（x64 / arm64），但必须在 macOS 上构建：

```bash
npm run dist:mac
```

产出 `release/商机运营台-0.3.0-<arch>.dmg` 与 `.zip`。当前开发机是 Windows，无法生成、签名或公证 macOS 包。
未签名包首次打开需右键「打开」，或 `xattr -dr com.apple.quarantine /Applications/商机运营台.app`；
正式分发需要 Apple Developer 证书与 notarization。macOS 登录项卸载后如仍在，可在「系统设置 → 通用 → 登录项」移除。

## macOS 支持

Electron 45 要求 macOS 13+；Intel 与 Apple Silicon 分别构建后分发。

- 菜单栏用**模板图**（深浅色菜单栏自动反相），Dock 显示应用图标
- 原生应用菜单：Cmd+C/V、Cmd+Q、隐藏/最小化等快捷键可用
- 登录项启动时通过 `wasOpenedAtLogin` 判断，静默进菜单栏；自启前先把 `.app` 拖到 `/Applications`，从 DMG 直接运行会注册成挂载路径的登录项
- 数据在 `~/Library/Application Support/商机运营台/data`
- 找邮箱只用 Node 内置 HTTP/DNS 与系统网络，不依赖 Chrome、bsk 或任何扩展

## 海关数据（易查云）

应用内置易查云连接，不需要外部浏览器扩展或 Python：

1. 打开「海关数据」→ 填易查云账号 + 密码 →「保存并自动登录」；之后每次启动、每次查询都用它自动换 token，
   token 快过期或被服务端拒绝时自动重登，不需要再登录
2. 输入 HS 编码（默认 `29309020`）、目的国（可选）、日期范围，查询中国出口记录里的海外采购商
3. 勾选采购商导入商机库；导入后状态是 `needs_domain`
4. 到「商机库」补官网域名，再用「找邮箱」抓联系人

实现方式：账号密码先用 `safeStorage`（Windows DPAPI / macOS Keychain）加密存进本机设置，主进程用站点登录页同一个
RSA 公钥（PKCS#1 v1.5）加密密码，调 `/cliBms/auth/login` 换 accessToken；token 只在内存里，过期自动重登。
拿到 token 后直接调用 `/cli/cliExternal/tradeAnalysis/merchantAnalysisList`，失败时用 `/trade/search` 明细汇总兜底。
账号密码与 token 都不写日志、不经过对话；「退出登录」只关闭自动登录并清会话，账号仍保留，可一键重新开启或「忘记账号」。
不想保存密码时，仍可点「窗口登录」用微信扫码 / 验证码登录（会话只在本机有效）。

> 查询会消耗易查云「全球贸易」额度/积分；应用只在你点查询时请求，不做后台轮询。
> 易查云改版若导致接口/字段变化，页面会显示错误，需要按新契约更新。

## 应用内使用指南

第一次接触这个工具，不需要先看文档，应用里有三层帮助：

1. **首次进入概览**：顶部「第一次使用」卡片，给出最短的 3 步路径（配发件 → 登录易查云 → 查采购商）
2. **右上角 ? / 左侧「使用指南」**：完整手册，包含开始前准备、最短上手路径、每个页面的用途、自动获客任务、五条红线、FAQ、数据备份和术语表
3. **每个页面顶部的使用提示**：按当前页面给出 1 条关键提醒，可点「查看使用指南」，也可以关闭本页提示

完整指南覆盖：

- 易查云登录、海关查询、日期选择、导入与额度
- 商机补域名、找邮箱、P1/P2 联系人
- 生成开发信、预检、审核、发送、收回复
- 定时自动获客的配置、自动发送条件和试跑建议
- 五条红线、每日/单域上限、退订处理
- SMTP/IMAP 配置、数据位置与备份、升级/卸载
- 常见报错排查和术语表

## 一键启用自动流水线

定时任务页顶部新增「一键流水线」，一次配置好：

- 海关自动获客：找客户、查官网、挖邮箱、生成开发信，并开启自动发送
- 工作日自动发信：发送已通过队列
- 收件同步：每 5 分钟自动收回复

启用前会检查易查云登录、发件人信息、SMTP、IMAP 和至少一套启用中的模板。缺项会在卡片上直接标出「待配置」，点按钮也会提示还差哪几项并跳到对应页面；**配置不齐时不会部分启用**。

自动发送仍逐条走五条红线、每日 30 封/单域 30 封和发送时段；一键启用不会修改密码或授权码。

## 模板变体

模板页支持「新建」：

- 同一分段（矿山/经销商/中资中文）可以有多套模板
- 只有「使用中」的一套会被生成器采用；其余作为备用
- 可以新建时直接勾选「设为该分段使用中」，也可以在编辑器里点「设为使用中」
- 使用中模板被停用时，该分段停止生成，不会偷偷回退到备用模板

## 定时自动获客（海关 → 邮箱 → 开发信 → 自动发送）

「定时任务」里内置了「海关自动获客」任务，默认关闭，启用后按设定频率自动跑：

1. 按 HS 编码（默认 `29309020`）+ 目的国 + 日期范围查易查云海关采购商
2. 用采购商的 `merchantId` 查企业详情，拿官网域名和公司邮箱
3. 按官网域名调易查云邮箱挖掘，只保留同域名、语法有效、MX 正常的联系人
4. 写入商机库（补域名、状态改 ready），生成开发信
5. 开启「自动发送」时，只对识别出的采购角色（procurement/purchasing/买手/compras/achats 等）自动通过并发送

安全边界：

- 自动发送仍逐条过五条红线：`TODO_`、退订、跨域名、每日 30 封/单域 30 封、模板变量
- 单次任务最多 5 家买家、最多发 5 封（可改）；发送时段、每日额度、邮件模板校验与手动发送完全一致
- 每家买家用 1 次易查云邮箱挖掘额度；任务会跳过已有邮件记录的商机，避免重复获客
- **必须先完成两件事**：在「海关数据」登录易查云；在「设置」配置发件人 + SMTP
  - 没登录易查云：任务记「跳过」
  - 没配 SMTP：任务仍会找商机/联系人和生成草稿，但不会发送
- 自动发送只针对识别出的采购角色；没识别出来的只保留联系人，交人工处理

配置入口：定时任务 → 海关自动获客 → 编辑，可改 HS、目的国、回溯月数、单次买家数、自动发送开关、单次最多发送。

## 快速开始

```bash
cd desktop
npm install
npm run dev          # Vite + Electron 热更新
npm start            # 构建后直接启动
npm test             # 91 条单测
npm run typecheck    # 主进程 + 渲染层类型检查
npm run dist         # Windows：NSIS -> release/商机运营台-0.3.0-setup.exe
npm run dist:mac     # macOS：DMG + ZIP（需在 macOS 上执行）
```

Windows PowerShell 把 `release/` 换成 `release\` 即可；其余命令一致。

首次启动数据库为空，可直接用「海关数据」导入，或到「设置 → 数据导入（可选）」选 `leads` 目录，再到「数据同步」扫描预览后导入；
或直接命令行迁移（会写入同一个数据库）：

```powershell
npm run build
.\node_modules\electron\dist\electron.exe . "--migrate=E:\日常办公\商机探索\leads"
```

## 数据放在哪

| 内容 | 位置 |
|---|---|
| SQLite（唯一事实来源） | Windows `%APPDATA%\商机运营台\data\leads.db`；macOS `~/Library/Application Support/商机运营台/data/leads.db`（WAL） |
| 日志（脱敏、按日轮转） | 同目录下 `data/logs/` |
| 日报 | 同目录下 `data/reports/report-YYYY-MM-DD.md` |
| 授权码 | safeStorage 系统安全存储密文（Windows DPAPI / macOS Keychain），只存引用 |
| 易查云账号密码 | 同上，safeStorage 密文入库；accessToken 只在内存里，过期自动重登 |

数据库**故意不放在 `leads/`**：那个目录常在网盘同步下，WAL 文件被同步会损坏。
`leads/*.csv` 是**可选**的批量导入格式，由「数据同步」页扫描后增量导入；桌面端只读 CSV，不写回。没有 CSV 也能手工新增商机/联系人并自动找邮箱。

## 五条红线（服务层强制，与 UI 无关）

`electron/services/policy.ts` 是纯函数，发送前会在主进程再跑一遍，改前端绕不过去：

1. `TODO_` 未填 → 不发
2. 邮箱在 `optouts` 或联系人失效 → 不发
3. 收件域名 ≠ 公司域名（或 `match≠exact`、公司无域名）→ 不发
4. 超过单日上限（30）或单域上限（30）→ 不发
5. 渲染后仍有未解析模板变量 / 公司名或称呼为空 → 不发

另有两条软提醒：不在发送时段、剩余额度 ≤ 3 封——只警告，手动发送确认后可继续。

## 目录

```
electron/
  main.ts         启动、单实例、托盘、截图/迁移/冒烟模式
  menu.ts         macOS 原生应用菜单（Windows 不启用）
  ipc.ts          全部 IPC handler（统一 ok/error 包装 + 来源校验）
  preload.ts      contextBridge 白名单
  db/             node:sqlite(WAL) + 迁移 + 默认模板/设置
  repos/          公司/联系人/模板/消息/收件箱/退信
  services/
    policy.ts     五条红线（纯函数）
    render.ts     变量词典、渲染、未解析检测
    sender.ts     预检 + 逐封发送 + 计数 + 日志
    imap.ts       连接测试 + 增量收信
    jobRunner.ts  定时器、misfire 跳过、失败 3 次暂停
    tasks.ts      send / report 两个任务处理器
    leadsScan.ts  只读扫描 + 差异预览
    leadsDoctor.ts 导入前检查（目录/CSV/待补邮箱/新鲜度）
    leadsSource.ts CSV 路径、指纹与 optout 解析
    classify.ts   reply/bounce/unsubscribe/auto（内置规则）
    emailFinder.ts 官网/联系页找邮箱 + DNS MX 校验
    contacts.ts   联系人新增/批量加入/编辑/停用
    yichayunLogin.ts 易查云账号密码登录（RSA 加密，纯 Node 可单测）
    tradeai.ts    易查云自动登录/续期 + 登录窗兜底 + 海关数据客户端
    customsImport.ts 采购商写入商机库 + 查询历史
    csvImport.ts  leads/*.csv → SQLite（幂等）
src/              9 个页面：概览 / 海关数据 / 商机库 / 待审队列 / 定时任务 / 数据同步 / 收件箱 / 模板 / 设置
tests/            91 条单测：红线、渲染、分类、迁移、队列生成、发送、调度、导入、仪表盘、平台适配、找邮箱、联系人、海关数据、自动获客
```

## 开发用的隐藏参数

```powershell
electron . --smoke                         # 只初始化数据库并打印统计后退出
electron . --screenshot=out.png --route=/queue --size=1440x900
electron . --migrate=<leads 目录>
electron . --check-mail                    # 用已保存的账号测 SMTP + IMAP，打印耗时/错误
electron . --send-test=you@company.com     # 用已保存 SMTP 发一封 [测试] 信（不占商机额度）
electron . --check-customs                 # 用已保存的易查云账号登录一次，打印登录方式/过期时间（不查数据）
$env:LEADSOPS_CUSTOMS_PASSWORD="密码"; electron . --set-customs-account=gltg001   # 保存账号并验证登录
```

环境变量：`LEADSOPS_DATA_DIR`、`LEADSOPS_DB`、`LEADSOPS_USER_DATA`、`LEADSOPS_LEADS_DIR`。

> 注意：在受限令牌/沙箱里跑 Electron 需要 `--no-sandbox`；正常安装包不要加这个参数。

## 已实现范围

- **P0**：SQLite 建模（WAL + 版本迁移）、真实 CSV 迁移（55 家 / 13,100 个 priority 1–2 联系人 / 24 封草稿）、设置页、SMTP/IMAP 连接测试、系统安全存储加密授权码
- **P1**：商机库（筛选/编辑/排除/新增/联系人）、模板（变量/预览/校验/测试信）、待审队列（平衡档自动通过 + 按当前模板重渲染）、手动发送（预检 + 进度 + 取消 + 日志）、收件箱（分类/关联/已读/退订）、系统通知与托盘未读
- **P2**：定时任务页（发送 / 日报）可视化编辑、启停与立即运行；执行历史；连续失败 3 次自动暂停并通知；错过执行点按 grace 记「跳过」不补发；单任务不重入；开机自启（Windows `--hidden`；macOS 登录项 `wasOpenedAtLogin` 隐藏启动）
- **海关数据（内置）**：保存一次易查云账号（safeStorage 加密）后自动登录、token 过期自动续期，登录窗只作扫码兜底；按 HS 编码 + 目的国 + 日期查中国出口采购商，支持分页、勾选导入、导入历史；不需要 Python/bsk/Chrome
- **P3-lite**：数据同步页（可选 CSV）——扫描 leads 目录、导入前差异预览、保留本地/CSV 覆盖两种冲突策略、增量导入（只增不覆盖）、导入前检查（目录/CSV/待补邮箱/新鲜度）
- **独立找邮箱**：官网/联系页抓取、mailto/实体编码解析、公开搜索（可选）、DNS MX 校验、候选评分、勾选入联系人；联系人可手工新增/编辑/停用
- **P4（部分）**：仪表盘下钻——按国家 / 买家性质、发送状态、退信率、失败原因、近 30 天趋势；点击状态跳队列，点击国家/性质看公司与邮件
- **P4**：Windows NSIS 安装包（per-user、桌面/开始菜单快捷方式、应用内开机自启、静默安装/卸载验证），卸载保留 `%APPDATA%` 数据并清理登录项；macOS DMG/ZIP + 原生菜单/菜单栏模板图标/登录项配置
- 桌面端不规划 Python 子进程；找邮箱与联系人维护都在 Node/Electron 内完成
