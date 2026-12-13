<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Connection, Key, Search, Upload } from '@element-plus/icons-vue'
import dayjs from 'dayjs'
import { api, errorText, unwrap } from '@/api'
import type {
  CustomsAuthStatus,
  CustomsBuyerRow,
  CustomsImportResult,
  CustomsQueryInput,
  CustomsQueryResult,
  CustomsRunRow,
} from '@shared/types'
import StatCard from '@/components/StatCard.vue'

const router = useRouter()
const auth = ref<CustomsAuthStatus | null>(null)
const authLoading = ref(false)
const loginLoading = ref(false)
const querying = ref(false)
const importing = ref(false)
const quotaAcknowledged = ref(false)
const result = ref<CustomsQueryResult | null>(null)
const selected = ref<CustomsBuyerRow[]>([])
const runs = ref<CustomsRunRow[]>([])
const importResult = ref<CustomsImportResult | null>(null)
const accountSaving = ref(false)
const editingAccount = ref(false)

const accountForm = reactive({ user: '', password: '' })

function maskAccount(user: string): string {
  const text = String(user || '').trim()
  if (!text) return ''
  if (text.includes('@')) {
    const [local, domain] = text.split('@')
    return `${local.slice(0, 1)}***@${domain}`
  }
  if (/^\d{7,}$/.test(text)) return `${text.slice(0, 3)}****${text.slice(-2)}`
  if (text.length <= 4) return `${text.slice(0, 1)}***`
  return `${text.slice(0, 3)}***${text.slice(-1)}`
}

const maskedUser = computed(() => maskAccount(auth.value?.user || ''))

const authPill = computed<{ cls: string; text: string }>(() => {
  if (!auth.value) return { cls: 'warn', text: '检查中' }
  if (auth.value.loggedIn) {
    return {
      cls: 'ok',
      text: auth.value.mode === 'account' ? '已登录 · 自动' : '已登录 · 手动',
    }
  }
  return { cls: auth.value.error ? 'danger' : 'warn', text: '未登录' }
})

const accountTitle = computed(() => {
  const current = auth.value
  if (!current) return '正在检查易查云登录状态'
  if (current.loggedIn && current.mode === 'account') return '已用保存的账号自动登录'
  if (current.loggedIn) return '窗口登录的会话仍然有效'
  if (current.accountConfigured && current.autoLogin) return '账号已保存，自动登录没有成功'
  return '账号已保存，自动登录已关闭'
})

const form = reactive({
  hsCode: '29309020',
  countryCode: '',
  limit: 300,
})
const dateFrom = ref(dayjs().subtract(1, 'year').format('YYYY-MM-DD'))
const dateTo = ref(dayjs().format('YYYY-MM-DD'))

function disableStartDate(date: Date): boolean {
  return dayjs(date).format('YYYY-MM-DD') > dateTo.value
}

function disableEndDate(date: Date): boolean {
  return dayjs(date).format('YYYY-MM-DD') < dateFrom.value
}

function resetRecentYear(): void {
  dateTo.value = dayjs().format('YYYY-MM-DD')
  dateFrom.value = dayjs().subtract(1, 'year').format('YYYY-MM-DD')
}

const countries = [
  { code: 'PE', name: '秘鲁' },
  { code: 'CL', name: '智利' },
  { code: 'BR', name: '巴西' },
  { code: 'AR', name: '阿根廷' },
  { code: 'MX', name: '墨西哥' },
  { code: 'US', name: '美国' },
  { code: 'CA', name: '加拿大' },
  { code: 'AU', name: '澳大利亚' },
  { code: 'ZA', name: '南非' },
  { code: 'GH', name: '加纳' },
  { code: 'TZ', name: '坦桑尼亚' },
  { code: 'CD', name: '刚果金' },
  { code: 'ZM', name: '赞比亚' },
  { code: 'ID', name: '印度尼西亚' },
  { code: 'PH', name: '菲律宾' },
  { code: 'VN', name: '越南' },
  { code: 'IN', name: '印度' },
  { code: 'TR', name: '土耳其' },
  { code: 'RU', name: '俄罗斯' },
  { code: 'KZ', name: '哈萨克斯坦' },
  { code: 'UZ', name: '乌兹别克斯坦' },
  { code: 'MN', name: '蒙古' },
  { code: 'SA', name: '沙特阿拉伯' },
  { code: 'AE', name: '阿联酋' },
  { code: 'DE', name: '德国' },
  { code: 'ES', name: '西班牙' },
  { code: 'PL', name: '波兰' },
  { code: 'BG', name: '保加利亚' },
]

const totalAmount = computed(() =>
  (result.value?.rows || []).reduce((sum, row) => sum + (Number(row.amountUsd) || 0), 0),
)
const countryCount = computed(
  () => new Set((result.value?.rows || []).map((row) => row.country).filter(Boolean)).size,
)

const money = (value: number): string =>
  new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(Number(value) || 0)

const rangeText = computed(() => {
  if (!result.value) return ''
  return `${result.value.query.dateFrom} ~ ${result.value.query.dateTo}`
})

async function loadAuth(): Promise<void> {
  authLoading.value = true
  try {
    auth.value = await unwrap(api.customs.status())
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    authLoading.value = false
  }
}

async function loadHistory(): Promise<void> {
  try {
    runs.value = await unwrap(api.customs.history())
  } catch {
    /* 历史失败不影响查询 */
  }
}

async function login(): Promise<void> {
  loginLoading.value = true
  try {
    const ok = await unwrap(api.customs.login())
    await loadAuth()
    if (ok) ElMessage.success('易查云已登录')
    else ElMessage.warning('登录未完成；完成易查云登录后回到本页刷新')
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    loginLoading.value = false
  }
}

async function logout(): Promise<void> {
  try {
    await ElMessageBox.confirm('退出后自动登录会关闭（账号仍保存在本机，可一键重新开启）。继续？', '退出易查云', {
      confirmButtonText: '退出',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch {
    return
  }
  try {
    auth.value = await unwrap(api.customs.logout())
    result.value = null
    ElMessage.success('已退出易查云')
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function saveAccount(): Promise<void> {
  const user = accountForm.user.trim()
  if (!user) {
    ElMessage.warning('请先填易查云账号')
    return
  }
  if (!accountForm.password) {
    ElMessage.warning('请先填易查云密码')
    return
  }
  accountSaving.value = true
  try {
    auth.value = await unwrap(
      api.customs.saveAccount({ user, password: accountForm.password }),
    )
    accountForm.password = ''
    editingAccount.value = false
    ElMessage.success('账号已验证并保存，之后会自动登录')
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    accountSaving.value = false
  }
}

async function verifyAccount(): Promise<void> {
  loginLoading.value = true
  try {
    auth.value = await unwrap(api.customs.autoLogin())
    ElMessage.success('账号可用，已自动登录')
  } catch (error) {
    ElMessage.error(errorText(error))
    await loadAuth()
  } finally {
    loginLoading.value = false
  }
}

function startEditAccount(): void {
  accountForm.user = auth.value?.user || ''
  accountForm.password = ''
  editingAccount.value = true
}

async function forgetAccount(): Promise<void> {
  try {
    await ElMessageBox.confirm(
      '忘记账号会删除本机保存的易查云账号密码，之后需要重新填写。继续？',
      '忘记易查云账号',
      { confirmButtonText: '忘记账号', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  try {
    auth.value = await unwrap(api.customs.forgetAccount())
    accountForm.user = ''
    accountForm.password = ''
    editingAccount.value = false
    result.value = null
    ElMessage.success('已删除保存的易查云账号')
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function runQuery(): Promise<void> {
  const hsCode = form.hsCode.replace(/\D/g, '')
  if (hsCode.length < 6 || hsCode.length > 10) {
    ElMessage.warning('HS 编码应为 6–10 位数字')
    return
  }
  if (!dateFrom.value || !dateTo.value) {
    ElMessage.warning('请选择开始和结束日期')
    return
  }
  if (dateFrom.value > dateTo.value) {
    ElMessage.warning('结束日期不能早于开始日期')
    return
  }
  if (!auth.value?.loggedIn) {
    ElMessage.warning('请先在「易查云连接」填账号（或点窗口登录）')
    return
  }
  if (!quotaAcknowledged.value) {
    try {
      await ElMessageBox.confirm(
        '查询会消耗易查云「全球贸易」查询额度/积分，具体以平台计费为准。确认继续？',
        '查询会消耗易查云额度',
        { confirmButtonText: '继续查询', cancelButtonText: '取消', type: 'warning' },
      )
      quotaAcknowledged.value = true
    } catch {
      return
    }
  }

  const input: CustomsQueryInput = {
    hsCode,
    countryCode: form.countryCode || undefined,
    dateFrom: dateFrom.value,
    dateTo: dateTo.value,
    limit: form.limit,
  }
  querying.value = true
  importResult.value = null
  selected.value = []
  try {
    result.value = await unwrap(api.customs.query(input))
    ElMessage.success(
      result.value.rows.length
        ? `抓到 ${result.value.rows.length} 家采购商`
        : '平台没有返回采购商，换个 HS/国家/时间再试',
    )
    await loadHistory()
  } catch (error) {
    ElMessage.error(errorText(error))
    await loadAuth()
  } finally {
    querying.value = false
  }
}

function onSelectionChange(rows: CustomsBuyerRow[]): void {
  selected.value = rows
}

async function importRows(): Promise<void> {
  if (!result.value) return
  if (!selected.value.length) {
    ElMessage.warning('先勾选要导入的采购商')
    return
  }
  importing.value = true
  try {
    const query: CustomsQueryInput = {
      hsCode: result.value.query.hsCode,
      countryCode: result.value.query.countryCode,
      dateFrom: result.value.query.dateFrom,
      dateTo: result.value.query.dateTo,
      limit: result.value.query.limit,
    }
    const rows = selected.value.map((row) => ({
      merchantId: row.merchantId,
      name: row.name,
      country: row.country,
      count: row.count,
      amountUsd: row.amountUsd,
      lastDate: row.lastDate,
    }))
    const imported = await unwrap(api.customs.import({ query, rows }))
    importResult.value = imported
    ElMessage.success(
      `导入完成：新增 ${imported.inserted}，更新 ${imported.updated}，跳过 ${imported.skipped}`,
    )
    await Promise.all([loadHistory(), loadAuth()])
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    importing.value = false
  }
}

function goCompanies(): void {
  void router.push('/companies?status=needs_domain')
}

function runStatusClass(status: string): string {
  return status === 'ok' ? 'ok' : 'danger'
}

onMounted(async () => {
  await Promise.all([loadAuth(), loadHistory()])
})
</script>

<template>
  <div class="content-inner">
    <section class="card auth-card">
      <div class="card-head">
        <span class="card-title">易查云连接</span>
        <span class="spacer" />
        <span v-if="authLoading" class="tiny muted">检查中…</span>
        <span v-else class="pill" :class="authPill.cls">
          <span class="dot" />{{ authPill.text }}
        </span>
      </div>

      <div v-if="auth?.accountConfigured && !editingAccount" class="card-body auth-row">
        <div class="auth-icon"><el-icon><Connection /></el-icon></div>
        <div class="auth-copy">
          <div class="auth-title">{{ accountTitle }}</div>
          <div class="tiny muted auth-desc">
            账号 <b>{{ maskedUser }}</b> ·
            <template v-if="auth.autoLogin">
              密码用系统安全存储加密保存在本机，只用来换取易查云 token；token 快过期或有请求被拒时会自动重登，
              不用再登录窗口。
              <span v-if="auth.expiresAt">
                当前 token 可用到 {{ dayjs(auth.expiresAt).format('MM-DD HH:mm') }}。
              </span>
            </template>
            <template v-else>
              自动登录已关闭，当前{{ auth.loggedIn ? '用的是窗口登录会话' : '未登录' }}；点「开启自动登录」
              恢复自动换取 token。
            </template>
          </div>
        </div>
        <span class="spacer" />
        <div class="auth-actions">
          <el-button
            v-if="auth.autoLogin"
            :icon="Key"
            :loading="loginLoading"
            @click="verifyAccount"
          >
            重新验证
          </el-button>
          <el-button
            v-else
            type="primary"
            :icon="Key"
            :loading="loginLoading"
            @click="verifyAccount"
          >
            开启自动登录
          </el-button>
          <el-button v-if="auth.autoLogin" :loading="authLoading" @click="logout">退出登录</el-button>
          <el-button v-else :loading="loginLoading" @click="login">窗口登录</el-button>
          <el-button link type="primary" @click="startEditAccount">更换账号</el-button>
          <el-button link type="danger" @click="forgetAccount">忘记账号</el-button>
        </div>
      </div>

      <div v-else class="card-body">
        <div class="auth-row">
          <div class="auth-icon"><el-icon><Connection /></el-icon></div>
          <div class="auth-copy">
            <div class="auth-title">
              {{ editingAccount ? '更换易查云账号' : '填一次账号，之后自动登录' }}
            </div>
            <div class="tiny muted auth-desc">
              账号密码只保存在本机（系统安全存储加密，不写日志、不经过对话），每次用它换易查云
              token；token 过期自动重登，不用再登录窗口。查询会消耗平台额度。
            </div>
          </div>
        </div>
        <div class="account-form">
          <el-input
            v-model="accountForm.user"
            placeholder="易查云账号（手机号 / 邮箱）"
            clearable
            autocomplete="username"
          />
          <el-input
            v-model="accountForm.password"
            type="password"
            show-password
            placeholder="易查云密码"
            autocomplete="current-password"
            @keyup.enter="saveAccount"
          />
          <el-button type="primary" :icon="Key" :loading="accountSaving" @click="saveAccount">
            保存并自动登录
          </el-button>
        </div>
        <div class="auth-foot">
          <template v-if="editingAccount">
            <el-button link @click="editingAccount = false">取消</el-button>
            <span class="tiny muted">不填新账号的话，原账号继续用。</span>
          </template>
          <template v-else>
            <el-button v-if="!auth?.loggedIn" link type="primary" :loading="loginLoading" @click="login">
              改用登录窗口（微信扫码 / 验证码）
            </el-button>
            <el-button v-else link type="danger" @click="logout">退出窗口登录</el-button>
            <span class="tiny muted">窗口登录的会话重启后失效，保存账号才是长期方案。</span>
          </template>
        </div>
      </div>

      <div v-if="auth?.error" class="auth-error">
        <el-alert type="error" :closable="false" show-icon>{{ auth.error }}</el-alert>
      </div>
    </section>

    <section class="card" style="margin-top: 14px">
      <div class="card-head">
        <span class="card-title">查海外采购商</span>
        <span class="card-sub">中国出口记录 · HS 编码 + 目的国 + 时间</span>
        <span class="spacer" />
        <span class="pill info"><span class="dot" />采购商聚合</span>
      </div>
      <div class="card-body">
        <el-form label-position="top" class="query-form">
          <div class="query-grid">
            <el-form-item label="HS 编码">
              <el-input v-model="form.hsCode" placeholder="29309020" clearable>
                <template #prepend>HS</template>
              </el-input>
            </el-form-item>
            <el-form-item label="目的国（可选）">
              <el-select v-model="form.countryCode" filterable clearable placeholder="全部国家" style="width: 100%">
                <el-option v-for="item in countries" :key="item.code" :label="`${item.name} · ${item.code}`" :value="item.code" />
              </el-select>
            </el-form-item>
            <el-form-item label="日期范围">
              <div class="date-range-row">
                <el-date-picker
                  v-model="dateFrom"
                  type="date"
                  value-format="YYYY-MM-DD"
                  placeholder="开始日期"
                  :clearable="false"
                  :disabled-date="disableStartDate"
                  class="date-range-input"
                />
                <span class="date-range-sep">至</span>
                <el-date-picker
                  v-model="dateTo"
                  type="date"
                  value-format="YYYY-MM-DD"
                  placeholder="结束日期"
                  :clearable="false"
                  :disabled-date="disableEndDate"
                  class="date-range-input"
                />
                <el-button link type="primary" size="small" @click="resetRecentYear">近12个月</el-button>
              </div>
            </el-form-item>
            <el-form-item label="抓取数量">
              <el-select v-model="form.limit" style="width: 100%">
                <el-option :value="100" label="100 家" />
                <el-option :value="300" label="300 家（推荐）" />
                <el-option :value="500" label="500 家" />
                <el-option :value="1000" label="1000 家（更耗额度）" />
              </el-select>
            </el-form-item>
          </div>
        </el-form>
        <div class="query-actions">
          <span class="tiny muted">查询消耗易查云额度；导入不消耗额度。</span>
          <span class="spacer" />
          <el-button
            type="primary"
            :icon="Search"
            :loading="querying"
            :disabled="!auth?.loggedIn"
            @click="runQuery"
          >
            查询海外采购商
          </el-button>
        </div>
      </div>
    </section>

    <template v-if="result">
      <div class="stat-grid" style="margin-top: 14px">
        <StatCard label="匹配采购商" :value="result.total" foot="平台返回的总条数" />
        <StatCard label="本次抓取" :value="result.rows.length" :foot="`上限 ${result.query.limit} 家`" />
        <StatCard label="采购额合计" :value="money(totalAmount)" foot="已抓取样本合计" />
        <StatCard label="覆盖国家" :value="countryCount" foot="按采购商国家去重" />
      </div>

      <section class="card" style="margin-top: 14px">
        <div class="card-head">
          <span class="card-title">采购商</span>
          <span class="card-sub">HS {{ result.query.hsCode }} · {{ rangeText }}</span>
          <span class="spacer" />
          <span class="pill" :class="result.source === 'merchant' ? 'info' : 'warn'">
            <span class="dot" />{{ result.source === 'merchant' ? '采购商聚合' : '贸易明细汇总' }}
          </span>
        </div>
        <div class="card-body">
          <el-alert
            v-if="result.warnings.length"
            type="warning"
            :closable="false"
            show-icon
            style="margin-bottom: 12px"
          >
            <div v-for="(warning, index) in result.warnings" :key="index" class="tiny">{{ warning }}</div>
          </el-alert>

          <el-table
            :data="result.rows"
            size="small"
            style="width: 100%"
            max-height="420"
            :row-key="(row: CustomsBuyerRow) => row.merchantId || `${row.name}-${row.country}`"
            @selection-change="onSelectionChange"
          >
            <el-table-column type="selection" width="44" />
            <el-table-column label="采购商" min-width="270">
              <template #default="{ row }">
                <div>{{ row.name }}</div>
                <div class="tiny muted">{{ row.merchantId ? `商户 ID ${row.merchantId}` : '无商户 ID' }}</div>
              </template>
            </el-table-column>
            <el-table-column label="国家" prop="country" width="120" />
            <el-table-column label="票数" prop="count" width="86" align="right" />
            <el-table-column label="采购额（USD）" width="130" align="right">
              <template #default="{ row }"><span class="num">{{ money(row.amountUsd) }}</span></template>
            </el-table-column>
            <el-table-column label="最近一票" width="110">
              <template #default="{ row }">
                <span class="tiny muted">{{ row.lastDate || '—' }}</span>
              </template>
            </el-table-column>
            <template #empty>
              <div class="tiny muted" style="padding: 18px">没有采购商记录。</div>
            </template>
          </el-table>

          <div class="result-actions">
            <span class="tiny muted">已选 {{ selected.length }} 家 · 导入后为「待补域名」，可在商机库补官网后找邮箱</span>
            <span class="spacer" />
            <el-button
              type="primary"
              :icon="Upload"
              :loading="importing"
              :disabled="!selected.length"
              @click="importRows"
            >
              导入到商机库
            </el-button>
          </div>

          <el-alert
            v-if="importResult"
            type="success"
            :closable="false"
            show-icon
            style="margin-top: 12px"
          >
            <template #title>
              已新增 {{ importResult.inserted }} 家，更新 {{ importResult.updated }} 家，跳过
              {{ importResult.skipped }} 家。
              <el-button link type="primary" @click="goCompanies">去商机库补域名</el-button>
            </template>
          </el-alert>
        </div>
      </section>
    </template>

    <section class="card" style="margin-top: 14px">
      <div class="card-head">
        <span class="card-title">最近导入</span>
        <span class="spacer" />
        <span class="tiny muted">最多保留最近 10 次</span>
      </div>
      <div class="card-body flush">
        <el-table :data="runs" size="small" style="width: 100%">
          <el-table-column label="时间" width="150">
            <template #default="{ row }"><span class="tiny muted">{{ dayjs(row.createdAt).format('MM-DD HH:mm') }}</span></template>
          </el-table-column>
          <el-table-column label="HS" prop="hsCode" width="110" />
          <el-table-column label="国家" prop="countryCode" width="80">
            <template #default="{ row }">{{ row.countryCode || '全部' }}</template>
          </el-table-column>
          <el-table-column label="时间范围" min-width="190">
            <template #default="{ row }"><span class="tiny muted">{{ row.dateFrom }} ~ {{ row.dateTo }}</span></template>
          </el-table-column>
          <el-table-column label="抓取 / 新增 / 更新" width="160">
            <template #default="{ row }">{{ row.fetched }} / {{ row.inserted }} / {{ row.updated }}</template>
          </el-table-column>
          <el-table-column label="状态" width="80">
            <template #default="{ row }">
              <span class="pill" :class="runStatusClass(row.status)"><span class="dot" />{{ row.status === 'ok' ? '成功' : '失败' }}</span>
            </template>
          </el-table-column>
          <template #empty>
            <div class="tiny muted" style="padding: 18px">还没有导入记录。填好账号自动登录后查询并导入采购商。</div>
          </template>
        </el-table>
      </div>
    </section>
  </div>
</template>

<style scoped>
.auth-card .auth-row {
  display: flex;
  align-items: flex-start;
  gap: 14px;
}
.auth-icon {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: var(--brand-bg);
  color: var(--brand);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 19px;
  flex: none;
}
.auth-copy {
  min-width: 0;
}
.auth-title {
  font-size: 13.5px;
  font-weight: 600;
}
.auth-desc {
  margin-top: 4px;
  line-height: 1.7;
}
.auth-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  flex-wrap: wrap;
  gap: 6px;
  flex: none;
  margin-left: auto;
}
.auth-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}
.account-form {
  display: grid;
  grid-template-columns: minmax(0, 320px) minmax(0, 260px) auto;
  align-items: center;
  gap: 10px;
  margin-top: 14px;
}
.account-form :deep(.el-input__wrapper) {
  width: 100%;
}
.account-form :deep(.el-button) {
  justify-self: start;
}
.auth-foot {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 8px;
}
.auth-foot :deep(.el-button + .el-button) {
  margin-left: 0;
}
.auth-error {
  padding: 0 18px 16px;
}
.query-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr) minmax(0, 2.1fr) minmax(0, 0.9fr);
  gap: 14px;
}
.query-grid :deep(.el-form-item) {
  margin-bottom: 0;
}
.date-range-row {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-width: 0;
}
.date-range-input {
  flex: 1;
  min-width: 0;
}
.date-range-sep {
  color: var(--text-3);
  font-size: 12px;
  flex: none;
}
.query-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px solid var(--line);
}
.result-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
}
</style>
