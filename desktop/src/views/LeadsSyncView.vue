<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { FolderOpened, Refresh } from '@element-plus/icons-vue'
import dayjs from 'dayjs'
import { api, errorText, unwrap } from '@/api'
import type { ImportPreview, LeadsDoctor, MigrationReport, ImportPolicy } from '@shared/types'
import StatCard from '@/components/StatCard.vue'
import EmptyState from '@/components/EmptyState.vue'
import { useAppStore } from '@/stores/app'

const store = useAppStore()
const sourceDir = ref('')
const preview = ref<ImportPreview | null>(null)
const doctor = ref<LeadsDoctor | null>(null)
const scanning = ref(false)
const doctorLoading = ref(false)
const importing = ref(false)
const policy = ref<ImportPolicy>('keep')
const report = ref<MigrationReport | null>(null)

const newTotal = computed(() => {
  const p = preview.value
  if (!p) return 0
  return (
    p.companies.newCount + p.contacts.newCount + p.drafts.newCount + p.optouts.newCount + p.sends.newCount
  )
})
const changeTotal = computed(() => preview.value?.companies.changedCount ?? 0)
const statusClass: Record<string, string> = { ok: 'ok', warn: 'warn', fail: 'danger' }
const statusText: Record<string, string> = { ok: '通过', warn: '注意', fail: '阻断' }

function format(iso: string | null | undefined): string {
  return iso ? dayjs(iso).format('MM-DD HH:mm') : '—'
}

async function scan(): Promise<void> {
  const dir = sourceDir.value.trim()
  if (!dir) {
    ElMessage.warning('先选择 leads 目录')
    return
  }
  scanning.value = true
  try {
    preview.value = await unwrap(api.leads.scan({ sourceDir: dir }))
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    scanning.value = false
  }
}

async function runDoctor(): Promise<void> {
  const dir = sourceDir.value.trim()
  if (!dir) return
  doctorLoading.value = true
  try {
    doctor.value = await unwrap(api.leads.doctor({ sourceDir: dir }))
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    doctorLoading.value = false
  }
}

function rescan(): void {
  report.value = null
  void scan()
}

async function chooseDir(): Promise<void> {
  try {
    const dir = await unwrap(api.leads.chooseDir())
    if (!dir) return
    sourceDir.value = dir
    report.value = null
    await Promise.all([scan(), runDoctor()])
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function doImport(): Promise<void> {
  if (!preview.value) return
  if (policy.value === 'overwrite' && changeTotal.value > 0) {
    try {
      await ElMessageBox.confirm(
        `将以 CSV 覆盖 ${changeTotal.value} 家已存在公司的字段（域名、状态、备注会被替换）。联系人/草稿只增不改。继续？`,
        '以 CSV 为准',
        { confirmButtonText: '覆盖导入', cancelButtonText: '取消', type: 'warning' },
      )
    } catch {
      return
    }
  }
  importing.value = true
  try {
    report.value = await unwrap(api.leads.import({ sourceDir: sourceDir.value.trim(), policy: policy.value }))
    if (report.value.ok) {
      ElMessage.success(`导入完成：新增 ${newTotal.value} 行`)
      await store.refreshInfo()
      await scan()
      await runDoctor()
    } else {
      ElMessage.error(report.value.warnings.join('；') || '导入失败')
    }
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    importing.value = false
  }
}

onMounted(async () => {
  try {
    const status = await unwrap(api.migration.status())
    sourceDir.value = status.sourceDir || ''
    if (sourceDir.value) {
      await Promise.all([scan(), runDoctor()])
    }
  } catch (error) {
    ElMessage.error(errorText(error))
  }
})
</script>

<template>
  <div class="content-inner">
    <div class="toolbar">
      <el-input v-model="sourceDir" placeholder="leads 目录绝对路径" style="max-width: 560px">
        <template #prepend>leads</template>
      </el-input>
      <el-button :icon="FolderOpened" @click="chooseDir">选择目录</el-button>
      <el-button type="primary" :loading="scanning" @click="rescan">扫描预览</el-button>
      <span class="spacer" />
      <el-button :icon="Refresh" :loading="doctorLoading" @click="runDoctor">导入前检查</el-button>
    </div>

    <el-alert
      v-if="report"
      :type="report.ok ? 'success' : 'error'"
      :closable="false"
      show-icon
      style="margin-top: 14px"
    >
      <template #title>
        {{ report.ok ? '导入完成' : '导入失败' }} ·
        公司 +{{ report.companies.inserted }} / 更新 {{ report.companies.updated }} ·
        联系人 +{{ report.contacts.inserted }}（已存在 {{ report.contacts.existing || 0 }} ·
        噪声 {{ report.contacts.skipped - (report.contacts.existing || 0) }}）·
        草稿 +{{ report.messages.inserted }}（已存在 {{ report.messages.existing || 0 }}） ·
        退订 +{{ report.optouts.imported }} · 发送记录 {{ report.sends.imported }}
      </template>
      <div v-if="report.warnings.length" style="margin-top: 6px; font-size: 11.5px">
        {{ report.warnings.join('；') }}
      </div>
    </el-alert>


    <template v-if="preview">
      <div class="stat-grid">
        <StatCard label="新增公司" :value="preview.companies.newCount" :foot="`字段有变化 ${changeTotal} 家 · 未变 ${preview.companies.unchangedCount}`" />
        <StatCard label="新增联系人" :value="preview.contacts.newCount" :foot="`已存在 ${preview.contacts.existingCount} · 噪声跳过 ${preview.contacts.skipped}`" />
        <StatCard label="新增草稿" :value="preview.drafts.newCount" :foot="`已存在 ${preview.drafts.existingCount} · 重复跳过 ${preview.drafts.skipped}`" />
        <StatCard label="新增退订 / 发送记录" :value="preview.optouts.newCount + preview.sends.newCount" :foot="`退订 ${preview.optouts.newCount} · 发送 ${preview.sends.newCount}`" />
      </div>

      <div class="grid grid-12" style="margin-top: 14px">
        <section class="card col-7">
          <div class="card-head">
            <span class="card-title">文件与差异</span>
            <span class="card-sub">修改时间只用来提示有没有新文件，导入按数据本身判重</span>
          </div>
          <div class="card-body flush">
            <el-table :data="preview.files" size="small" style="width: 100%">
              <el-table-column label="文件" min-width="150">
                <template #default="{ row }">
                  <div>{{ row.label }}</div>
                  <div class="tiny mono muted">{{ row.path }}</div>
                </template>
              </el-table-column>
              <el-table-column label="行数" width="80" align="right">
                <template #default="{ row }"><span class="num">{{ row.rows }}</span></template>
              </el-table-column>
              <el-table-column label="修改时间" width="110">
                <template #default="{ row }">{{ format(row.mtime) }}</template>
              </el-table-column>
              <el-table-column label="状态" width="90">
                <template #default="{ row }">
                  <span v-if="!row.exists" class="pill danger"><span class="dot" />缺失</span>
                  <span v-else-if="row.changed" class="pill warn"><span class="dot" />有更新</span>
                  <span v-else class="pill muted"><span class="dot" />无变化</span>
                </template>
              </el-table-column>
            </el-table>

            <div class="diff-block">
              <div class="section-title" style="margin: 0 0 8px">公司差异</div>
              <div v-if="!preview.companies.samples.length" class="tiny muted">没有新增或字段变化。</div>
              <div v-for="sample in preview.companies.samples" :key="sample.code" class="diff-row">
                <span class="pill" :class="sample.isNew ? 'ok' : 'warn'">
                  <span class="dot" />{{ sample.isNew ? '新增' : '变更' }}
                </span>
                <span class="mono tiny muted">{{ sample.code }}</span>
                <span class="diff-name">{{ sample.name }}</span>
                <span class="tiny muted">{{ sample.changedFields.join('、') }}</span>
              </div>
            </div>

            <div v-if="preview.contacts.samples.length || preview.drafts.samples.length" class="diff-block">
              <div class="section-title" style="margin: 0 0 8px">新增示例</div>
              <div v-for="item in preview.contacts.samples" :key="item.email" class="diff-row">
                <span class="pill ok"><span class="dot" />联系人</span>
                <span class="mono tiny">{{ item.email }}</span>
                <span class="tiny muted">P{{ item.priority }} · {{ item.company }}</span>
              </div>
              <div v-for="item in preview.drafts.samples" :key="item.draftCode" class="diff-row">
                <span class="pill info"><span class="dot" />草稿</span>
                <span class="mono tiny">{{ item.draftCode }}</span>
                <span class="tiny muted">{{ item.company }} · {{ item.toEmail }}</span>
              </div>
            </div>
          </div>
        </section>

        <section class="card col-5">
          <div class="card-head"><span class="card-title">导入</span></div>
          <div class="card-body">
            <div class="section-title">冲突策略</div>
            <el-radio-group v-model="policy" class="policy-group">
              <el-radio value="keep" border>保留本地修改（推荐）</el-radio>
              <el-radio value="overwrite" border>以 CSV 为准</el-radio>
            </el-radio-group>
            <div class="tiny muted" style="line-height: 1.7; margin-top: 6px">
              {{
                policy === 'keep'
                  ? '新增行照常导入；已存在的公司、联系人、草稿、退订一律不动，手工改过的域名/状态/备注不会被覆盖。'
                  : '新增行照常导入；已存在公司的字段以 CSV 覆盖。联系人、草稿、退订仍只增不改。'
              }}
            </div>

            <div class="last-import">
              <div class="kv-label">上次导入</div>
              <template v-if="preview.lastImport">
                <div class="kv-value">
                  {{ format(preview.lastImport.at) }} · {{ preview.lastImport.policy === 'keep' ? '保留本地' : 'CSV 覆盖' }}
                </div>
                <div class="tiny muted">
                  公司 {{ preview.lastImport.companies }} · 联系人 {{ preview.lastImport.contacts }} ·
                  草稿 {{ preview.lastImport.messages }}
                </div>
              </template>
              <div v-else class="tiny muted">还没有导入记录。</div>
            </div>

            <div
              v-if="changeTotal > 0 && policy === 'keep'"
              class="issue warn"
              style="margin-top: 10px"
            >
              <span>⚠</span>
              <span>{{ changeTotal }} 家公司的字段与 CSV 不同；当前策略不会覆盖。</span>
            </div>

            <div v-for="warning in preview.warnings" :key="warning" class="issue warn">
              <span>⚠</span><span>{{ warning }}</span>
            </div>

            <el-button
              type="primary"
              style="width: 100%; margin-top: 12px"
              :loading="importing"
              @click="doImport"
            >
              开始导入{{ newTotal ? `（新增 ${newTotal} 行）` : '（没有新增行）' }}
            </el-button>
            <div class="tiny muted" style="margin-top: 8px; line-height: 1.7">
              CSV 是可选的批量导入格式。找邮箱、补联系人可以在商机库里完成，桌面端不依赖任何外部脚本或浏览器扩展。
            </div>
          </div>
        </section>
      </div>

    </template>

    <EmptyState
      v-else-if="!scanning"
      title="从 CSV 批量导入（可选）"
      text="已有 buyers / emails CSV 时，选择目录后点「扫描预览」，确认新增与变更后再导入；没有 CSV 也能手工新增商机、找邮箱。"
      :icon="FolderOpened"
    />
    <section v-if="doctor" class="card" style="margin-bottom: 14px">
      <div class="card-head">
        <span class="card-title">导入前检查</span>
        <span class="card-sub">只看本地文件与数据库；CSV 不是必填</span>
        <span class="spacer" />
        <span class="tiny muted">检查于 {{ format(doctor.checkedAt) }}</span>
      </div>
      <div class="card-body">
        <div class="check-grid">
          <div v-for="check in doctor.checks" :key="check.id" class="check-row">
            <span class="pill" :class="statusClass[check.status]">
              <span class="dot" />{{ statusText[check.status] }}
            </span>
            <div style="min-width: 0; flex: 1">
              <div class="check-label">{{ check.label }}</div>
              <div class="check-detail">{{ check.detail }}</div>
              <div v-if="check.hint" class="tiny muted" style="margin-top: 2px">{{ check.hint }}</div>
            </div>
          </div>
        </div>
        <div class="doctor-counts">
          <span>待补邮箱 <strong>{{ doctor.counts.readyWithDomain }}</strong></span>
          <span>待补域名 <strong>{{ doctor.counts.needsDomain }}</strong></span>
          <span>可联系邮箱 <strong>{{ doctor.counts.contacts }}</strong></span>
          <span>待审 <strong>{{ doctor.counts.pendingDrafts }}</strong></span>
          <span>退订 <strong>{{ doctor.counts.optouts }}</strong></span>
        </div>
      </div>
    </section>

  </div>
</template>

<style scoped>
.check-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px 18px;
}
.check-row {
  display: flex;
  gap: 9px;
  align-items: flex-start;
  padding: 8px 10px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 9px;
}
.check-row .pill {
  margin-top: 1px;
  flex: none;
}
.check-label {
  font-size: 12.5px;
  font-weight: 500;
}
.check-detail {
  font-size: 11.5px;
  color: var(--text-2);
  margin-top: 2px;
  word-break: break-all;
  line-height: 1.5;
}
.doctor-counts {
  display: flex;
  gap: 22px;
  flex-wrap: wrap;
  margin-top: 12px;
  padding-top: 12px;
  border-top: 1px solid var(--line);
  font-size: 11.5px;
  color: var(--text-3);
}
.doctor-counts strong {
  color: var(--text);
  font-size: 14px;
  margin-left: 4px;
  font-variant-numeric: tabular-nums;
}
.diff-block {
  padding: 14px 18px;
  border-top: 1px solid var(--line);
}
.diff-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 0;
  border-bottom: 1px dashed var(--line);
  flex-wrap: wrap;
}
.diff-row:last-child {
  border-bottom: 0;
}
.diff-name {
  font-size: 12.5px;
  font-weight: 500;
}
.policy-group {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: stretch;
}
.policy-group :deep(.el-radio) {
  margin-right: 0;
  height: auto;
  padding: 9px 12px;
}
.last-import {
  margin-top: 14px;
  padding: 10px 12px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 9px;
}
</style>
