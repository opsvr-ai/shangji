<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { CircleCheckFilled, Connection, MagicStick, Message, Setting, Timer, WarningFilled } from '@element-plus/icons-vue'
import dayjs from 'dayjs'
import { api, errorText, unwrap } from '@/api'
import type { JobRunRow, PipelineBlocker, ScheduleOverview, ScheduleRow, ScheduleSpec } from '@shared/types'
import { DEFAULT_CUSTOMS_CONFIG, describeSpec } from '@shared/scheduleSpec'
import EmptyState from '@/components/EmptyState.vue'
import { useAppStore } from '@/stores/app'

const router = useRouter()
const store = useAppStore()
const overview = ref<ScheduleOverview | null>(null)
const loading = ref(false)
const runningId = ref<number | null>(null)
const savingAutoStart = ref(false)
const pipelineRunning = ref(false)
const customsAuth = ref<boolean | null>(null)
const templateReady = ref<boolean | null>(null)

interface PipelineCheck {
  key: string
  label: string
  detail: string
  ok: boolean | null
  to: string
}

const pipelineChecks = computed<PipelineCheck[]>(() => [
  {
    key: 'customs',
    label: '易查云',
    detail: '找客户、挖邮箱',
    ok: customsAuth.value,
    to: '/customs',
  },
  {
    key: 'sender',
    label: '发件人',
    detail: '签名与回信地址',
    ok: store.info?.senderConfigured ?? false,
    to: '/settings',
  },
  {
    key: 'smtp',
    label: 'SMTP',
    detail: '自动发送',
    ok: store.info?.smtpConfigured ?? false,
    to: '/settings',
  },
  {
    key: 'imap',
    label: 'IMAP',
    detail: '自动收回复',
    ok: store.info?.imapConfigured ?? false,
    to: '/settings',
  },
  {
    key: 'templates',
    label: '模板',
    detail: '至少一套启用中',
    ok: templateReady.value,
    to: '/templates',
  },
])

const pipelineMissing = computed(() => pipelineChecks.value.filter((item) => item.ok === false))
const pipelineReady = computed(() => pipelineChecks.value.every((item) => item.ok === true))

const pipelineEnabled = computed(() => {
  if (!overview.value) return false
  const customs = overview.value.schedules.find((item) => item.kind === 'customs')
  const send = overview.value.schedules.find((item) => item.kind === 'send')
  return Boolean(
    customs?.enabled &&
      customs.spec.customs?.autoSend &&
      send?.enabled &&
      overview.value.sync.enabled,
  )
})

const editOpen = ref(false)
const saving = ref(false)
const editingId = ref<number | null>(null)
const editingKind = ref<string>('send')
const form = reactive({
  name: '',
  freq: 'weekdays' as ScheduleSpec['freq'],
  times: ['10:00'] as string[],
  weekday: 1,
  intervalMinutes: 120,
  misfireGraceSeconds: 60,
  customs: { ...DEFAULT_CUSTOMS_CONFIG },
})

const historyOpen = ref(false)
const historyLoading = ref(false)
const history = ref<JobRunRow[]>([])
const historyTitle = ref('')

const WEEKDAYS = [
  { value: 1, label: '周一' },
  { value: 2, label: '周二' },
  { value: 3, label: '周三' },
  { value: 4, label: '周四' },
  { value: 5, label: '周五' },
  { value: 6, label: '周六' },
  { value: 7, label: '周日' },
]

const timeOptions = computed(() => {
  const list: string[] = []
  for (let hour = 6; hour <= 23; hour += 1) {
    for (const minute of [0, 30]) list.push(`${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`)
  }
  return list
})

const statusLabel: Record<string, string> = {
  success: '成功',
  failed: '失败',
  skipped: '跳过',
  running: '运行中',
}

function format(iso: string | null): string {
  return iso ? dayjs(iso).format('MM-DD HH:mm') : '—'
}

function fromNow(iso: string | null): string {
  if (!iso) return ''
  const diff = new Date(iso).getTime() - Date.now()
  const minutes = Math.round(Math.abs(diff) / 60000)
  const text =
    minutes < 60
      ? `${minutes} 分钟`
      : minutes < 1440
        ? `${Math.round(minutes / 60)} 小时`
        : `${Math.round(minutes / 1440)} 天`
  return diff >= 0 ? `还有 ${text}` : `${text}前`
}

function kindLabel(kind: string): string {
  return kind === 'send' ? '自动发信' : kind === 'report' ? '日报' : kind === 'customs' ? '海关获客' : kind
}

function kindIcon(kind: string): string {
  return kind === 'customs' ? '获' : kind === 'report' ? '报' : '信'
}

function customsHint(schedule: ScheduleRow): string {
  const config = schedule.spec.customs
  if (!config) return ''
  return `HS ${config.hsCode} · 最多 ${config.maxBuyers} 家 · 单次最多发 ${config.maxSends} 封`
}

function runPill(status: string): string {
  return status === 'success' ? 'ok' : status === 'failed' ? 'danger' : status === 'running' ? 'info' : 'muted'
}

async function pipelineStatus(): Promise<void> {
  try {
    const [auth, templates] = await Promise.all([
      unwrap(api.customs.status()),
      unwrap(api.templates.list()),
    ])
    customsAuth.value = Boolean(auth.loggedIn)
    templateReady.value = templates.some((item) => item.enabled && item.isActive)
  } catch {
    customsAuth.value = false
    templateReady.value = false
  }
}

function blockerText(blockers: PipelineBlocker[]): string {
  return blockers.map((item) => item.title + '：' + item.detail).join('；')
}

async function enablePipeline(): Promise<void> {
  if (!pipelineReady.value) {
    const missing = pipelineMissing.value
    const text = missing.length
      ? '还差 ' + missing.length + ' 项配置：' + missing.map((item) => item.label).join('、') + '。配置完成后再点一键启用。'
      : '正在检查易查云和模板状态，请稍等。'
    await ElMessageBox.alert(text, '还不能启用流水线', {
      confirmButtonText: missing.length ? '去补配置' : '知道了',
      type: 'warning',
    })
    if (missing.length) router.push(missing[0].to)
    return
  }
  try {
    await ElMessageBox.confirm(
      '将开启：海关自动获客（含自动发送）、工作日自动发信、收件箱每 5 分钟同步。\n自动发送仍逐条执行五条红线、每日/单域上限和发送时段。',
      '启用自动流水线',
      { confirmButtonText: '确认启用', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  pipelineRunning.value = true
  try {
    const result = await unwrap(api.schedules.enablePipeline())
    if (result.ok) {
      overview.value = result.overview
      await store.refreshInfo()
      ElMessage.success('流水线已启用：海关获客、自动发信、收件同步')
      await pipelineStatus()
    } else {
      ElMessageBox.alert(blockerText(result.blockers), '还不能启用流水线', {
        confirmButtonText: '去补配置',
        type: 'warning',
      }).finally(() => {
        const first = result.blockers[0]
        if (first) router.push(first.to)
      })
    }
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    pipelineRunning.value = false
  }
}

async function load(): Promise<void> {
  loading.value = true
  try {
    overview.value = await unwrap(api.schedules.list())
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    loading.value = false
  }
  await pipelineStatus()
}

function openEdit(schedule: ScheduleRow): void {
  editingId.value = schedule.id
  editingKind.value = schedule.kind
  form.name = schedule.name
  form.freq = schedule.spec.freq
  form.times = [...schedule.spec.times]
  form.weekday = schedule.spec.weekday
  form.intervalMinutes = schedule.spec.intervalMinutes
  form.misfireGraceSeconds = schedule.misfireGraceSeconds
  form.customs = { ...DEFAULT_CUSTOMS_CONFIG, ...(schedule.spec.customs || {}) }
  editOpen.value = true
}

async function saveEdit(): Promise<void> {
  if (!editingId.value) return
  if (form.freq !== 'interval' && !form.times.length) {
    ElMessage.warning('至少选一个执行时间')
    return
  }
  if (form.freq !== 'interval' && form.times.some((time) => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))) {
    ElMessage.warning('时间格式要是 HH:mm，例如 10:00')
    return
  }
  if (editingKind.value === 'customs' && !/^\d{6,10}$/.test(form.customs.hsCode.replace(/\D/g, ''))) {
    ElMessage.warning('HS 编码应为 6–10 位数字')
    return
  }
  saving.value = true
  try {
    overview.value = await unwrap(
      api.schedules.save({
        id: editingId.value,
        name: form.name,
        spec: {
          freq: form.freq,
          times: [...form.times].sort(),
          weekday: form.weekday,
          intervalMinutes: form.intervalMinutes,
          ...(editingKind.value === 'customs'
            ? {
                customs: {
                  ...form.customs,
                  hsCode: form.customs.hsCode.replace(/\D/g, ''),
                  countryCode: form.customs.countryCode.toUpperCase(),
                },
              }
            : {}),
        },
        misfireGraceSeconds: form.misfireGraceSeconds,
      }),
    )
    editOpen.value = false
    ElMessage.success('定时任务已保存')
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    saving.value = false
  }
}

async function toggle(schedule: ScheduleRow, enabled: boolean): Promise<void> {
  try {
    overview.value = await unwrap(api.schedules.save({ id: schedule.id, enabled }))
    ElMessage.success(enabled ? '已启用定时任务' : '已暂停定时任务')
  } catch (error) {
    ElMessage.error(errorText(error))
    await load()
  }
}

async function runNow(schedule: ScheduleRow): Promise<void> {
  runningId.value = schedule.id
  try {
    const result = await unwrap(api.schedules.run(schedule.id))
    overview.value = result.overview
    if (result.run.status === 'success') ElMessage.success(result.run.detail || '执行完成')
    else if (result.run.status === 'skipped') ElMessage.warning(result.run.detail || '已跳过')
    else ElMessage.error(result.run.detail || '执行失败')
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    runningId.value = null
  }
}

async function openHistory(schedule: ScheduleRow): Promise<void> {
  historyTitle.value = `${schedule.name} · 执行历史`
  history.value = []
  historyOpen.value = true
  historyLoading.value = true
  try {
    history.value = await unwrap(api.schedules.history({ scheduleId: schedule.id, limit: 30 }))
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    historyLoading.value = false
  }
}

async function changeAutoStart(enabled: boolean): Promise<void> {
  savingAutoStart.value = true
  try {
    const result = await unwrap(api.app.setAutoStart(enabled))
    if (overview.value) overview.value.autoStart = result.enabled
    ElMessage.success(
      result.effective ? (enabled ? '已设置开机自启' : '已取消开机自启') : '开发态只记录设置，安装包才会真正生效',
    )
  } catch (error) {
    ElMessage.error(errorText(error))
    await load()
  } finally {
    savingAutoStart.value = false
  }
}

async function syncNow(): Promise<void> {
  try {
    await store.syncNow()
    await load()
    ElMessage.success('收件箱已同步')
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

let offChanged: (() => void) | undefined
let reloadTimer: number | undefined

onMounted(async () => {
  await store.refreshInfo()
  await load()
  offChanged = api.events.onScheduleChanged(() => {
    window.clearTimeout(reloadTimer)
    reloadTimer = window.setTimeout(() => void load(), 400)
  })
})
onUnmounted(() => {
  offChanged?.()
  window.clearTimeout(reloadTimer)
})
</script>

<template>
  <div v-loading="loading" class="content-inner">
    <section class="pipeline-card card" :class="{ running: pipelineEnabled }">
      <div class="pipeline-head">
        <div class="pipeline-title">
          <span class="pipeline-icon"><el-icon><MagicStick /></el-icon></span>
          <div class="pipeline-copy">
            <div class="pipeline-kicker">一键流水线</div>
            <h2>找客户 → 找邮箱 → 写开发信 → 发送 → 收回复</h2>
            <p>
              自动配置海关获客（含自动发送）、工作日发信、收件箱同步。发送仍逐条走五条红线、每日/单域上限和发送时段。
            </p>
          </div>
        </div>
        <div class="pipeline-action">
          <span class="pill" :class="pipelineEnabled ? 'ok' : pipelineReady ? 'info' : 'warn'">
            <span class="dot" />{{ pipelineEnabled ? '运行中' : pipelineReady ? '可启用' : '待配置' }}
          </span>
          <el-button type="primary" :loading="pipelineRunning" @click="enablePipeline">
            {{ pipelineEnabled ? '重新应用配置' : '一键启用流水线' }}
          </el-button>
        </div>
      </div>
      <div class="pipeline-checks">
        <button v-for="check in pipelineChecks" :key="check.key" type="button" @click="router.push(check.to)">
          <el-icon :class="check.ok === null ? 'checking' : check.ok ? 'ok' : 'bad'">
            <CircleCheckFilled v-if="check.ok === true" />
            <WarningFilled v-else />
          </el-icon>
          <span>{{ check.label }}</span>
          <em>{{ check.detail }}</em>
          <b :class="check.ok === null ? 'checking' : check.ok ? 'ok' : 'bad'">
            {{ check.ok === null ? '检查中' : check.ok ? '已就绪' : '待配置' }}
          </b>
        </button>
      </div>
      <div class="pipeline-foot">
        <span>启用以当前配置为准；不会自动修改密码或授权码。</span>
        <span v-if="pipelineMissing.length" class="pipeline-missing">
          还差 {{ pipelineMissing.length }} 项：{{ pipelineMissing.map((item) => item.label).join('、') }}
        </span>
        <button class="pipeline-guide" type="button" @click="router.push('/guide')">查看使用指南</button>
      </div>
    </section>

    <div class="notice card">
      <div class="card-body">
        <span class="pill warn"><span class="dot" />不补发</span>
        <span class="tiny muted">
          发送任务只在发送时段内跑；机器休眠/关机错过的执行点会记为「跳过」，不会集中补发。
          单任务不会重入，连续失败 3 次会自动暂停并通知。
        </span>
      </div>
    </div>

    <div v-if="overview" class="sched-grid">
      <section v-for="schedule in overview.schedules" :key="schedule.id" class="card">
        <div class="card-head">
          <span class="kind-icon" :class="schedule.kind">{{ kindIcon(schedule.kind) }}</span>
          <div style="min-width: 0">
            <div class="card-title">{{ schedule.name }}</div>
            <div class="tiny muted">{{ kindLabel(schedule.kind) }} · {{ describeSpec(schedule.spec) }}</div>
            <div v-if="schedule.kind === 'customs' && schedule.spec.customs" class="tiny muted">
              {{ customsHint(schedule) }}
              <span v-if="schedule.spec.customs.autoSend" class="pill warn" style="margin-left: 6px"><span class="dot" />自动发送</span>
            </div>
          </div>
          <span class="spacer" />
          <el-switch :model-value="schedule.enabled" @change="(value: string | number | boolean) => toggle(schedule, Boolean(value))" />
        </div>
        <div class="card-body">
          <div class="sched-meta">
            <div>
              <div class="kv-label">下次执行</div>
              <div class="kv-value">
                {{ format(schedule.nextRun) }}
                <span v-if="schedule.nextRun" class="tiny muted">（{{ fromNow(schedule.nextRun) }}）</span>
              </div>
            </div>
            <div>
              <div class="kv-label">上次执行</div>
              <div class="kv-value">
                {{ format(schedule.lastRun) }}
                <span v-if="schedule.lastStatus" class="pill" :class="runPill(schedule.lastStatus)">
                  <span class="dot" />{{ statusLabel[schedule.lastStatus] || schedule.lastStatus }}
                </span>
              </div>
            </div>
            <div>
              <div class="kv-label">失败计数</div>
              <div class="kv-value" :style="{ color: schedule.failCount ? 'var(--danger)' : undefined }">
                {{ schedule.failCount }} / 3
              </div>
            </div>
          </div>
          <div v-if="schedule.lastDetail" class="last-detail">{{ schedule.lastDetail }}</div>
          <div class="sched-actions">
            <el-button size="small" :loading="runningId === schedule.id" @click="runNow(schedule)">立即运行</el-button>
            <el-button size="small" @click="openEdit(schedule)">编辑</el-button>
            <el-button size="small" text @click="openHistory(schedule)">历史</el-button>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <span class="kind-icon sync">↻</span>
          <div>
            <div class="card-title">收件箱轮询（内置）</div>
            <div class="tiny muted">每 {{ overview.sync.intervalMinutes }} 分钟 · 在设置里改间隔</div>
          </div>
          <span class="spacer" />
          <span class="pill" :class="overview.sync.enabled ? 'ok' : 'muted'">
            <span class="dot" />{{ overview.sync.enabled ? '已启用' : '已关闭' }}
          </span>
        </div>
        <div class="card-body">
          <div class="sched-meta">
            <div>
              <div class="kv-label">上次同步</div>
              <div class="kv-value">{{ format(overview.sync.lastRun) }}</div>
            </div>
            <div>
              <div class="kv-label">结果</div>
              <div class="kv-value">{{ overview.sync.ok === null ? '还没跑过' : overview.sync.ok ? '正常' : '失败' }}</div>
            </div>
          </div>
          <div v-if="overview.sync.detail" class="last-detail">{{ overview.sync.detail }}</div>
          <div class="sched-actions">
            <el-button size="small" @click="syncNow">立即同步</el-button>
            <el-button size="small" text @click="router.push('/settings')">去设置</el-button>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <span class="kind-icon app">⏻</span>
          <div>
            <div class="card-title">启动与后台</div>
            <div class="tiny muted">关闭窗口只收进托盘，不退出进程</div>
          </div>
          <span class="spacer" />
          <el-switch
            :model-value="overview.autoStart"
            :loading="savingAutoStart"
            @change="(value: string | number | boolean) => changeAutoStart(Boolean(value))"
          />
        </div>
        <div class="card-body">
          <div class="kv" style="grid-template-columns: repeat(2, minmax(0, 1fr))">
            <div>
              <div class="kv-label">开机自启</div>
              <div class="kv-value">{{ overview.autoStart ? '已开启（静默启动）' : '未开启' }}</div>
            </div>
            <div>
              <div class="kv-label">生效范围</div>
              <div class="kv-value">{{ overview.autoStartEffective ? '安装包' : '开发态只记录设置' }}</div>
            </div>
          </div>
          <div class="last-detail">
            Windows 自启带 <code>--hidden</code>；macOS 登录启动会隐藏窗口。发送与日报仍受时段、额度和红线约束。
          </div>
        </div>
      </section>
    </div>

    <div v-if="!overview && !loading" class="card">
      <EmptyState title="还没有定时任务" text="点刷新重新加载；默认会预置自动发信与日报两个任务。" :icon="Timer" />
    </div>

    <el-dialog v-model="editOpen" title="编辑定时任务" width="560px">
      <el-form label-position="top">
        <el-form-item label="任务名"><el-input v-model="form.name" /></el-form-item>
        <div v-if="editingKind === 'customs'" class="customs-block">
          <div class="form-row">
            <el-form-item label="HS 编码">
              <el-input v-model="form.customs.hsCode" placeholder="29309020" />
            </el-form-item>
            <el-form-item label="目的国（可选）">
              <el-input v-model="form.customs.countryCode" placeholder="PE / CL / 空=全部" maxlength="2" />
            </el-form-item>
            <el-form-item label="回溯月数">
              <el-input-number v-model="form.customs.months" :min="1" :max="24" style="width: 100%" />
            </el-form-item>
            <el-form-item label="单次最多买家">
              <el-input-number v-model="form.customs.maxBuyers" :min="1" :max="20" style="width: 100%" />
            </el-form-item>
          </div>
          <div class="form-row">
            <el-form-item label="找到合格联系人后自动发送">
              <el-switch v-model="form.customs.autoSend" />
            </el-form-item>
            <el-form-item label="单次最多发送">
              <el-input-number v-model="form.customs.maxSends" :min="1" :max="10" style="width: 100%" />
            </el-form-item>
          </div>
          <div class="tiny muted" style="margin-top: -4px">
            每家买家用 1 次邮箱挖掘额度；自动发送仍逐条执行五条红线、每日 30 封/单域 30 封上限。
            任务执行前需先在「海关数据」保存易查云账号（会自动登录），并配好 SMTP。
          </div>
        </div>
        <el-form-item label="频率">
          <el-select v-model="form.freq" style="width: 100%">
            <el-option label="每天" value="daily" />
            <el-option label="工作日（周一至周五）" value="weekdays" />
            <el-option label="每周某天" value="weekly" />
            <el-option label="固定间隔" value="interval" />
          </el-select>
        </el-form-item>
        <div v-if="form.freq === 'weekly'" class="form-row">
          <el-form-item label="星期">
            <el-select v-model="form.weekday" style="width: 100%">
              <el-option v-for="item in WEEKDAYS" :key="item.value" :label="item.label" :value="item.value" />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item v-if="form.freq === 'interval'" label="间隔（分钟）">
          <el-input-number v-model="form.intervalMinutes" :min="1" :max="1440" style="width: 100%" />
        </el-form-item>
        <el-form-item v-else label="执行时间（可多选）">
          <el-select
            v-model="form.times"
            multiple
            filterable
            allow-create
            default-first-option
            style="width: 100%"
            placeholder="10:00、14:00"
          >
            <el-option v-for="time in timeOptions" :key="time" :label="time" :value="time" />
          </el-select>
        </el-form-item>
        <el-form-item label="错过宽限（秒）">
          <el-input-number v-model="form.misfireGraceSeconds" :min="0" :max="3600" style="width: 100%" />
          <div class="tiny muted" style="margin-top: 4px">
            超过这个时间才执行就记「跳过」。发送任务建议 60 秒，日报可放宽。
          </div>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editOpen = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveEdit">保存</el-button>
      </template>
    </el-dialog>

    <el-drawer v-model="historyOpen" :title="historyTitle" size="520px">
      <div v-loading="historyLoading">
        <div v-if="!history.length" class="empty" style="padding: 40px 0">
          <div class="empty-title">还没有执行记录</div>
          <div class="empty-text">启用任务或点「立即运行」后会在这里留下记录。</div>
        </div>
        <div v-for="run in history" :key="run.id" class="run-row">
          <div class="run-main">
            <div class="run-title">
              {{ format(run.startedAt) }} · {{ run.trigger === 'manual' ? '手动' : '计划' }}
              <span class="pill" :class="runPill(run.status)">
                <span class="dot" />{{ statusLabel[run.status] || run.status }}
              </span>
            </div>
            <div class="run-detail">{{ run.detail || '—' }}</div>
          </div>
          <div class="run-time">
            {{ run.durationMs ? (run.durationMs < 1000 ? `${run.durationMs}ms` : `${(run.durationMs / 1000).toFixed(1)}s`) : '—' }}
          </div>
        </div>
      </div>
    </el-drawer>
  </div>
</template>

<style scoped>
.pipeline-card {
  margin-bottom: 14px;
  padding: 18px 20px 12px;
  background:
    radial-gradient(120% 180% at 100% 0%, color-mix(in srgb, var(--brand) 9%, transparent), transparent 55%),
    var(--surface);
}
.pipeline-card.running {
  border-color: var(--brand-line);
}
.pipeline-head {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}
.pipeline-title {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  min-width: 0;
}
.pipeline-icon {
  width: 38px;
  height: 38px;
  border-radius: 11px;
  flex: none;
  display: grid;
  place-items: center;
  color: #fff;
  background: linear-gradient(150deg, #2dd4bf, #0d9488 60%, #0f766e);
  box-shadow: 0 8px 18px -12px rgba(20, 184, 166, 0.9);
}
.pipeline-copy {
  min-width: 0;
}
.pipeline-kicker {
  font-size: 10.5px;
  color: var(--brand);
  font-weight: 600;
  letter-spacing: 0.04em;
}
.pipeline-copy h2 {
  margin: 4px 0 4px;
  font-size: 16px;
  letter-spacing: -0.015em;
}
.pipeline-copy p {
  margin: 0;
  max-width: 720px;
  color: var(--text-2);
  font-size: 11.5px;
  line-height: 1.6;
}
.pipeline-action {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 8px;
  flex: none;
}
.pipeline-checks {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 7px;
  margin-top: 14px;
}
.pipeline-checks button {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
  text-align: left;
  border: 1px solid var(--line);
  background: var(--surface-2);
  border-radius: 8px;
  padding: 7px 9px;
  color: var(--text);
  font: inherit;
  cursor: pointer;
}
.pipeline-checks button:hover {
  border-color: var(--brand-line);
  background: var(--brand-soft);
}
.pipeline-checks .el-icon {
  flex: none;
  font-size: 14px;
}
.pipeline-checks .el-icon.ok {
  color: var(--brand);
}
.pipeline-checks .el-icon.bad {
  color: var(--warn);
}
.pipeline-checks .el-icon.checking {
  color: var(--text-3);
}
.pipeline-checks span {
  font-size: 11.5px;
  font-weight: 600;
  white-space: nowrap;
}
.pipeline-checks em {
  font-style: normal;
  color: var(--text-3);
  font-size: 10.5px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.pipeline-checks b {
  margin-left: auto;
  flex: none;
  font-size: 10px;
  font-weight: 500;
}
.pipeline-checks b.ok {
  color: var(--brand);
}
.pipeline-checks b.bad {
  color: var(--warn);
}
.pipeline-checks b.checking {
  color: var(--text-3);
}
.pipeline-foot {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-top: 10px;
  padding-top: 9px;
  border-top: 1px solid var(--line);
  color: var(--text-3);
  font-size: 10.5px;
}
.pipeline-missing {
  color: var(--warn);
}
.pipeline-guide {
  margin-left: auto;
  border: 0;
  background: transparent;
  color: var(--brand);
  font: inherit;
  font-size: 10.5px;
  cursor: pointer;
  white-space: nowrap;
}
.pipeline-guide:hover {
  text-decoration: underline;
}
@media (max-width: 1280px) {
  .pipeline-checks {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 1100px) {
  .pipeline-head {
    flex-direction: column;
  }
  .pipeline-action {
    margin-left: 0;
  }
  .pipeline-checks {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.notice {
  margin-bottom: 14px;
}
.notice .card-body {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
}
.sched-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
  align-items: start;
}
.kind-icon {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  background: var(--brand-soft);
  color: var(--brand);
  font-size: 16px;
  flex: none;
}
.kind-icon.report {
  background: var(--info-bg);
  color: var(--info);
}
.kind-icon.customs {
  background: var(--brand-soft);
  color: var(--brand);
}
.customs-block {
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 10px 12px 2px;
  margin-bottom: 14px;
  background: var(--surface-2);
}
.kind-icon.sync {
  background: var(--surface-3);
  color: var(--text-2);
}
.kind-icon.app {
  background: var(--warn-bg);
  color: var(--warn);
}
.sched-meta {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.sched-actions {
  display: flex;
  gap: 8px;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
}
.last-detail {
  margin-top: 10px;
  font-size: 11.5px;
  color: var(--text-3);
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 8px;
  padding: 8px 10px;
  line-height: 1.6;
  word-break: break-all;
}
.run-row {
  display: flex;
  gap: 12px;
  padding: 12px 0;
  border-bottom: 1px solid var(--line);
}
.run-row:last-child {
  border-bottom: 0;
}
.run-main {
  flex: 1;
  min-width: 0;
}
.run-title {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 12.5px;
  flex-wrap: wrap;
}
.run-detail {
  font-size: 11.5px;
  color: var(--text-3);
  margin-top: 4px;
  line-height: 1.6;
  word-break: break-all;
}
.run-time {
  font-size: 11px;
  color: var(--text-3);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
@media (max-width: 1200px) {
  .sched-grid {
    grid-template-columns: 1fr;
  }
}
</style>
