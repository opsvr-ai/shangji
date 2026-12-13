<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { ArrowRight, Promotion, Refresh, TrendCharts } from '@element-plus/icons-vue'
import dayjs from 'dayjs'
import { api, errorText, unwrap } from '@/api'
import type {
  DashboardBreakdownRow,
  DashboardDrill,
  DashboardSendStatus,
  DashboardStats,
  DrillDimension,
} from '@shared/types'
import StatCard from '@/components/StatCard.vue'
import StatusPill from '@/components/StatusPill.vue'
import TrendChart from '@/components/TrendChart.vue'
import { useAppStore } from '@/stores/app'

type StatusKey = keyof DashboardSendStatus

const stats = ref<DashboardStats | null>(null)
const loading = ref(false)
const WELCOME_KEY = 'leadops.help.welcome.v1'
const showWelcome = ref(false)
const router = useRouter()
const store = useAppStore()

const drillOpen = ref(false)
const drill = ref<DashboardDrill | null>(null)
const drillLoading = ref(false)

const statusMeta: { key: StatusKey; label: string; tone: string }[] = [
  { key: 'sent', label: '已发送', tone: 'ok' },
  { key: 'pending', label: '待审', tone: 'warn' },
  { key: 'approved', label: '已通过', tone: 'info' },
  { key: 'failed', label: '失败', tone: 'danger' },
  { key: 'skipped', label: '已跳过', tone: 'muted' },
  { key: 'sending', label: '发送中', tone: 'info' },
]

const setupIssues = computed(() => {
  const info = store.info
  if (!info) return []
  const issues: string[] = []
  if (!info.senderConfigured) issues.push('发件人信息未填全')
  if (!info.smtpConfigured) issues.push('SMTP 未配置')
  if (!info.imapConfigured) issues.push('IMAP 未配置')
  return issues
})

const pct = computed(() => {
  const value = stats.value
  if (!value) return 0
  return Math.min(100, Math.round((value.sentToday / Math.max(1, value.dailyLimit)) * 100))
})
const ring = computed(() => {
  const radius = 52
  const circumference = 2 * Math.PI * radius
  return { circumference, offset: circumference * (1 - pct.value / 100) }
})
const funnelMax = computed(() => Math.max(1, stats.value?.funnel?.[0]?.value ?? 1))

const statusRows = computed(() => {
  const value = stats.value
  if (!value) return []
  const total = statusMeta.reduce((sum, item) => sum + value.sendStatus[item.key], 0)
  return statusMeta.map((item) => ({
    ...item,
    count: value.sendStatus[item.key],
    pct: total ? Math.round((value.sendStatus[item.key] / total) * 100) : 0,
  }))
})
const statusTotal = computed(() => statusRows.value.reduce((sum, item) => sum + item.count, 0))
const statusSegments = computed(() => statusRows.value.filter((item) => item.count > 0))

const drillTitle = computed(() => {
  if (!drill.value) return '下钻'
  return `${drill.value.key} · ${drill.value.dimension === 'country' ? '按国家' : '按性质'}`
})

async function load(): Promise<void> {
  loading.value = true
  try {
    stats.value = await unwrap(api.dashboard.stats())
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    loading.value = false
  }
}

async function generate(): Promise<void> {
  try {
    const result = await unwrap(api.messages.generate())
    await load()
    ElMessage.success(`生成 ${result.created} 封：自动通过 ${result.autoApproved}，待审 ${result.pending}`)
    if (result.created) router.push('/queue')
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function sync(): Promise<void> {
  try {
    await store.syncNow()
    await load()
    ElMessage.success('收件箱已同步')
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function openDrill(dimension: DrillDimension, key: string): Promise<void> {
  drillOpen.value = true
  drill.value = null
  drillLoading.value = true
  try {
    drill.value = await unwrap(api.dashboard.drill({ dimension, key }))
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    drillLoading.value = false
  }
}

function goQueue(status: string): void {
  void router.push({ path: '/queue', query: { status } })
}

function goInbox(category: string): void {
  void router.push({ path: '/inbox', query: { category } })
}

function goCompany(name: string): void {
  void router.push({ path: '/companies', query: { q: name } })
}

function ago(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const minutes = Math.round(diff / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  return `${Math.round(hours / 24)} 天前`
}

function rateTone(value: number): string {
  if (value >= 5) return 'danger'
  if (value >= 2) return 'warn'
  return 'muted'
}

function rateLabel(row: DashboardBreakdownRow): string {
  return row.sent ? `${row.bounceRate}%` : '—'
}

function readWelcome(): boolean {
  try {
    return localStorage.getItem(WELCOME_KEY) !== '1'
  } catch {
    return true
  }
}

function dismissWelcome(): void {
  showWelcome.value = false
  try {
    localStorage.setItem(WELCOME_KEY, '1')
  } catch {
    /* 本地存储不可用时只隐藏本次 */
  }
}

onMounted(() => {
  showWelcome.value = readWelcome()
  void load()
})
</script>

<template>
  <div v-loading="loading" class="content-inner">
    <section v-if="showWelcome" class="welcome-card card">
      <div class="welcome-head">
        <div class="welcome-copy">
          <span class="welcome-kicker">第一次使用 · 约 3 分钟</span>
          <h2>先走通最短路径：配发件 → 填易查云账号 → 查一批采购商</h2>
          <p>不用先研究所有功能。完成这三步，就能在待审队列发出第一封开发信。</p>
        </div>
        <button class="welcome-close" @click="dismissWelcome">我知道了</button>
      </div>
      <div class="welcome-steps">
        <button type="button" @click="router.push('/settings')">
          <b>1</b>
          <span>配置发件邮箱<em>SMTP 授权码 + 测试连接</em></span>
        </button>
        <button type="button" @click="router.push('/customs')">
          <b>2</b>
          <span>填易查云账号<em>保存一次，之后自动登录</em></span>
        </button>
        <button type="button" @click="router.push('/customs')">
          <b>3</b>
          <span>查一批采购商<em>HS 29309020，先导入 5–10 家</em></span>
        </button>
      </div>
      <div class="welcome-actions">
        <el-button type="primary" size="small" @click="router.push('/guide')">打开完整使用指南</el-button>
        <span>使用中随时点右上角 ? 或左侧「使用指南」</span>
      </div>
    </section>

    <div v-if="setupIssues.length" class="card setup-banner">
      <div class="card-body">
        <span class="pill warn"><span class="dot" />发送前还差 {{ setupIssues.length }} 项</span>
        <span class="tiny muted">{{ setupIssues.join(' · ') }}</span>
        <span style="flex: 1" />
        <el-button size="small" type="primary" @click="router.push('/settings')">去设置</el-button>
      </div>
    </div>

    <div v-if="stats" class="stat-grid">
      <StatCard
        label="商机总数"
        :value="stats.companies"
        :foot="`有域名 ${stats.companiesWithDomain} · 已排除 ${stats.companiesExcluded}`"
      />
      <StatCard
        label="可联系邮箱"
        :value="stats.contacts"
        :foot="`priority 1：${stats.priority1} 个联系人`"
      />
      <StatCard
        label="今日已发"
        :value="`${stats.sentToday} / ${stats.dailyLimit}`"
        :foot="`剩余 ${Math.max(0, stats.dailyLimit - stats.sentToday)} 封额度`"
        :bar="pct"
      />
      <StatCard
        label="未读回复"
        :value="stats.unread"
        :foot="`累计回复 ${stats.replies} · 退信 ${stats.bounces}`"
      />
    </div>

    <section v-if="stats" class="card health-card">
      <div class="health-grid">
        <button class="health-item" @click="goQueue('sent')">
          <span class="health-label">近 30 天发送</span>
          <strong>{{ stats.health.sent30 }}</strong>
          <em class="tiny muted">累计 {{ stats.sentTotal }} 封</em>
        </button>
        <button class="health-item" @click="goInbox('reply')">
          <span class="health-label">回复率</span>
          <strong>{{ stats.health.replyRate }}%</strong>
          <em class="tiny muted">{{ stats.health.replies30 }} 封回复</em>
        </button>
        <button class="health-item" @click="goInbox('bounce')">
          <span class="health-label">退信率</span>
          <strong :style="{ color: stats.health.bounceRate >= 5 ? 'var(--danger)' : undefined }">
            {{ stats.health.bounceRate }}%
          </strong>
          <em class="tiny muted">{{ stats.health.bounces30 }} 封退信</em>
        </button>
        <button class="health-item" @click="goQueue('failed')">
          <span class="health-label">失败（30 天）</span>
          <strong :style="{ color: stats.health.failed30 ? 'var(--danger)' : undefined }">{{ stats.health.failed30 }}</strong>
          <em class="tiny muted">去失败队列</em>
        </button>
        <button class="health-item" @click="goQueue('pending')">
          <span class="health-label">待审 / 已通过</span>
          <strong>{{ stats.pendingReview }} / {{ stats.approvedQueue }}</strong>
          <em class="tiny muted">去队列处理</em>
        </button>
      </div>
    </section>

    <div v-if="stats" class="grid grid-12" style="margin-top: 14px">
      <section class="card col-7">
        <div class="card-head">
          <span class="card-title">商机漏斗</span>
          <span class="card-sub">从海关数据到回复</span>
          <span class="spacer" />
          <span class="tiny muted">{{ stats.optouts }} 个退订</span>
        </div>
        <div class="card-body">
          <div class="funnel">
            <div
              v-for="(row, index) in stats.funnel"
              :key="row.label"
              class="funnel-row"
              :class="{ late: index >= 3 }"
            >
              <span class="funnel-label">{{ row.label }}</span>
              <div class="funnel-track">
                <div class="funnel-bar" :style="{ width: row.value === 0 ? '0' : `${Math.max(4, (row.value / funnelMax) * 100)}%` }" />
              </div>
              <span class="funnel-value">{{ row.value }}</span>
            </div>
          </div>
          <div class="funnel-foot">
            <div class="conv">
              <span>域名覆盖</span>
              <strong>{{ stats.funnel[1]?.value ? Math.round(((stats.funnel[1]?.value || 0) / (stats.funnel[0]?.value || 1)) * 100) : 0 }}%</strong>
            </div>
            <div class="conv">
              <span>邮箱覆盖</span>
              <strong>{{ stats.funnel[2]?.value ? Math.round(((stats.funnel[2]?.value || 0) / (stats.funnel[1]?.value || 1)) * 100) : 0 }}%</strong>
            </div>
            <div class="conv">
              <span>发送覆盖</span>
              <strong>{{ stats.funnel[3]?.value ? Math.round(((stats.funnel[3]?.value || 0) / (stats.funnel[2]?.value || 1)) * 100) : 0 }}%</strong>
            </div>
            <div class="conv">
              <span>回复率</span>
              <strong>{{ stats.funnel[4]?.value ? Math.round(((stats.funnel[4]?.value || 0) / (stats.funnel[3]?.value || 1)) * 100) : 0 }}%</strong>
            </div>
          </div>
        </div>
      </section>

      <section class="card col-5">
        <div class="card-head">
          <span class="card-title">今日发送</span>
          <span class="spacer" />
          <span class="pill" :class="pct >= 100 ? 'danger' : pct >= 80 ? 'warn' : 'ok'">
            <span class="dot" />{{ pct }}%
          </span>
        </div>
        <div class="card-body">
          <div class="quota">
            <div class="quota-ring">
              <svg viewBox="0 0 120 120" class="ring-svg">
                <circle class="ring-track" cx="60" cy="60" r="52" />
                <circle
                  class="ring-arc"
                  cx="60"
                  cy="60"
                  r="52"
                  :stroke-dasharray="ring.circumference"
                  :stroke-dashoffset="ring.offset"
                />
              </svg>
              <div class="ring-value">
                <strong>{{ stats.sentToday }}</strong>
                <span>/ {{ stats.dailyLimit }} 封</span>
              </div>
            </div>
            <div class="quota-meta">
              <div class="line">剩余 <strong>{{ Math.max(0, stats.dailyLimit - stats.sentToday) }}</strong> 封</div>
              <div class="line">待审 <strong>{{ stats.pendingReview }}</strong> 封</div>
              <div class="line">已通过待发 <strong>{{ stats.approvedQueue }}</strong> 封</div>
              <div class="line tiny muted">近 30 天失败 {{ stats.health.failed30 }} 封</div>
            </div>
          </div>
        </div>
      </section>

      <section class="card col-7">
        <div class="card-head">
          <span class="card-title">按国家</span>
          <span class="card-sub">点一行看公司与邮件</span>
          <span class="spacer" />
          <span class="tiny muted">{{ stats.countries.length }} 个国家</span>
        </div>
        <div class="card-body flush">
          <el-table
            :data="stats.countries.slice(0, 10)"
            size="small"
            style="width: 100%"
            class="drill-table"
            @row-click="(row: DashboardBreakdownRow) => openDrill('country', row.key)"
          >
            <el-table-column label="国家" min-width="110">
              <template #default="{ row }">
                <span class="drill-key">{{ row.key }}</span>
                <span class="tiny muted"> · {{ row.contacts }} 联系人</span>
              </template>
            </el-table-column>
            <el-table-column label="商机" width="66" align="right">
              <template #default="{ row }"><span class="num">{{ row.companies }}</span></template>
            </el-table-column>
            <el-table-column label="已发" width="62" align="right">
              <template #default="{ row }"><span class="num">{{ row.sent }}</span></template>
            </el-table-column>
            <el-table-column label="回复" width="62" align="right">
              <template #default="{ row }"><span class="num">{{ row.replies }}</span></template>
            </el-table-column>
            <el-table-column label="退信率" width="86" align="right">
              <template #default="{ row }">
                <span class="pill" :class="rateTone(row.bounceRate)"><span class="dot" />{{ rateLabel(row) }}</span>
              </template>
            </el-table-column>
            <template #empty>
              <div class="tiny muted" style="padding: 18px">还没有国家数据。</div>
            </template>
          </el-table>
        </div>
      </section>

      <section class="card col-5">
        <div class="card-head">
          <span class="card-title">按买家性质</span>
          <span class="spacer" />
          <span class="tiny muted">{{ stats.natures.length }} 类</span>
        </div>
        <div class="card-body flush">
          <el-table
            :data="stats.natures.slice(0, 8)"
            size="small"
            style="width: 100%"
            class="drill-table"
            @row-click="(row: DashboardBreakdownRow) => openDrill('nature', row.key)"
          >
            <el-table-column label="性质" min-width="120" show-overflow-tooltip>
              <template #default="{ row }"><span class="drill-key">{{ row.key }}</span></template>
            </el-table-column>
            <el-table-column label="商机" width="62" align="right">
              <template #default="{ row }"><span class="num">{{ row.companies }}</span></template>
            </el-table-column>
            <el-table-column label="已发" width="58" align="right">
              <template #default="{ row }"><span class="num">{{ row.sent }}</span></template>
            </el-table-column>
            <el-table-column label="退信率" width="84" align="right">
              <template #default="{ row }">
                <span class="pill" :class="rateTone(row.bounceRate)"><span class="dot" />{{ rateLabel(row) }}</span>
              </template>
            </el-table-column>
            <template #empty>
              <div class="tiny muted" style="padding: 18px">还没有性质数据。</div>
            </template>
          </el-table>
        </div>
      </section>

      <section class="card col-7">
        <div class="card-head">
          <span class="card-title">近 30 天趋势</span>
          <span class="card-sub">发送 / 回复 / 退信 / 失败</span>
          <span class="spacer" />
          <span class="tiny muted">按本地时区</span>
        </div>
        <div class="card-body">
          <TrendChart :points="stats.trend" />
        </div>
      </section>

      <div class="col-5" style="display: flex; flex-direction: column; gap: 14px">
        <section class="card">
          <div class="card-head">
            <span class="card-title">发送状态</span>
            <span class="spacer" />
            <span class="tiny muted">{{ statusTotal }} 封</span>
          </div>
          <div class="card-body">
            <div v-if="statusTotal" class="status-bar">
              <button
                v-for="seg in statusSegments"
                :key="seg.key"
                class="status-seg"
                :class="`seg-${seg.tone}`"
                :style="{ flexGrow: seg.count, minWidth: '6px' }"
                :title="`${seg.label} ${seg.count} 封`"
                @click="goQueue(seg.key)"
              />
            </div>
            <div v-else class="tiny muted">还没有生成待审草稿。</div>
            <div class="status-list">
              <button v-for="row in statusRows" :key="row.key" class="status-row" @click="goQueue(row.key)">
                <span class="pill" :class="row.tone"><span class="dot" />{{ row.label }}</span>
                <span class="num">{{ row.count }}</span>
                <span class="tiny muted">{{ row.pct }}%</span>
              </button>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <span class="card-title">失败原因</span>
            <span class="spacer" />
            <el-button link type="primary" @click="goQueue('failed')">失败队列</el-button>
          </div>
          <div class="card-body">
            <div v-if="!stats.failures.length" class="tiny muted">没有失败记录。</div>
            <div v-for="failure in stats.failures" :key="failure.code" class="failure-row">
              <span class="mono">{{ failure.code }}</span>
              <strong class="num">{{ failure.count }}</strong>
            </div>
          </div>
        </section>
      </div>

      <section class="card col-7">
        <div class="card-head">
          <span class="card-title">最近回复</span>
          <span class="spacer" />
          <el-button link type="primary" @click="goInbox('reply')">
            全部 <el-icon class="el-icon--right"><ArrowRight /></el-icon>
          </el-button>
        </div>
        <div class="row-list">
          <div
            v-for="item in stats.recentInbound.slice(0, 5)"
            :key="item.id"
            class="row-item clickable"
            @click="goInbox(item.category)"
          >
            <div class="row-main">
              <div class="row-title">{{ item.subject || '(无主题)' }}</div>
              <div class="row-sub">
                {{ item.companyName || item.fromName || item.fromEmail }} · {{ ago(item.receivedAt) }}
              </div>
            </div>
            <div class="row-end">
              <StatusPill kind="inbound" :value="item.category" />
            </div>
          </div>
          <div v-if="!stats.recentInbound.length" class="row-item">
            <div class="row-main"><div class="row-sub">暂无往来邮件，发送后会出现在这里</div></div>
          </div>
        </div>
      </section>

      <section class="card col-5">
        <div class="card-head"><span class="card-title">下一步</span></div>
        <div class="card-body" style="display: flex; flex-direction: column; gap: 8px">
          <el-button type="primary" :icon="Promotion" @click="router.push('/queue')">
            去待审队列（{{ stats.pendingReview }} 封待审）
          </el-button>
          <el-button :icon="TrendCharts" @click="generate">生成待审队列</el-button>
          <el-button :icon="Refresh" @click="sync">同步收件箱</el-button>
        </div>
      </section>
    </div>

    <div v-if="!stats && !loading" class="card" style="margin-top: 14px">
      <div class="empty">
        <div class="empty-title">还没有数据</div>
        <div class="empty-text">先到「设置」完成发件人与邮箱配置，再到「商机库」新增商机（或从 CSV 批量导入）。</div>
      </div>
    </div>

    <el-drawer v-model="drillOpen" :title="drillTitle" size="760px">
      <div v-loading="drillLoading">
        <template v-if="drill">
          <div class="drill-stats">
            <div><span class="tiny muted">商机</span><strong>{{ drill.totals.companies }}</strong></div>
            <div><span class="tiny muted">已发</span><strong>{{ drill.totals.sent }}</strong></div>
            <div><span class="tiny muted">回复</span><strong>{{ drill.totals.replies }}</strong></div>
            <div><span class="tiny muted">回复率</span><strong>{{ drill.totals.replyRate }}%</strong></div>
            <div><span class="tiny muted">退信率</span><strong>{{ drill.totals.bounceRate }}%</strong></div>
          </div>

          <div class="section-title" style="margin-top: 18px">公司（{{ drill.companies.length }}）</div>
          <el-table
            :data="drill.companies"
            size="small"
            style="width: 100%"
            @row-click="(row: { name: string }) => goCompany(row.name)"
          >
            <el-table-column label="公司" min-width="200">
              <template #default="{ row }">
                <div>{{ row.name }}</div>
                <div class="tiny muted">{{ row.country }} · {{ row.nature }}</div>
              </template>
            </el-table-column>
            <el-table-column label="联系人" width="70" align="right">
              <template #default="{ row }"><span class="num">{{ row.contacts }}</span></template>
            </el-table-column>
            <el-table-column label="已发" width="60" align="right">
              <template #default="{ row }"><span class="num">{{ row.sent }}</span></template>
            </el-table-column>
            <el-table-column label="回复" width="60" align="right">
              <template #default="{ row }"><span class="num">{{ row.replies }}</span></template>
            </el-table-column>
            <el-table-column label="最近发送" width="100">
              <template #default="{ row }">
                <span class="tiny muted">{{ row.lastSent ? dayjs(row.lastSent).format('MM-DD HH:mm') : '—' }}</span>
              </template>
            </el-table-column>
          </el-table>

          <div class="section-title" style="margin-top: 18px">最近邮件（{{ drill.messages.length }}）</div>
          <el-table :data="drill.messages" size="small" style="width: 100%">
            <el-table-column label="公司" min-width="150" show-overflow-tooltip prop="companyName" />
            <el-table-column label="收件人" min-width="180">
              <template #default="{ row }"><span class="tiny mono">{{ row.toEmail }}</span></template>
            </el-table-column>
            <el-table-column label="状态" width="88">
              <template #default="{ row }"><StatusPill kind="message" :value="row.status" /></template>
            </el-table-column>
            <el-table-column label="时间" width="96">
              <template #default="{ row }">
                <span class="tiny muted">{{ (row.sentAt || row.createdAt || '').slice(0, 10) }}</span>
              </template>
            </el-table-column>
            <template #empty>
              <div class="tiny muted" style="padding: 16px">还没有邮件。</div>
            </template>
          </el-table>
        </template>
        <div v-else-if="!drillLoading" class="tiny muted">没有数据。</div>
      </div>
    </el-drawer>
  </div>
</template>

<style scoped>
.welcome-card {
  margin-bottom: 14px;
  padding: 18px 20px 14px;
  background:
    radial-gradient(120% 180% at 100% 0%, color-mix(in srgb, var(--brand) 9%, transparent), transparent 58%),
    var(--surface);
}
.welcome-head {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}
.welcome-copy {
  min-width: 0;
}
.welcome-kicker {
  font-size: 11px;
  color: var(--brand);
  font-weight: 600;
  letter-spacing: 0.02em;
}
.welcome-copy h2 {
  margin: 5px 0 4px;
  font-size: 16px;
  letter-spacing: -0.015em;
}
.welcome-copy p {
  margin: 0;
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.6;
}
.welcome-close {
  margin-left: auto;
  flex: none;
  border: 0;
  background: transparent;
  color: var(--text-3);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
  padding: 2px 0;
}
.welcome-close:hover {
  color: var(--text);
}
.welcome-steps {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 9px;
  margin-top: 14px;
}
.welcome-steps button {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  text-align: left;
  border: 1px solid var(--line);
  background: var(--surface-2);
  border-radius: 9px;
  padding: 10px 11px;
  color: var(--text);
  font: inherit;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}
.welcome-steps button:hover {
  border-color: var(--brand-line);
  background: var(--brand-soft);
}
.welcome-steps b {
  flex: none;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--brand);
  color: #fff;
  font-size: 10.5px;
  font-weight: 600;
  margin-top: 1px;
}
.welcome-steps span {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
  font-weight: 600;
  min-width: 0;
}
.welcome-steps em {
  font-style: normal;
  color: var(--text-3);
  font-size: 10.8px;
  font-weight: 400;
}
.welcome-actions {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 12px;
  color: var(--text-3);
  font-size: 11px;
}
.setup-banner {
  margin-bottom: 14px;
}
.setup-banner .card-body {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 16px;
}
.ring-svg {
  width: 100%;
  height: 100%;
  transform: rotate(-90deg);
}
.ring-track {
  fill: none;
  stroke: var(--surface-3);
  stroke-width: 10;
}
.ring-arc {
  fill: none;
  stroke: var(--brand);
  stroke-width: 10;
  stroke-linecap: round;
  transition: stroke-dashoffset 0.5s ease;
}
.health-card {
  margin-top: 14px;
}
.health-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0;
}
.health-item {
  text-align: left;
  font-family: inherit;
  background: transparent;
  border: 0;
  border-right: 1px solid var(--line);
  padding: 13px 18px;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 1px;
  transition: background 0.12s ease;
}
.health-item:last-child {
  border-right: 0;
}
.health-item:hover {
  background: var(--surface-2);
}
.health-label {
  font-size: 11px;
  color: var(--text-3);
}
.health-item strong {
  font-size: 19px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
  line-height: 1.25;
}
.health-item em {
  font-style: normal;
  font-size: 10.5px;
}
.funnel-foot {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
  margin-top: 18px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}
.conv {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.conv span {
  font-size: 10.5px;
  color: var(--text-3);
}
.conv strong {
  font-size: 15px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.drill-table :deep(.el-table__row) {
  cursor: pointer;
}
.drill-key {
  font-weight: 500;
}
.status-bar {
  display: flex;
  height: 12px;
  border-radius: 6px;
  overflow: hidden;
  background: var(--surface-3);
  margin-bottom: 12px;
}
.status-seg {
  border: 0;
  padding: 0;
  cursor: pointer;
  opacity: 0.9;
}
.status-seg:hover {
  opacity: 1;
}
.seg-ok {
  background: var(--brand);
}
.seg-warn {
  background: #d97706;
}
.seg-info {
  background: #2563eb;
}
.seg-danger {
  background: #dc2626;
}
.seg-muted {
  background: #94a3b8;
}
.status-list {
  display: flex;
  flex-direction: column;
}
.status-row {
  display: flex;
  align-items: center;
  gap: 10px;
  background: transparent;
  border: 0;
  border-bottom: 1px dashed var(--line);
  padding: 6px 0;
  cursor: pointer;
  font-family: inherit;
  text-align: left;
}
.status-row:last-child {
  border-bottom: 0;
}
.status-row:hover {
  background: var(--surface-2);
}
.status-row .num {
  margin-left: auto;
  font-weight: 600;
}
.failure-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 0;
  border-bottom: 1px dashed var(--line);
  font-size: 11.5px;
}
.failure-row:last-child {
  border-bottom: 0;
}
.drill-stats {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
}
.drill-stats > div {
  display: flex;
  flex-direction: column;
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 9px;
  padding: 8px 11px;
}
.drill-stats strong {
  font-size: 18px;
  font-variant-numeric: tabular-nums;
}
</style>
