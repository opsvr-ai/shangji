<script setup lang="ts">
import { onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowRight,
  Check,
  Connection,
  Document,
  FolderOpened,
  InfoFilled,
  Message,
  OfficeBuilding,
  Promotion,
  Reading,
  Setting,
  Timer,
  WarningFilled,
} from '@element-plus/icons-vue'

const router = useRouter()
const route = useRoute()

const toc = [
  { id: 'setup', label: '开始前准备' },
  { id: 'quickstart', label: '最短上手路径' },
  { id: 'pages', label: '每个页面做什么' },
  { id: 'automation', label: '自动获客任务' },
  { id: 'safety', label: '红线与额度' },
  { id: 'faq', label: '常见问题' },
  { id: 'data', label: '数据与备份' },
  { id: 'glossary', label: '术语表' },
]

const setupItems = [
  {
    title: '易查云账号',
    body: '填一次账号密码，之后自动登录并自动续期。查询和邮箱挖掘会消耗平台额度。',
    action: '去填写',
    to: '/customs',
  },
  {
    title: '发件邮箱 + SMTP',
    body: '填 SMTP 主机、端口和授权码，并点「测试连接」。授权码不是网页登录密码。',
    action: '去配置',
    to: '/settings',
  },
  {
    title: '发件人信息与模板',
    body: '姓名、职位、公司、地址会进入开发信变量；先预览三套模板，确认没有 TODO_。',
    action: '检查模板',
    to: '/templates',
  },
]

const steps = [
  {
    title: '配好发件身份',
    body: '设置 → 发件人信息、SMTP、IMAP。SMTP 用来发信，IMAP 用来收回复；保存后先测试连接。',
    to: '/settings',
    action: '打开设置',
  },
  {
    title: '填好易查云账号',
    body: '海关数据 → 填易查云账号密码并保存。桌面端用它自动换取 token，过期自动重登；也可以改用登录窗口（微信扫码/验证码）。账号密码用系统安全存储加密放在本机，不写日志。',
    to: '/customs',
    action: '去填写',
  },
  {
    title: '查第一批采购商',
    body: 'HS 填 29309020，目的国可留空；开始、结束日期分别选择，结束不能早于开始。抓取数量第一次选 100 家即可。查询消耗平台额度，导入不消耗。',
    to: '/customs',
    action: '查海关数据',
  },
  {
    title: '补域名、找邮箱',
    body: '导入的商机会是「待补域名」。进商机详情补官网域名，再点找邮箱；也可以手动添加联系人。优先用精确匹配本域名的采购/买手/供应链联系人。',
    to: '/companies',
    action: '打开商机库',
  },
  {
    title: '生成并审核开发信',
    body: '概览或商机库生成开发信。平衡档下 P1 本域采购联系人自动通过，P2 进入待审队列；通过前逐条看预检，红线项必须处理。',
    to: '/queue',
    action: '去待审队列',
  },
  {
    title: '发送并收回复',
    body: '在待审队列点发送；每天最多 30 封、单域名最多 30 封。之后到收件箱同步，回复、退信、退订会自动归类，退订地址会进入全局拦截。',
    to: '/inbox',
    action: '打开收件箱',
  },
]

const pages = [
  {
    icon: OfficeBuilding,
    name: '概览',
    desc: '每天先看这一页：发了多少、待审多少、有没有回复和退信。',
    tip: '漏斗能看出卡在哪一步；发送前缺配置也会在这里提示。',
    to: '/',
  },
  {
    icon: Connection,
    name: '海关数据',
    desc: '按 HS 编码、目的国、日期范围查易查云采购商，勾选后导入商机库。',
    tip: '账号保存后自动登录、token 过期自动续期；查询消耗额度，导入不消耗。',
    to: '/customs',
  },
  {
    icon: OfficeBuilding,
    name: '商机库',
    desc: '管理采购商、官网域名、联系人和开发信状态。',
    tip: '先补域名再找邮箱；没有精确匹配的本域联系人，就不能发送。',
    to: '/companies',
  },
  {
    icon: Promotion,
    name: '待审队列',
    desc: '查看待审和已通过草稿，处理预检问题，批准并发送。',
    tip: 'P1 自动通过；P2 逐封确认。每日和单域上限会自动拦截。',
    to: '/queue',
  },
  {
    icon: Timer,
    name: '定时任务',
    desc: '工作日自动发信、每日日报，以及海关自动获客。',
    tip: '自动发送必须已配 SMTP；海关任务消耗邮箱挖掘额度，建议先用 1 家试跑。',
    to: '/schedules',
  },
  {
    icon: Message,
    name: '收件箱',
    desc: '同步回复、退信、退订和自动归类，处理客户回信。',
    tip: '退订会自动进入全局拦截；发送前也会再检查一次。',
    to: '/inbox',
  },
  {
    icon: Document,
    name: '模板',
    desc: '维护矿山、经销商、待核实三类开发信模板。',
    tip: '支持新建多套模板；只有「使用中」的一套会进入生成，改完先预览。',
    to: '/templates',
  },
  {
    icon: FolderOpened,
    name: '数据同步',
    desc: '从 CSV 批量补历史商机和联系人。',
    tip: '重复公司只更新指标，不会重复创建；先看模板列名。',
    to: '/data',
  },
  {
    icon: Setting,
    name: '设置',
    desc: '发件人、SMTP/IMAP、发送节奏、数据目录和迁移。',
    tip: '授权码只保存在本机，不进聊天、不进日志。',
    to: '/settings',
  },
]

const redlines = [
  { title: 'TODO_ 未填', body: '模板里的占位符没有替换，系统不会自动通过，也不会发送。' },
  { title: '模板变量未解析', body: '公司名、联系人、产品句等变量缺失时，发送会被拦截。' },
  { title: '退订 / 黑名单', body: '收件人退订或手动加入退订后，所有后续发送都会跳过。' },
  { title: '跨域名联系人', body: '收件邮箱域名必须和商机官网域名精确匹配，防止把信发到无关公司。' },
  { title: '每日 30 封 / 单域 30 封', body: '达到上限会阻塞；可在设置里查看和调整，但不建议盲目放大。' },
]

const faqs = [
  {
    q: '日期范围怎么选？为什么现在有两个日期框？',
    a: '开始、结束是两个独立选择器。先选开始，再选结束；结束日期不能早于开始日期。旁边的「近12个月」会同时重置两端，这是快捷按钮。',
  },
  {
    q: '海关查询没有结果怎么办？',
    a: '先确认 HS 编码是 6–10 位，再把日期放宽到 12–24 个月，目的国先留空。当前数据是中国出口口径；如果仍然没有，可能是该 HS 在该时间窗没有可查记录，换 HS 或换年份再试。',
  },
  {
    q: '易查云显示登录过期 / 自动登录失败？',
    a: '到海关数据页点「重新验证」；如果提示账号或密码不正确，点「更换账号」重新填一次（平台改过密码时最常见）。也可以点「窗口登录」用微信扫码/验证码登录。不要在聊天里发送账号、密码或验证码。',
  },
  {
    q: '商机有域名，但找不到邮箱？',
    a: '先确认域名是官网主域（不要带 https://、www 或具体页面路径）。再试「找邮箱」；如果仍为空，可以手动添加已知的采购邮箱。没有精确匹配本域名的联系人时，系统不会自动发送。',
  },
  {
    q: '为什么不能发送 / 发送失败？',
    a: '按顺序检查：SMTP 是否配置并测试通过；是否在发送时段；今日 30 封或单域 30 封是否已满；预检是否有红线；收件人是否退订。待审队列和失败记录里会给出具体原因。',
  },
  {
    q: '自动获客任务为什么没有发信？',
    a: '先看三个前提：易查云账号已保存（任务会自己登录）、SMTP 已配置、自动发送开关已开。其次看是否在发送时段、当日额度是否已满、是否识别出采购角色。任务只对识别为采购角色的 P1 联系人自动发送；没有采购角色的公司只保留联系人。',
  },
  {
    q: '邮件进垃圾箱怎么办？',
    a: '先让域名管理员配好 SPF、DKIM、DMARC，再检查正文是否有过多链接/图片、是否第一次就大量发送。新邮箱建议先小批量、只发真实相关客户，并持续看退信率。',
  },
  {
    q: '数据存在哪里？怎么备份？',
    a: 'Windows 默认在 %APPDATA%\\商机运营台\\data\\leads.db，日志在同目录 logs。备份时先退出应用，再复制整个 data 目录；不要在应用运行时用数据库工具直接改库。',
  },
  {
    q: '查询和邮箱挖掘会消耗什么额度？',
    a: '海关查询消耗易查云查询额度；「找邮箱」和自动获客里的邮箱挖掘消耗邮箱挖掘额度。把采购商导入商机库本身不消耗额度。额度不足时先在易查云侧确认套餐。',
  },
  {
    q: '升级或卸载会不会丢数据？',
    a: '安装器升级只替换程序，默认保留 %APPDATA% 下的数据；卸载默认也不删除数据。要彻底清空，退出应用后手动删除 data 目录。升级时会自动关闭运行中的旧版本。',
  },
  {
    q: '怎样暂停自动发送？',
    a: '到定时任务把「工作日自动发信」和「海关自动获客」的开关关掉即可；已经通过的草稿不会被自动清空。需要立刻停发时，先关闭应用或关闭发送任务。',
  },
]

const glossary = [
  { term: 'HS 编码', desc: '海关商品编码，用来定位产品品类。本工具默认 29309020。' },
  { term: '商机', desc: '一条采购商公司记录，包含国家、采购频次、金额、域名和联系人。' },
  { term: '精确匹配', desc: '联系人邮箱域名与商机官网域名完全一致，才允许进入发送。' },
  { term: 'P1 / P2', desc: 'P1 是识别出的采购/买手/供应链角色；P2 是其他本域联系人。平衡档只自动通过 P1。' },
  { term: '预检', desc: '发送前对退订、域名、模板变量、额度和时段的逐条检查。' },
  { term: '平衡档', desc: '当前自动化档位：P1 自动通过，P2 人工确认，保留全部五条红线。' },
  { term: 'MX', desc: '邮箱域名的收信服务器记录；没有 MX 的域名不会进入联系人。' },
  { term: '退订', desc: '收件人明确拒绝后续邮件；命中后全局拦截，不再发送。' },
  { term: 'SMTP / IMAP', desc: 'SMTP 负责发信，IMAP 负责同步收件箱；两者都需要邮箱授权码。' },
]

function go(path: string): void {
  void router.push(path)
}

function jump(id: string): void {
  document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

onMounted(() => {
  const section = String(route.query.section || '')
  if (section && toc.some((item) => item.id === section)) {
    window.setTimeout(() => jump(section), 80)
  }
})
</script>

<template>
  <div class="content-inner guide-page">
    <section class="guide-hero card">
      <div class="hero-copy">
        <div class="guide-kicker"><el-icon><Reading /></el-icon> 使用指南 · 新手先读这一页</div>
        <h1>从海关数据，到第一封开发信</h1>
        <p>
          商机运营台把「找客户、找邮箱、写开发信、发送、收回复」放在一条流水线上。
          第一次用，先按最短路径走通一单，再开自动任务。
        </p>
        <div class="hero-badges">
          <span class="hero-badge">平衡档 · P1 自动通过</span>
          <span class="hero-badge">每日 30 封上限</span>
          <span class="hero-badge">五条红线全程拦截</span>
        </div>
        <div class="hero-actions">
          <el-button type="primary" @click="jump('quickstart')">开始上手 <el-icon class="el-icon--right"><ArrowRight /></el-icon></el-button>
          <el-button @click="jump('automation')">看自动获客</el-button>
        </div>
      </div>
      <div class="hero-visual" aria-hidden="true">
        <div class="hero-node"><el-icon><Connection /></el-icon><span>海关采购商</span></div>
        <i />
        <div class="hero-node"><el-icon><OfficeBuilding /></el-icon><span>商机 + 联系人</span></div>
        <i />
        <div class="hero-node"><el-icon><Promotion /></el-icon><span>开发信 → 回复</span></div>
      </div>
    </section>

    <section id="setup" class="guide-section card">
      <div class="section-head">
        <span class="section-no">01</span>
        <div>
          <h2>开始前，准备这 3 样</h2>
          <p>少一样不影响找客户，但会影响能不能真正发出并收回邮件。</p>
        </div>
      </div>
      <div class="setup-grid">
        <article v-for="(item, index) in setupItems" :key="item.title" class="setup-card">
          <div class="setup-top"><span>{{ String(index + 1).padStart(2, '0') }}</span><el-icon><Check /></el-icon></div>
          <h3>{{ item.title }}</h3>
          <p>{{ item.body }}</p>
          <el-button link type="primary" @click="go(item.to)">{{ item.action }} →</el-button>
        </article>
      </div>
      <div class="guide-note">
        <el-icon><WarningFilled /></el-icon>
        <span>没有配置 SMTP 也能先找商机、找邮箱、生成草稿；但发送会被拦下，海关自动获客也只会生成草稿。</span>
      </div>
    </section>

    <div class="guide-layout">
      <main class="guide-main">
        <section id="quickstart" class="guide-section card">
          <div class="section-head">
            <span class="section-no">02</span>
            <div>
              <h2>最短上手路径</h2>
              <p>第一次建议只导入 5–10 家、先手动发 1–2 封，确认模板和送达都正常。</p>
            </div>
          </div>
          <ol class="quick-list">
            <li v-for="(step, index) in steps" :key="step.title" class="quick-step">
              <span class="quick-num">{{ index + 1 }}</span>
              <div class="quick-copy">
                <h3>{{ step.title }}</h3>
                <p>{{ step.body }}</p>
              </div>
              <el-button link type="primary" @click="go(step.to)">{{ step.action }} →</el-button>
            </li>
          </ol>
          <div class="guide-note ok">
            <el-icon><Check /></el-icon>
            <span>跑通标准：待审队列里有一封「已发送」，收件箱能同步到回复/退信，概览的漏斗不再停在「有可联系邮箱」。</span>
          </div>
        </section>

        <section id="pages" class="guide-section card">
          <div class="section-head">
            <span class="section-no">03</span>
            <div>
              <h2>每个页面做什么</h2>
              <p>左侧导航就是工作流顺序；第一次可以按这个顺序逐页看一遍。</p>
            </div>
          </div>
          <div class="page-grid">
            <button v-for="page in pages" :key="page.name" class="page-card" @click="go(page.to)">
              <span class="page-icon"><el-icon><component :is="page.icon" /></el-icon></span>
              <span class="page-copy">
                <strong>{{ page.name }}</strong>
                <em>{{ page.desc }}</em>
                <small>{{ page.tip }}</small>
              </span>
              <el-icon class="page-arrow"><ArrowRight /></el-icon>
            </button>
          </div>
        </section>

        <section id="automation" class="guide-section card">
          <div class="section-head">
            <span class="section-no">04</span>
            <div>
              <h2>海关自动获客任务</h2>
              <p>配置一次，之后按频率自动查海关 → 找官网 → 挖邮箱 → 生成开发信。</p>
            </div>
          </div>
          <div class="automation-flow">
            <span>查采购商</span><i>→</i><span>企业官网</span><i>→</i><span>同域邮箱</span><i>→</i><span>开发信</span><i>→</i><span>合规发送</span>
          </div>
          <div class="auto-grid">
            <article>
              <h3>它什么时候会发？</h3>
              <ul>
                <li>易查云账号已保存并自动登录，SMTP 已配置并通过测试</li>
                <li>在发送时段内，今日/单域额度未满</li>
                <li>识别出采购/买手/供应链角色（P1）</li>
                <li>模板变量干净、没有 TODO_、未退订、同域名</li>
              </ul>
            </article>
            <article>
              <h3>它不会做什么？</h3>
              <ul>
                <li>不会给没有官网/没有 MX 的公司硬造邮箱</li>
                <li>不会把信发到 HR、财务等非采购角色</li>
                <li>不会绕过五条红线或每日上限</li>
                <li>不会重复联系已有待审/已发记录的商机</li>
              </ul>
            </article>
          </div>
          <div class="guide-note">
            <el-icon><InfoFilled /></el-icon>
            <span>
              每家买家用 1 次邮箱挖掘额度。第一次建议：单次最多买家 1 家、单次最多发送 1 封、自动发送先关，观察结果后再开。
            </span>
          </div>
          <div class="guide-note ok">
            <el-icon><Check /></el-icon>
            <span>
              想一次配好：到定时任务点「一键启用流水线」。它会检查易查云、SMTP、IMAP 和模板；缺项会直接列出，补齐后才能启用。
            </span>
          </div>
          <div class="section-actions">
            <el-button type="primary" plain @click="go('/schedules')">去配置自动任务</el-button>
            <el-button link @click="go('/customs')">先填易查云账号</el-button>
          </div>
        </section>

        <section id="safety" class="guide-section card">
          <div class="section-head">
            <span class="section-no">05</span>
            <div>
              <h2>五条红线与发送额度</h2>
              <p>所有发送（手动和自动）都走同一套预检；不要为了多发绕过它。</p>
            </div>
          </div>
          <ol class="redline-list">
            <li v-for="(item, index) in redlines" :key="item.title">
              <span>{{ index + 1 }}</span>
              <div><strong>{{ item.title }}</strong><p>{{ item.body }}</p></div>
            </li>
          </ol>
          <div class="rule-strip">
            <div><strong>每日上限</strong><span>30 封</span></div>
            <div><strong>单域上限</strong><span>30 封</span></div>
            <div><strong>发送时段</strong><span>设置里配置</span></div>
            <div><strong>自动档位</strong><span>平衡档</span></div>
          </div>
          <p class="safety-foot">
            只发真实相关的 B2B 客户；不要购买名单、不要群发无关行业。退订和退信率是邮箱声誉的一部分，宁可少发，不要乱发。
          </p>
        </section>

        <section id="faq" class="guide-section card">
          <div class="section-head">
            <span class="section-no">06</span>
            <div>
              <h2>常见问题</h2>
              <p>先按这里的顺序排查；具体错误以页面提示和日志为准。</p>
            </div>
          </div>
          <el-collapse accordion class="faq-list">
            <el-collapse-item v-for="(item, index) in faqs" :key="item.q" :name="String(index)" :title="item.q">
              <p class="faq-answer">{{ item.a }}</p>
            </el-collapse-item>
          </el-collapse>
        </section>

        <section id="data" class="guide-section card">
          <div class="section-head">
            <span class="section-no">07</span>
            <div>
              <h2>数据、备份与升级</h2>
              <p>所有商机、联系人、草稿和发送记录都在本机 SQLite 里，不上传云端。</p>
            </div>
          </div>
          <div class="data-grid">
            <article>
              <h3>数据位置</h3>
              <code>%APPDATA%\商机运营台\data\leads.db</code>
              <p>日志在同目录 <code>logs</code>。易查云账号密码和邮箱授权码都用系统安全存储加密保存；token 只在内存里，不写数据库、不写日志。</p>
            </article>
            <article>
              <h3>备份</h3>
              <p>退出应用后，复制整个 <code>data</code> 目录即可。不要在应用运行时用数据库工具直接改库，避免 WAL 写入冲突。</p>
            </article>
            <article>
              <h3>升级 / 卸载</h3>
              <p>安装器会自动关闭运行中的旧版本，默认保留数据；卸载默认也不删数据。要彻底清空，退出应用后手动删除 <code>data</code> 目录。</p>
            </article>
          </div>
        </section>

        <section id="glossary" class="guide-section card">
          <div class="section-head">
            <span class="section-no">08</span>
            <div>
              <h2>术语表</h2>
              <p>看不懂页面上的词时，回到这里查。</p>
            </div>
          </div>
          <div class="glossary-grid">
            <div v-for="item in glossary" :key="item.term" class="glossary-item">
              <strong>{{ item.term }}</strong>
              <span>{{ item.desc }}</span>
            </div>
          </div>
        </section>

        <section class="guide-foot card">
          <div>
            <h3>还是卡住了？</h3>
            <p>
              先看页面上的具体报错和执行历史；需要反馈时，附上操作步骤、截图和日志目录里的相关日志。
              不要发送 SMTP 授权码、易查云账号密码或 token。
            </p>
          </div>
          <el-button type="primary" @click="go('/settings')">去检查设置</el-button>
        </section>
      </main>

      <aside class="guide-toc card">
        <div class="toc-title">本页目录</div>
        <button v-for="item in toc" :key="item.id" @click="jump(item.id)">{{ item.label }}</button>
        <div class="toc-foot">
          <el-icon><Reading /></el-icon>
          <span>建议先读 01–02，再回来查细节。</span>
        </div>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.guide-page {
  padding-bottom: 28px;
}
.guide-hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 24px;
  padding: 26px 28px;
  background:
    radial-gradient(120% 150% at 100% 0%, color-mix(in srgb, var(--brand) 10%, transparent), transparent 55%),
    var(--surface);
  overflow: hidden;
}
.guide-kicker {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--brand);
  font-weight: 600;
  letter-spacing: 0.02em;
}
.hero-copy h1 {
  margin: 10px 0 8px;
  font-size: 27px;
  line-height: 1.25;
  letter-spacing: -0.025em;
  color: var(--text);
}
.hero-copy p {
  margin: 0;
  max-width: 620px;
  color: var(--text-2);
  font-size: 13px;
  line-height: 1.7;
}
.hero-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 14px;
}
.hero-badge {
  font-size: 11px;
  color: var(--text-2);
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 999px;
  padding: 4px 9px;
}
.hero-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 18px;
}
.hero-visual {
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 7px;
  min-width: 0;
}
.hero-node {
  display: flex;
  align-items: center;
  gap: 9px;
  border: 1px solid var(--brand-line);
  background: var(--brand-soft);
  color: var(--text);
  border-radius: 10px;
  padding: 9px 12px;
  font-size: 12px;
  font-weight: 600;
}
.hero-node .el-icon {
  color: var(--brand);
  font-size: 15px;
}
.hero-visual > i {
  width: 1px;
  height: 12px;
  background: var(--brand-line);
  margin-left: 21px;
}
.guide-section {
  margin-top: 14px;
  padding: 22px 24px;
  scroll-margin-top: 14px;
}
.section-head {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  margin-bottom: 18px;
}
.section-no {
  flex: none;
  font-family: var(--mono);
  font-size: 11px;
  color: var(--brand);
  background: var(--brand-soft);
  border: 1px solid var(--brand-line);
  border-radius: 6px;
  padding: 3px 6px;
  margin-top: 2px;
}
.section-head h2 {
  margin: 0;
  font-size: 17px;
  letter-spacing: -0.015em;
}
.section-head p {
  margin: 4px 0 0;
  color: var(--text-3);
  font-size: 12px;
  line-height: 1.55;
}
.setup-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.setup-card {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 14px;
  background: var(--surface-2);
  min-width: 0;
}
.setup-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  color: var(--text-3);
  font-family: var(--mono);
  font-size: 11px;
}
.setup-top .el-icon {
  color: var(--brand);
}
.setup-card h3 {
  margin: 9px 0 5px;
  font-size: 13px;
}
.setup-card p {
  margin: 0 0 8px;
  color: var(--text-2);
  font-size: 11.5px;
  line-height: 1.65;
}
.guide-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 14px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--warn-bg);
  border: 1px solid var(--warn-line);
  color: var(--text-2);
  font-size: 11.5px;
  line-height: 1.6;
}
.guide-note .el-icon {
  color: var(--warn);
  margin-top: 2px;
  flex: none;
}
.guide-note.ok {
  background: var(--brand-soft);
  border-color: var(--brand-line);
}
.guide-note.ok .el-icon {
  color: var(--brand);
}
.guide-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 218px;
  gap: 14px;
  align-items: start;
  margin-top: 14px;
}
.guide-main {
  min-width: 0;
}
.guide-main .guide-section {
  margin-top: 0;
  margin-bottom: 14px;
}
.quick-list {
  list-style: none;
  padding: 0;
  margin: 0;
  border-top: 1px solid var(--line);
}
.quick-step {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) auto;
  gap: 12px;
  align-items: start;
  padding: 14px 0;
  border-bottom: 1px solid var(--line);
}
.quick-num {
  width: 24px;
  height: 24px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--brand);
  color: #fff;
  font-size: 11px;
  font-weight: 600;
  margin-top: 1px;
}
.quick-copy h3 {
  margin: 0;
  font-size: 13px;
}
.quick-copy p {
  margin: 5px 0 0;
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.7;
}
.quick-step > .el-button {
  margin-top: 2px;
}
.page-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 9px;
}
.page-card {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  min-width: 0;
  text-align: left;
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 12px;
  color: var(--text);
  font: inherit;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}
.page-card:hover {
  border-color: var(--brand-line);
  background: var(--brand-soft);
}
.page-icon {
  width: 27px;
  height: 27px;
  flex: none;
  display: grid;
  place-items: center;
  border-radius: 8px;
  color: var(--brand);
  background: var(--brand-soft);
}
.page-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}
.page-copy strong {
  font-size: 12.5px;
}
.page-copy em {
  font-style: normal;
  color: var(--text-2);
  font-size: 11.5px;
  line-height: 1.5;
}
.page-copy small {
  color: var(--text-3);
  font-size: 10.8px;
  line-height: 1.5;
}
.page-arrow {
  margin-left: auto;
  color: var(--text-3);
  flex: none;
  margin-top: 5px;
}
.automation-flow {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 7px;
  padding: 10px 12px;
  border: 1px dashed var(--brand-line);
  border-radius: 9px;
  background: var(--brand-soft);
  font-size: 11.5px;
  color: var(--brand);
  font-weight: 600;
}
.automation-flow i {
  font-style: normal;
  color: var(--text-3);
  font-weight: 400;
}
.auto-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  margin-top: 14px;
}
.auto-grid article {
  border: 1px solid var(--line);
  border-radius: 9px;
  padding: 12px 14px;
  background: var(--surface-2);
}
.auto-grid h3 {
  margin: 0 0 6px;
  font-size: 12.5px;
}
.auto-grid ul {
  margin: 0;
  padding-left: 16px;
  color: var(--text-2);
  font-size: 11.5px;
  line-height: 1.8;
}
.section-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
}
.redline-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 8px;
}
.redline-list li {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 10px 12px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface-2);
}
.redline-list li > span {
  flex: none;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--danger-bg);
  color: var(--danger);
  display: grid;
  place-items: center;
  font-size: 10px;
  font-weight: 700;
}
.redline-list strong {
  font-size: 12px;
}
.redline-list p {
  margin: 2px 0 0;
  color: var(--text-2);
  font-size: 11.5px;
  line-height: 1.6;
}
.rule-strip {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-top: 12px;
}
.rule-strip div {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 9px 11px;
  border-radius: 8px;
  background: var(--brand-soft);
  border: 1px solid var(--brand-line);
}
.rule-strip strong {
  font-size: 10.5px;
  color: var(--text-3);
  font-weight: 500;
}
.rule-strip span {
  font-size: 12px;
  font-weight: 600;
}
.safety-foot {
  margin: 12px 0 0;
  color: var(--text-2);
  font-size: 11.5px;
  line-height: 1.7;
}
.faq-list {
  border-top: 1px solid var(--line);
  --el-collapse-header-height: 42px;
}
.faq-list :deep(.el-collapse-item__header) {
  font-size: 12.5px;
  font-weight: 600;
}
.faq-answer {
  margin: 0;
  padding: 2px 0 8px;
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.8;
  white-space: pre-line;
}
.data-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.data-grid article {
  border: 1px solid var(--line);
  border-radius: 9px;
  padding: 12px 14px;
  background: var(--surface-2);
  min-width: 0;
}
.data-grid h3 {
  margin: 0 0 6px;
  font-size: 12.5px;
}
.data-grid p {
  margin: 0;
  color: var(--text-2);
  font-size: 11.5px;
  line-height: 1.7;
}
.data-grid code,
.guide-foot code {
  display: inline-block;
  max-width: 100%;
  font-family: var(--mono);
  font-size: 10.5px;
  color: var(--brand);
  background: var(--brand-soft);
  border: 1px solid var(--brand-line);
  border-radius: 4px;
  padding: 1px 5px;
  word-break: break-all;
  margin-bottom: 5px;
}
.glossary-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 7px 18px;
}
.glossary-item {
  display: flex;
  gap: 9px;
  align-items: baseline;
  padding: 7px 0;
  border-bottom: 1px dashed var(--line);
  font-size: 11.5px;
  line-height: 1.6;
}
.glossary-item strong {
  flex: 0 0 88px;
  font-size: 11.5px;
  color: var(--text);
}
.glossary-item span {
  color: var(--text-2);
}
.guide-foot {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px 20px;
}
.guide-foot h3 {
  margin: 0 0 3px;
  font-size: 13px;
}
.guide-foot p {
  margin: 0;
  color: var(--text-2);
  font-size: 11.5px;
  line-height: 1.65;
}
.guide-foot > div {
  flex: 1;
  min-width: 0;
}
.guide-foot .el-button {
  flex: none;
}
.guide-toc {
  position: sticky;
  top: 14px;
  padding: 12px;
}
.toc-title {
  font-size: 11px;
  color: var(--text-3);
  letter-spacing: 0.08em;
  padding: 4px 8px 8px;
}
.guide-toc button {
  display: block;
  width: 100%;
  text-align: left;
  border: 0;
  background: transparent;
  color: var(--text-2);
  font: inherit;
  font-size: 12px;
  padding: 7px 8px;
  border-radius: 6px;
  cursor: pointer;
}
.guide-toc button:hover {
  background: var(--brand-soft);
  color: var(--brand);
}
.toc-foot {
  display: flex;
  gap: 6px;
  align-items: flex-start;
  border-top: 1px solid var(--line);
  margin-top: 8px;
  padding: 10px 8px 2px;
  color: var(--text-3);
  font-size: 10.5px;
  line-height: 1.5;
}
.toc-foot .el-icon {
  color: var(--brand);
  margin-top: 2px;
  flex: none;
}
@media (max-width: 1320px) {
  .page-grid,
  .data-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
@media (max-width: 1240px) {
  .guide-layout {
    grid-template-columns: 1fr;
  }
  .guide-toc {
    display: none;
  }
}
@media (max-width: 1100px) {
  .guide-hero {
    grid-template-columns: 1fr;
  }
  .hero-visual {
    flex-direction: row;
    align-items: center;
    flex-wrap: wrap;
  }
  .hero-visual > i {
    width: 12px;
    height: 1px;
    margin-left: 0;
  }
  .setup-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .page-grid,
  .data-grid,
  .glossary-grid {
    grid-template-columns: 1fr;
  }
  .rule-strip {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
