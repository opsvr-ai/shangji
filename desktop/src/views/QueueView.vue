<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Check, Close, Promotion, Refresh } from '@element-plus/icons-vue'
import { api, errorText, unwrap } from '@/api'
import type {
  MessageRow,
  PolicyIssue,
  PrecheckResult,
  SendProgressItem,
  SendSummary,
} from '@shared/types'
import { MESSAGE_STATUS_LABEL, SEGMENT_LABEL } from '@shared/constants'
import StatusPill from '@/components/StatusPill.vue'
import EmptyState from '@/components/EmptyState.vue'

type TabKey = 'pending' | 'approved' | 'sent' | 'failed' | 'skipped'

const tabs: { key: TabKey; label: string }[] = [
  { key: 'pending', label: '待审' },
  { key: 'approved', label: '已通过' },
  { key: 'sent', label: '已发送' },
  { key: 'failed', label: '失败' },
  { key: 'skipped', label: '已跳过' },
]

const route = useRoute()
function initialTab(): TabKey {
  const value = String(route.query.status || '')
  return tabs.some((tab) => tab.key === value) ? (value as TabKey) : 'pending'
}
const status = ref<TabKey>(initialTab())
const rows = ref<MessageRow[]>([])
const total = ref(0)
const counts = ref<Record<string, number>>({})
const loading = ref(false)
const selected = ref<MessageRow[]>([])

const detailOpen = ref(false)
const current = ref<MessageRow | null>(null)
const editSubject = ref('')
const editBody = ref('')
const blockers = ref<PolicyIssue[]>([])
const warnings = ref<PolicyIssue[]>([])
const saving = ref(false)
const checking = ref(false)

const sendOpen = ref(false)
const sendPhase = ref<'precheck' | 'sending' | 'done'>('precheck')
const precheck = ref<PrecheckResult | null>(null)
const pendingIds = ref<number[]>([])
const confirmWarnings = ref(false)
const progress = ref<SendProgressItem[]>([])
const summary = ref<SendSummary | null>(null)
const jobId = ref('')
const starting = ref(false)

const selectedSendable = computed(() => selected.value.filter((row) => row.status !== 'sent'))

const doneCount = computed(
  () => progress.value.filter((item) => ['sent', 'failed', 'blocked'].includes(item.status)).length,
)
const progressPercent = computed(() =>
  progress.value.length ? Math.round((doneCount.value / Math.max(1, progress.value.length)) * 100) : 0,
)

async function load(): Promise<void> {
  loading.value = true
  try {
    const [list, countMap] = await Promise.all([
      unwrap(api.messages.list({ status: status.value, page: 1, pageSize: 200 })),
      unwrap(api.messages.counts()),
    ])
    rows.value = list.rows
    total.value = list.total
    counts.value = countMap
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    loading.value = false
  }
}

function switchTab(key: TabKey): void {
  status.value = key
  selected.value = []
  void load()
}

async function generate(): Promise<void> {
  try {
    const result = await unwrap(api.messages.generate())
    await load()
    const skipped = result.skipped.length ? `，跳过 ${result.skipped.length} 家` : ''
    ElMessage.success(`生成 ${result.created} 封：自动通过 ${result.autoApproved}，待审 ${result.pending}${skipped}`)
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function openDetail(row: MessageRow): Promise<void> {
  current.value = row
  editSubject.value = row.subject
  editBody.value = row.body
  detailOpen.value = true
  await runCheck(row.id)
}

async function runCheck(id: number): Promise<void> {
  checking.value = true
  try {
    const result = await unwrap(api.messages.precheck([id]))
    const item = result.items[0]
    blockers.value = item?.blockers || []
    warnings.value = item?.warnings || []
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    checking.value = false
  }
}

async function saveDraft(): Promise<void> {
  if (!current.value) return
  saving.value = true
  try {
    const updated = await unwrap(
      api.messages.update(current.value.id, { subject: editSubject.value, body: editBody.value }),
    )
    if (updated) {
      current.value = updated
      editSubject.value = updated.subject
      editBody.value = updated.body
    }
    await runCheck(current.value.id)
    await load()
    ElMessage.success('草稿已保存')
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    saving.value = false
  }
}

async function approveCurrent(): Promise<void> {
  if (!current.value) return
  const target = current.value
  if (target.status === 'pending') {
    try {
      await unwrap(api.messages.update(target.id, { subject: editSubject.value, body: editBody.value }))
      await unwrap(api.messages.approve(target.id))
      ElMessage.success('已通过，进入发送队列')
      detailOpen.value = false
      await load()
    } catch (error) {
      ElMessage.error(errorText(error))
    }
    return
  }
  detailOpen.value = false
}

async function skipCurrent(): Promise<void> {
  if (!current.value) return
  try {
    await unwrap(api.messages.reject(current.value.id))
    ElMessage.success('已跳过')
    detailOpen.value = false
    await load()
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function rerenderSelected(): Promise<void> {
  const ids = selected.value
    .filter((row) => ['pending', 'approved', 'failed'].includes(row.status))
    .map((row) => row.id)
  if (!ids.length) {
    ElMessage.warning('先勾选要重渲染的草稿')
    return
  }
  try {
    const result = await unwrap(api.messages.rerender(ids))
    await load()
    if (result.updated) ElMessage.success(`已用当前模板重渲染 ${result.updated} 封`)
    if (result.skipped.length) {
      ElMessage.warning(`${result.skipped.length} 封没重渲染：${result.skipped[0].reason}`)
    }
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function approveSelected(): Promise<void> {  const ids = selected.value.filter((row) => row.status === 'pending').map((row) => row.id)
  if (!ids.length) {
    ElMessage.warning('勾选里没有待审的草稿')
    return
  }
  try {
    const result = await unwrap(api.messages.approveMany(ids))
    ElMessage.success(`已通过 ${result.count} 封`)
    selected.value = []
    await load()
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function openSend(): Promise<void> {
  const ids = selectedSendable.value.map((row) => row.id)
  if (!ids.length) {
    ElMessage.warning('先勾选要发送的邮件')
    return
  }
  pendingIds.value = ids
  sendOpen.value = true
  sendPhase.value = 'precheck'
  precheck.value = null
  progress.value = []
  summary.value = null
  confirmWarnings.value = false
  jobId.value = ''
  try {
    precheck.value = await unwrap(api.messages.precheck(ids))
  } catch (error) {
    ElMessage.error(errorText(error))
    sendOpen.value = false
  }
}

async function startSend(): Promise<void> {
  if (!precheck.value || precheck.value.summary.sendable === 0) return
  starting.value = true
  try {
    const result = await unwrap(
      api.messages.send({ ids: pendingIds.value, confirmWarnings: confirmWarnings.value }),
    )
    jobId.value = result.jobId
    sendPhase.value = 'sending'
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    starting.value = false
  }
}

async function cancelSend(): Promise<void> {
  if (!jobId.value) return
  try {
    await api.messages.cancel(jobId.value)
    ElMessage.info('已请求停止，当前这封发完后停止')
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

function closeSend(): void {
  sendOpen.value = false
  sendPhase.value = 'precheck'
  progress.value = []
  summary.value = null
  selected.value = []
  void load()
}

function itemFor(id: number): SendProgressItem | undefined {
  return progress.value.find((item) => item.id === id)
}

let offProgress: (() => void) | undefined
let offDone: (() => void) | undefined

onMounted(async () => {
  await load()
  offProgress = api.events.onSendProgress((payload) => {
    const rest = progress.value.filter((item) => item.id !== payload.id)
    progress.value = [...rest, payload]
  })
  offDone = api.events.onSendDone((payload) => {
    summary.value = payload
    sendPhase.value = 'done'
    void load()
  })
})
onUnmounted(() => {
  offProgress?.()
  offDone?.()
})
</script>

<template>
  <div class="content-inner">
    <div class="toolbar">
      <div class="seg">
        <button
          v-for="tab in tabs"
          :key="tab.key"
          class="seg-btn"
          :class="{ active: status === tab.key }"
          @click="switchTab(tab.key)"
        >
          {{ tab.label }}
          <span class="seg-count">{{ counts[tab.key] ?? 0 }}</span>
        </button>
      </div>
      <span class="spacer" />
      <el-button :icon="Refresh" @click="load">刷新</el-button>
      <el-button :disabled="!selected.filter((r) => r.status === 'pending').length" @click="approveSelected">
        批量通过
      </el-button>
      <el-button :disabled="!selected.length" @click="rerenderSelected">按当前模板重渲染</el-button>
      <el-button :icon="Promotion" type="primary" :disabled="!selectedSendable.length" @click="openSend">
        发送选中（{{ selectedSendable.length }}）
      </el-button>
      <el-button :icon="Check" @click="generate">生成待审队列</el-button>
    </div>

    <div class="card">
      <el-table
        v-loading="loading"
        :data="rows"
        row-key="id"
        style="width: 100%"
        @selection-change="(value: MessageRow[]) => (selected = value)"
      >
        <el-table-column type="selection" width="44" />
        <el-table-column label="公司" min-width="190">
          <template #default="{ row }">
            <div style="font-weight: 500">{{ row.companyName }}</div>
            <div class="tiny muted">{{ row.country }}</div>
          </template>
        </el-table-column>
        <el-table-column label="收件人" min-width="210">
          <template #default="{ row }">
            <div>{{ row.toName || '（无姓名）' }}</div>
            <div class="tiny mono muted email-cell" :title="row.toEmail">{{ row.toEmail }}</div>
          </template>
        </el-table-column>
        <el-table-column label="主题" min-width="260" show-overflow-tooltip>
          <template #default="{ row }">{{ row.subject }}</template>
        </el-table-column>
        <el-table-column label="模板" width="96">
          <template #default="{ row }"><span class="pill plain">{{ SEGMENT_LABEL[row.segment] || row.segment }}</span></template>
        </el-table-column>
        <el-table-column label="状态" width="92">
          <template #default="{ row }"><StatusPill kind="message" :value="row.status" /></template>
        </el-table-column>
        <el-table-column label="时间" width="108">
          <template #default="{ row }">
            <span class="tiny muted">{{ (row.sentAt || row.createdAt || '').slice(0, 10) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="" width="72" align="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openDetail(row)">查看</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <EmptyState
            :title="status === 'pending' ? '没有待审草稿' : '这个状态下没有邮件'"
            :text="status === 'pending' ? '点右上角「生成待审队列」：priority 1 会自动通过，其余进这里人工确认。' : ''"
          />
        </template>
      </el-table>
    </div>

    <el-drawer v-model="detailOpen" size="720px">
      <template #header>
        <div v-if="current" style="display: flex; align-items: center; gap: 10px; min-width: 0">
          <span style="font-size: 15px; font-weight: 600">{{ current.companyName }}</span>
          <StatusPill kind="message" :value="current.status" />
          <span class="tiny muted mono">{{ current.draftCode }}</span>
        </div>
      </template>

      <div v-if="current" v-loading="checking">
        <div class="recipient">
          <div>
            <div class="kv-label">收件人</div>
            <div class="kv-value">{{ current.toName || '（无姓名）' }} · {{ current.toTitle || '职位未知' }}</div>
            <div class="mono tiny muted">{{ current.toEmail }}</div>
          </div>
          <div style="text-align: right">
            <div class="kv-label">模板</div>
            <div class="kv-value">{{ SEGMENT_LABEL[current.segment] || current.segment }}</div>
          </div>
        </div>

        <div v-if="blockers.length || warnings.length" style="margin: 14px 0">
          <div v-for="issue in blockers" :key="issue.code + issue.message" class="issue block">
            <el-icon><Close /></el-icon><span>{{ issue.message }}</span>
          </div>
          <div v-for="issue in warnings" :key="issue.code + issue.message" class="issue warn">
            <span>⚠</span><span>{{ issue.message }}</span>
          </div>
        </div>
        <div v-else-if="!checking" class="issue ok">
          <el-icon><Check /></el-icon><span>预检通过：五条红线均未触发</span>
        </div>

        <el-form label-position="top" style="margin-top: 14px">
          <el-form-item label="主题">
            <el-input v-model="editSubject" :disabled="current.status === 'sent'" />
          </el-form-item>
          <el-form-item label="正文">
            <el-input v-model="editBody" type="textarea" :rows="16" class="mail-textarea" :disabled="current.status === 'sent'" />
          </el-form-item>
        </el-form>

        <div class="drawer-actions">
          <el-button v-if="current.status !== 'sent'" :loading="saving" @click="saveDraft">保存草稿</el-button>
          <el-button v-if="current.status === 'pending'" type="primary" @click="approveCurrent">通过</el-button>
          <el-button v-if="['pending', 'approved'].includes(current.status)" @click="skipCurrent">跳过</el-button>
          <span class="spacer" />
          <el-button v-if="current.status === 'sent'" disabled>已发送，内容只读</el-button>
        </div>
      </div>
    </el-drawer>

    <el-dialog v-model="sendOpen" title="发送预检" width="760px" :close-on-click-modal="false" @closed="closeSend">
      <template v-if="sendPhase === 'precheck'">
        <div v-if="!precheck" v-loading="true" style="height: 180px" />
        <template v-else>
          <div class="precheck-summary">
            <div class="sum-item">
              <span class="tiny muted">可发送</span><strong>{{ precheck.summary.sendable }}</strong>
            </div>
            <div class="sum-item">
              <span class="tiny muted">被拦截</span><strong :style="{ color: precheck.summary.blocked ? 'var(--danger)' : undefined }">{{ precheck.summary.blocked }}</strong>
            </div>
            <div class="sum-item">
              <span class="tiny muted">带警告</span><strong :style="{ color: precheck.summary.warned ? 'var(--warn)' : undefined }">{{ precheck.summary.warned }}</strong>
            </div>
            <div class="sum-item">
              <span class="tiny muted">今日剩余额度</span><strong>{{ precheck.summary.remaining }} / {{ precheck.summary.dailyLimit }}</strong>
            </div>
          </div>

          <div style="max-height: 340px; overflow: auto; margin-top: 12px">
            <div v-for="item in precheck.items" :key="item.id" class="precheck-row">
              <div style="min-width: 0; flex: 1">
                <div style="font-size: 12.5px; font-weight: 500">{{ item.companyName }}</div>
                <div class="tiny mono muted">{{ item.toEmail }}</div>
                <div v-for="issue in item.blockers" :key="issue.code + issue.message" class="issue block" style="margin-top: 6px">
                  <el-icon><Close /></el-icon><span>{{ issue.message }}</span>
                </div>
                <div v-for="issue in item.warnings" :key="issue.code + issue.message" class="issue warn" style="margin-top: 6px">
                  <span>⚠</span><span>{{ issue.message }}</span>
                </div>
              </div>
              <span v-if="item.blockers.length" class="pill danger"><span class="dot" />拦截</span>
              <span v-else-if="item.warnings.length" class="pill warn"><span class="dot" />警告</span>
              <span v-else class="pill ok"><span class="dot" />可发</span>
            </div>
          </div>

          <el-checkbox
            v-if="precheck.summary.warned && precheck.summary.sendable > 0"
            v-model="confirmWarnings"
            style="margin-top: 12px"
          >
            我已知悉 {{ precheck.summary.warned }} 条警告（时段/额度），确认继续发送
          </el-checkbox>

          <el-alert
            v-if="!precheck.summary.sendable"
            type="error"
            :closable="false"
            show-icon
            title="没有可发送的邮件"
            description="全部被五条红线拦住。先修数据：补发件人、改域名、等额度恢复。"
            style="margin-top: 12px"
          />
        </template>
      </template>

      <template v-else-if="sendPhase === 'sending'">
        <div class="progress-head">
          <span>正在发送 {{ doneCount }} / {{ progress.length || pendingIds.length }}</span>
          <span class="spacer" />
          <el-button size="small" @click="cancelSend">停止</el-button>
        </div>
        <el-progress :percentage="progressPercent" :stroke-width="8" style="margin: 10px 0 14px" />
        <div class="send-log">
          <div v-for="item in progress" :key="item.id" class="send-log-row">
            <span class="tiny muted num">#{{ item.index }}</span>
            <span class="send-log-company">{{ item.companyName }}</span>
            <span class="tiny mono muted">{{ item.toEmail }}</span>
            <span class="spacer" />
            <StatusPill
              v-if="item.status !== 'sending'"
              kind="message"
              :value="item.status === 'sent' ? 'sent' : item.status === 'blocked' ? 'skipped' : 'failed'"
              :label="item.status === 'sent' ? '已发送' : item.status === 'blocked' ? '拦截' : '失败'"
            />
            <span v-else class="pill info"><span class="dot" />发送中</span>
          </div>
          <div v-if="!progress.length" class="tiny muted" style="padding: 12px 0">正在建立 SMTP 连接…</div>
        </div>
      </template>

      <template v-else>
        <div v-if="summary" class="done-panel">
          <div class="done-number">{{ summary.sent }}</div>
          <div class="tiny muted">成功发送</div>
          <div class="done-meta">
            <span>失败 {{ summary.failed }}</span>
            <span>拦截 {{ summary.blocked }}</span>
            <span v-if="summary.cancelled">已取消</span>
          </div>
          <div class="tiny muted" style="margin-top: 8px">{{ summary.message }}</div>
        </div>
      </template>

      <template #footer>
        <template v-if="sendPhase === 'precheck'">
          <el-button @click="sendOpen = false">取消</el-button>
          <el-button
            type="primary"
            :loading="starting"
            :disabled="!precheck || precheck.summary.sendable === 0 || (!!precheck.summary.warned && !confirmWarnings)"
            @click="startSend"
          >
            开始发送 {{ precheck ? `（${precheck.summary.sendable}）` : '' }}
          </el-button>
        </template>
        <template v-else-if="sendPhase === 'done'">
          <el-button type="primary" @click="closeSend">完成</el-button>
        </template>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.email-cell {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.recipient {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 14px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 10px;
}
.drawer-actions {
  display: flex;
  gap: 8px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
  margin-top: 6px;
}
.drawer-actions .spacer {
  flex: 1;
}
.mail-textarea :deep(textarea) {
  font-family: var(--mono);
  font-size: 12px;
  line-height: 1.7;
}
.precheck-summary {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
}
.sum-item {
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 9px;
  padding: 9px 12px;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.sum-item strong {
  font-size: 18px;
  font-weight: 650;
  font-variant-numeric: tabular-nums;
}
.precheck-row {
  display: flex;
  gap: 12px;
  align-items: flex-start;
  padding: 10px 0;
  border-bottom: 1px solid var(--line);
}
.precheck-row:last-child {
  border-bottom: 0;
}
.progress-head {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13px;
}
.progress-head .spacer {
  flex: 1;
}
.send-log {
  max-height: 320px;
  overflow: auto;
  border: 1px solid var(--line);
  border-radius: 10px;
}
.send-log-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 8px 12px;
  border-bottom: 1px solid var(--line);
  font-size: 12px;
}
.send-log-row:last-child {
  border-bottom: 0;
}
.send-log-company {
  max-width: 200px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.send-log-row .spacer {
  flex: 1;
}
.done-panel {
  text-align: center;
  padding: 26px 0 10px;
}
.done-number {
  font-size: 46px;
  font-weight: 650;
  color: var(--brand);
  line-height: 1;
  font-variant-numeric: tabular-nums;
}
.done-meta {
  display: flex;
  gap: 14px;
  justify-content: center;
  margin-top: 12px;
  font-size: 12px;
  color: var(--text-2);
}
</style>
