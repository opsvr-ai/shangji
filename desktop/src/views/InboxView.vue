<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Message, Search } from '@element-plus/icons-vue'
import dayjs from 'dayjs'
import { api, errorText, unwrap } from '@/api'
import type { InboundRow } from '@shared/types'
import StatusPill from '@/components/StatusPill.vue'
import EmptyState from '@/components/EmptyState.vue'

type FilterKey = 'all' | 'unread' | 'reply' | 'bounce' | 'unsubscribe' | 'auto'

const filters: { key: FilterKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'unread', label: '未读' },
  { key: 'reply', label: '回复' },
  { key: 'bounce', label: '退信' },
  { key: 'unsubscribe', label: '退订' },
  { key: 'auto', label: '自动' },
]

const rows = ref<InboundRow[]>([])
const counts = ref<Record<string, number>>({})
const current = ref<InboundRow | null>(null)
const route = useRoute()
function initialFilter(): FilterKey {
  const value = String(route.query.category || '')
  return filters.some((item) => item.key === value) ? (value as FilterKey) : 'all'
}
const filter = ref<FilterKey>(initialFilter())
const keyword = ref('')
const syncing = ref(false)
const loading = ref(false)

let searchTimer: number | undefined

function ago(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime()
  const minutes = Math.round(diff / 60000)
  if (minutes < 1) return '刚刚'
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  return `${Math.round(hours / 24)} 天前`
}

function countOf(key: FilterKey): number {
  if (key === 'all') return counts.value.all ?? 0
  if (key === 'unread') return counts.value.unread ?? 0
  return counts.value[key] ?? 0
}

async function load(keepCurrent = true): Promise<void> {
  loading.value = true
  try {
    const category = filter.value === 'all' || filter.value === 'unread' ? '' : filter.value
    const result = await unwrap(
      api.inbox.list({
        category,
        unreadOnly: filter.value === 'unread',
        q: keyword.value.trim(),
        page: 1,
        pageSize: 100,
      }),
    )
    rows.value = result.rows
    counts.value = await unwrap(api.inbox.counts())
    if (keepCurrent && current.value) {
      const found = rows.value.find((item) => item.id === current.value?.id)
      if (found) current.value = found
      else current.value = null
    }
    if (!current.value && rows.value.length) await open(rows.value[0])
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    loading.value = false
  }
}

async function open(item: InboundRow): Promise<void> {
  current.value = { ...item }
  if (!item.isRead) {
    try {
      await api.inbox.markRead(item.id, true)
      item.isRead = true
      counts.value = await unwrap(api.inbox.counts())
    } catch {
      /* 标已读失败不阻塞阅读 */
    }
  }
}

async function toggleRead(): Promise<void> {
  if (!current.value) return
  const next = !current.value.isRead
  try {
    await api.inbox.markRead(current.value.id, next)
    current.value.isRead = next
    const target = rows.value.find((row) => row.id === current.value?.id)
    if (target) target.isRead = next
    counts.value = await unwrap(api.inbox.counts())
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function optout(): Promise<void> {
  if (!current.value) return
  try {
    await ElMessageBox.confirm(
      `把 ${current.value.fromEmail} 加入退订名单？之后不会再给它发任何邮件。`,
      '加入退订',
      { confirmButtonText: '加入退订', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  try {
    await unwrap(api.inbox.optout(current.value.fromEmail, current.value.contactId ?? undefined))
    ElMessage.success('已加入退订名单，后续发送会跳过该邮箱')
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function sync(): Promise<void> {
  syncing.value = true
  try {
    const payload = await unwrap(api.inbox.sync())
    if (payload && 'ok' in payload && payload.ok === false) {
      ElMessage.warning(('detail' in payload && String(payload.detail)) || '同步失败，检查 IMAP 配置')
      return
    }
    await load()
    ElMessage.success('收件箱已同步')
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    syncing.value = false
  }
}

function changeFilter(key: FilterKey): void {
  filter.value = key
  current.value = null
  void load(false)
}

function scheduleSearch(): void {
  window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => void load(true), 300)
}

onMounted(() => void load(false))
</script>

<template>
  <div class="pane-split">
    <section class="pane">
      <div class="pane-head">
        <div class="seg" style="flex-wrap: wrap">
          <button
            v-for="item in filters"
            :key="item.key"
            class="seg-btn"
            :class="{ active: filter === item.key }"
            @click="changeFilter(item.key)"
          >
            {{ item.label }}
            <span class="seg-count">{{ countOf(item.key) }}</span>
          </button>
        </div>
      </div>
      <div class="pane-head" style="padding-top: 0; border-top: 0">
        <el-input
          v-model="keyword"
          size="small"
          placeholder="搜索主题 / 发件人 / 摘要"
          :prefix-icon="Search"
          clearable
          @input="scheduleSearch"
          @clear="scheduleSearch"
        />
      </div>
      <div v-loading="loading" class="pane-scroll">
        <div
          v-for="item in rows"
          :key="item.id"
          class="inbox-item"
          :class="{ active: current?.id === item.id, unread: !item.isRead }"
          @click="open(item)"
        >
          <span v-if="!item.isRead" class="inbox-unread-dot" />
          <div style="min-width: 0; flex: 1">
            <div class="inbox-subject">{{ item.subject || '(无主题)' }}</div>
            <div class="inbox-from">{{ item.companyName || item.fromName || item.fromEmail }}</div>
            <div class="inbox-meta">
              <StatusPill kind="inbound" :value="item.category" />
              <span>{{ ago(item.receivedAt) }}</span>
              <span v-if="item.isRead" class="muted">· 已读</span>
            </div>
          </div>
        </div>
        <EmptyState
          v-if="!rows.length && !loading"
          title="没有匹配的邮件"
          text="点右上角「同步收件箱」，或换个分类/关键词。"
        />
      </div>
    </section>

    <section class="pane">
      <template v-if="current">
        <div class="inbox-detail-head">
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap">
            <StatusPill kind="inbound" :value="current.category" />
            <span class="tiny muted">{{ dayjs(current.receivedAt).format('YYYY-MM-DD HH:mm') }}</span>
            <span v-if="current.companyName" class="pill plain">{{ current.companyName }}</span>
          </div>
          <div class="detail-subject">{{ current.subject || '(无主题)' }}</div>
          <div class="tiny muted">
            {{ current.fromName || '未知发件人' }} ·
            <span class="mono">{{ current.fromEmail }}</span>
          </div>
        </div>
        <div class="inbox-detail-body">
          <pre class="detail-body">{{ current.body || current.snippet }}</pre>
        </div>
        <div class="inbox-detail-actions">
          <el-button size="small" @click="toggleRead">{{ current.isRead ? '标为未读' : '标为已读' }}</el-button>
          <el-button size="small" type="danger" plain @click="optout">加入退订</el-button>
          <span style="flex: 1" />
          <el-button size="small" :loading="syncing" @click="sync">同步收件箱</el-button>
        </div>
      </template>
      <EmptyState
        v-else
        title="选择一封邮件"
        text="左侧点开一封，这里显示正文与归类结果。"
        :icon="Message"
      />
    </section>
  </div>
</template>

<style scoped>
.detail-subject {
  font-size: 15px;
  font-weight: 600;
  line-height: 1.45;
  margin: 10px 0 6px;
  word-break: break-word;
}
.detail-body {
  margin: 0;
  white-space: pre-wrap;
  font: 12.5px/1.85 var(--mono);
  color: var(--text-2);
  word-break: break-word;
}
</style>
