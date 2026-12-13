<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Close, InfoFilled } from '@element-plus/icons-vue'

interface Tip {
  title: string
  text: string
}

const TIPS: Record<string, Tip> = {
  '/customs': {
    title: '海关数据怎么用',
    text: '先填一次易查云账号（之后自动登录、过期自动续期），再选 HS 编码和独立的开始/结束日期。查询消耗平台额度，导入商机库不消耗。',
  },
  '/companies': {
    title: '商机库怎么用',
    text: '先补官网域名，再找采购邮箱。只有精确匹配本域名的联系人（priority 1/2）能进入发送队列。',
  },
  '/queue': {
    title: '发送前先看预检',
    text: 'P1 本域采购联系人自动通过；P2 需要你逐封确认。预检里的红线项不处理，发送会被拦截。',
  },
  '/schedules': {
    title: '自动任务的前提',
    text: '顶部「一键流水线」会统一开启海关获客、自动发信和收件同步；缺易查云/SMTP/IMAP 会列出待配置项。',
  },
  '/inbox': {
    title: '回复和退订',
    text: '先点同步收件箱。回复、退信、退订会自动归类；退订地址会进入全局拦截，后续不会再发。',
  },
  '/templates': {
    title: '模板改动注意',
    text: '变量缺失或残留 TODO_ 的模板不能启用。改完先预览，确认公司名、联系人、产品句都渲染正常。',
  },
  '/settings': {
    title: '邮箱配置提示',
    text: 'SMTP 填的是邮箱授权码，不是网页登录密码。保存后先点「测试连接」，再回队列发信。',
  },
  '/data': {
    title: 'CSV 导入提示',
    text: 'CSV 适合补历史商机；重复公司只更新指标，不会重复创建。导入前先看模板列名和示例。',
  },
}

const route = useRoute()
const router = useRouter()
const hidden = ref(false)
const tip = computed(() => TIPS[route.path])

function storageKey(path: string): string {
  return `leadops.help.tip.${path}.v1`
}

function readHidden(path: string): boolean {
  try {
    return localStorage.getItem(storageKey(path)) === '1'
  } catch {
    return false
  }
}

watch(
  () => route.path,
  (path) => {
    hidden.value = readHidden(path)
  },
  { immediate: true },
)

function dismiss(): void {
  hidden.value = true
  try {
    localStorage.setItem(storageKey(route.path), '1')
  } catch {
    /* 本地存储不可用时只隐藏本次 */
  }
}
</script>

<template>
  <div v-if="tip && !hidden" class="page-tip" role="note">
    <el-icon class="tip-icon"><InfoFilled /></el-icon>
    <div class="tip-copy">
      <strong>{{ tip.title }}</strong>
      <span>{{ tip.text }}</span>
    </div>
    <button class="tip-link" @click="router.push('/guide')">查看使用指南</button>
    <button class="tip-close" title="不再显示本页提示" aria-label="关闭提示" @click="dismiss">
      <el-icon><Close /></el-icon>
    </button>
  </div>
</template>

<style scoped>
.page-tip {
  max-width: 1240px;
  margin: 0 auto 12px;
  min-height: 40px;
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 7px 10px 7px 12px;
  border: 1px solid var(--brand-line);
  background: var(--brand-soft);
  border-radius: 9px;
  color: var(--text-2);
}
.tip-icon {
  color: var(--brand);
  flex: none;
}
.tip-copy {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
  flex-wrap: wrap;
}
.tip-copy strong {
  color: var(--text);
  font-size: 12px;
  font-weight: 600;
  flex: none;
}
.tip-copy span {
  font-size: 11.5px;
  line-height: 1.45;
}
.tip-link {
  margin-left: auto;
  border: 0;
  background: transparent;
  color: var(--brand);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
  white-space: nowrap;
  padding: 2px 0;
}
.tip-link:hover {
  text-decoration: underline;
}
.tip-close {
  flex: none;
  width: 22px;
  height: 22px;
  border: 0;
  border-radius: 6px;
  background: transparent;
  color: var(--text-3);
  cursor: pointer;
  display: grid;
  place-items: center;
}
.tip-close:hover {
  background: color-mix(in srgb, var(--brand) 12%, transparent);
  color: var(--text);
}
</style>
