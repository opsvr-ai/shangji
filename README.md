# 商机运营台 · Shangji Lead Ops

黄原酸酯（PAX / SIBX / SIPX / SBX）海外买家开发的 Windows / macOS 桌面端。
一条应用内链路走完：**易查云海关数据 → 商机库 → 找官网邮箱 → 开发信 → 审核 → 发送 → 收回复**，
不依赖 Python、浏览器扩展或外部脚本。

![海关数据](docs/screenshots/customs.png)

## 核心能力

- **海关数据**：保存一次易查云账号密码，之后每次启动/查询都自动换取 accessToken，过期自动重登；
  按 HS 编码 + 目的国 + 日期范围查中国出口采购商，勾选导入商机库
- **商机与联系人**：筛选、补官网、找邮箱（官网/联系页抓取 + DNS MX 校验）、P1/P2 优先级、停用与退订
- **开发信**：三套模板（矿山 / 经销商 / 中资中文）多版本，变量校验、样例预览、按模板重渲染
- **审核与发送**：平衡档自动通过 P1，P2 人工待审；五条红线 + 每日/单域 30 封 + 发送时段，服务层强制
- **收信**：IMAP 轮询、回复/退信/退订自动分类、退订进全局拦截、桌面通知与托盘未读
- **自动化**：定时任务（自动发信 / 日报 / 海关自动获客），一键启用流水线，失败 3 次自动暂停
- **仪表盘**：漏斗、健康度、国家/买家性质聚合、30 天趋势、下钻
- **数据**：SQLite（WAL）单一事实来源，可选导入 `leads/*.csv`

## 目录

```
desktop/          Electron 主进程 + Vue 3 渲染层（TypeScript）
  electron/       主进程：IPC、SQLite、海关客户端、发信/收信、定时任务
  src/            Vue 3 页面与组件
  tests/          Vitest 单测
docs/             设计文档与界面截图
```

## 快速开始

```bash
cd desktop
npm install
npm run dev          # Vite + Electron 热更新
npm start            # 构建后直接启动
npm test             # 单测
npm run typecheck    # 主进程 + 渲染层类型检查
npm run dist         # Windows NSIS 安装包 -> desktop/release/
```

首次启动数据库为空，可在「海关数据」查一批采购商导入，或从「数据同步」导入既有 `leads` 目录。

## 易查云账号与隐私

- 账号密码用系统安全存储加密（Windows DPAPI / macOS Keychain）保存在本机设置里，
  只用来向易查云换取 accessToken；token 只在内存，不写数据库、不写日志
- 「退出登录」只关闭自动登录并清会话，账号仍保留；「忘记账号」才删除
- 本仓库**不包含**任何客户线索、邮箱名单、平台账号或授权码；`leads/`、`*.xlsx` 已在 `.gitignore` 中排除

## 文档

- [桌面端使用说明](desktop/README.md)
- [设计文档](docs/desktop-design.md)

## 许可

内部使用；未经授权不得分发或商用。
