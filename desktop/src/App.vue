<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import {
  Bell,
  Connection,
  DataBoard,
  Document,
  FolderOpened,
  Message,
  Moon,
  OfficeBuilding,
  Promotion,
  QuestionFilled,
  Refresh,
  Setting,
  Sunny,
  Timer,
} from '@element-plus/icons-vue'
import dayjs from 'dayjs'
import { useAppStore } from '@/stores/app'
import PageTip from '@/components/PageTip.vue'
import { api, usingMockApi } from '@/api'
import { errorText } from '@/api'

const route = useRoute()
const router = useRouter()
const store = useAppStore()

const navs = [
  { to: '/', label: '概览', icon: DataBoard },
  { to: '/companies', label: '商机库', icon: OfficeBuilding },
  { to: '/customs', label: '海关数据', icon: Connection },
  { to: '/queue', label: '待审队列', icon: Promotion },
  { to: '/schedules', label: '定时任务', icon: Timer },
  { to: '/inbox', label: '收件箱', icon: Message, badge: true },
  { to: '/templates', label: '模板', icon: Document },
  { to: '/data', label: '数据同步', icon: FolderOpened },
  { to: '/settings', label: '设置', icon: Setting },
  { to: '/guide', label: '使用指南', icon: QuestionFilled },
]

const title = computed(() => (route.meta.title as string) || '商机运营台')
const subtitle = computed(() => (route.meta.subtitle as string) || '')
const fixed = computed(() => Boolean(route.meta.fixed))
const dbName = computed(() => {
  const value = store.info?.dbPath || ''
  const parts = value.split(/[\\/]/)
  return parts[parts.length - 1] || 'leads.db'
})

const syncClass = computed(() => {
  if (store.syncing || store.sync?.running) return 'busy'
  if (store.sync?.ok === true) return 'ok'
  return ''
})
const syncText = computed(() => {
  if (store.syncing || store.sync?.running) return '同步中…'
  if (store.sync?.lastRun) return `已同步 ${dayjs(store.sync.lastRun).format('HH:mm')}`
  return '未同步'
})

let offUnread: (() => void) | undefined
let offSync: (() => void) | undefined

onMounted(async () => {
  await store.bootstrap()
  offUnread = api.events.onUnread((value) => store.setUnread(Number(value) || 0))
  offSync = api.events.onSyncState((state) => store.setSync(state))
})
onUnmounted(() => {
  offUnread?.()
  offSync?.()
})

async function syncNow(): Promise<void> {
  try {
    await store.syncNow()
    await store.refreshInfo()
    ElMessage.success('收件箱同步完成')
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}
</script>

<template>
  <div class="app-shell">
    <aside class="sidebar">
      <div class="brand">
        <div class="brand-mark">
          <svg width="19" height="19" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect x="4" y="13" width="3.6" height="7" rx="1.2" fill="#fff" opacity="0.92" />
            <rect x="10.2" y="9" width="3.6" height="11" rx="1.2" fill="#fff" opacity="0.96" />
            <rect x="16.4" y="4.5" width="3.6" height="15.5" rx="1.2" fill="#fff" />
            <circle cx="18.2" cy="17.4" r="1.6" fill="#5eead4" />
          </svg>
        </div>
        <div>
          <div class="brand-name">商机运营台</div>
          <div class="brand-sub">Xanthate Lead Ops</div>
        </div>
      </div>

      <nav class="nav">
        <div class="nav-section">工作区</div>
        <router-link v-for="item in navs" :key="item.to" :to="item.to" class="nav-item">
          <el-icon><component :is="item.icon" /></el-icon>
          <span>{{ item.label }}</span>
          <span v-if="item.badge && store.unread" class="nav-count">{{ store.unread > 99 ? '99+' : store.unread }}</span>
        </router-link>
      </nav>

      <div class="sidebar-foot">
        <span class="tier-chip">
          <span style="width: 5px; height: 5px; border-radius: 50%; background: #5eead4" />
          平衡档 · priority 1 自动通过
        </span>
        <div class="sidebar-meta">
          单日上限 {{ store.info?.dailyLimit ?? 30 }} 封<br />
          {{ dbName }}
        </div>
      </div>
    </aside>

    <main class="main">
      <header class="topbar">
        <div style="min-width: 0">
          <div class="page-title">{{ title }}</div>
          <div class="page-sub">{{ subtitle }}</div>
        </div>
        <div class="top-actions">
          <span v-if="usingMockApi" class="pill plain" title="浏览器预览：数据来自内置样例">演示数据</span>
          <span class="sync-chip">
            <span class="sync-dot" :class="syncClass" />{{ syncText }}
          </span>
          <button class="icon-btn" title="同步收件箱" @click="syncNow">
            <el-icon><Refresh /></el-icon>
          </button>
          <button class="icon-btn" title="收件箱" @click="router.push('/inbox')">
            <el-icon><Bell /></el-icon>
            <span v-if="store.unread" class="bell-badge">{{ store.unread > 99 ? '99+' : store.unread }}</span>
          </button>
          <button class="icon-btn" title="使用指南" @click="router.push('/guide')">
            <el-icon><QuestionFilled /></el-icon>
          </button>
          <button class="icon-btn" :title="store.theme === 'dark' ? '切到浅色' : '切到深色'" @click="store.toggleTheme()">
            <el-icon><component :is="store.theme === 'dark' ? Sunny : Moon" /></el-icon>
          </button>
        </div>
      </header>

      <div class="content" :class="{ 'content-fixed': fixed }">
        <PageTip />
        <router-view v-slot="{ Component }">
          <transition name="fade" mode="out-in">
            <component :is="Component" />
          </transition>
        </router-view>
      </div>
    </main>
  </div>
</template>
