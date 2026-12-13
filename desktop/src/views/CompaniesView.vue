<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { Search } from '@element-plus/icons-vue'
import { api, errorText, unwrap } from '@/api'
import type { CompanyFacets, CompanyListRow, ContactRow, EmailCandidate, FindEmailsResult } from '@shared/types'
import { STATUS_LABEL } from '@shared/constants'
import StatusPill from '@/components/StatusPill.vue'

const route = useRoute()
const rows = ref<CompanyListRow[]>([])
const total = ref(0)
const loading = ref(false)
const facets = ref<CompanyFacets>({ countries: [], natures: [], statuses: [], total: 0 })
const page = ref(1)
const pageSize = ref(30)

const filters = reactive({
  q: String(route.query.q || ''),
  status: String(route.query.status || ''),
  country: '',
  nature: '',
  hasDomain: '' as '' | 'yes' | 'no',
  onlyWithContacts: false,
})

const drawer = ref(false)
const current = ref<CompanyListRow | null>(null)
const contacts = ref<ContactRow[]>([])
const contactFilter = ref<'all' | 'p1'>('all')
const contactQuery = ref('')
const visibleContacts = computed(() => {
  let list = contacts.value
  if (contactFilter.value === 'p1') list = list.filter((item) => item.priority === 1)
  const keyword = contactQuery.value.trim().toLowerCase()
  if (keyword) {
    list = list.filter((item) =>
      [item.name, item.email, item.title].some((value) => String(value || '').toLowerCase().includes(keyword)),
    )
  }
  return list.slice(0, 150)
})
const contactOpen = ref(false)
const contactSaving = ref(false)
const contactForm = reactive({
  id: 0,
  email: '',
  name: '',
  title: '',
  priority: 2,
  linkedin: '',
})
const finderOpen = ref(false)
const finderLoading = ref(false)
const finderAdding = ref(false)
const finderUseSearch = ref(false)
const finderResult = ref<FindEmailsResult | null>(null)
const finderSelected = ref<string[]>([])

const editOpen = ref(false)
const saving = ref(false)
const createOpen = ref(false)
const creating = ref(false)
const createForm = reactive({
  name: '',
  code: '',
  country: '',
  nature: '',
  domain: '',
  status: 'needs_domain',
  productDesc: '',
  notes: '',
})
const form = reactive({
  name: '',
  country: '',
  nature: '',
  tier: '',
  tickets: null as number | null,
  amountUsd: null as number | null,
  lastDate: '',
  domain: '',
  domainConfidence: '',
  productDesc: '',
  status: 'needs_domain',
  notes: '',
})

const confidenceLabel: Record<string, string> = {
  verified: '已验证',
  high: '高',
  medium: '中',
  manual: '人工',
}

const usd = (value: number | null): string =>
  value === null || value === undefined
    ? '—'
    : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(value)

const statusOptions = computed(() =>
  facets.value.statuses.length
    ? facets.value.statuses.map((item) => ({ value: item.value, label: STATUS_LABEL[item.value] || item.value }))
    : Object.entries(STATUS_LABEL).map(([value, label]) => ({ value, label })),
)

const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize.value)))

let searchTimer: number | undefined

async function load(): Promise<void> {
  loading.value = true
  try {
    const result = await unwrap(
      api.companies.list({
        q: filters.q.trim(),
        status: filters.status,
        country: filters.country,
        nature: filters.nature,
        hasDomain: filters.hasDomain,
        onlyWithContacts: filters.onlyWithContacts,
        page: page.value,
        pageSize: pageSize.value,
        sort: 'lastDate',
        order: 'desc',
      }),
    )
    rows.value = result.rows
    total.value = result.total
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    loading.value = false
  }
}

async function loadFacets(): Promise<void> {
  try {
    facets.value = await unwrap(api.companies.facets())
  } catch {
    /* 分面失败不影响列表 */
  }
}

function scheduleSearch(): void {
  window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(() => {
    page.value = 1
    void load()
  }, 300)
}

watch(
  () => [filters.status, filters.country, filters.nature, filters.hasDomain, filters.onlyWithContacts],
  () => {
    page.value = 1
    void load()
  },
)
watch(page, () => void load())

async function openDetail(row: CompanyListRow): Promise<void> {
  current.value = row
  drawer.value = true
  contacts.value = []
  try {
    contacts.value = await unwrap(api.companies.contacts(row.id))
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function refreshContacts(): Promise<void> {
  if (!current.value) return
  try {
    contacts.value = await unwrap(api.companies.contacts(current.value.id))
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

function openContactCreate(): void {
  Object.assign(contactForm, { id: 0, email: '', name: '', title: '', priority: 2, linkedin: '' })
  contactOpen.value = true
}

function openContactEdit(row: ContactRow): void {
  Object.assign(contactForm, {
    id: row.id,
    email: row.email,
    name: row.name,
    title: row.title,
    priority: row.priority,
    linkedin: row.linkedin,
  })
  contactOpen.value = true
}

async function saveContact(): Promise<void> {
  if (!current.value) return
  const email = contactForm.email.trim()
  if (!email || !email.includes('@')) {
    ElMessage.warning('请填写正确的邮箱')
    return
  }
  contactSaving.value = true
  try {
    if (contactForm.id) {
      await unwrap(
        api.contacts.update(contactForm.id, {
          name: contactForm.name,
          title: contactForm.title,
          priority: contactForm.priority,
          linkedin: contactForm.linkedin,
        }),
      )
      ElMessage.success('联系人已更新')
    } else {
      await unwrap(
        api.contacts.add(current.value.id, {
          email,
          name: contactForm.name,
          title: contactForm.title,
          priority: contactForm.priority,
          linkedin: contactForm.linkedin,
          source: 'manual',
        }),
      )
      ElMessage.success('联系人已加入')
    }
    contactOpen.value = false
    await refreshContacts()
    await load()
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    contactSaving.value = false
  }
}

async function toggleContact(row: ContactRow): Promise<void> {
  try {
    await unwrap(api.contacts.update(row.id, { valid: !row.valid }))
    await refreshContacts()
    ElMessage.success(row.valid ? '已停用该联系人' : '已重新启用')
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

function openFinder(): void {
  if (!current.value) return
  if (!current.value.domain) {
    ElMessage.warning('先在编辑商机里补上官网域名，才能自动找邮箱')
    return
  }
  finderOpen.value = true
  finderUseSearch.value = false
  void runFinder()
}

async function runFinder(): Promise<void> {
  if (!current.value) return
  finderLoading.value = true
  finderResult.value = null
  finderSelected.value = []
  try {
    const result = await unwrap(
      api.leads.findEmails({ companyId: current.value.id, useSearch: finderUseSearch.value }),
    )
    finderResult.value = result
    finderSelected.value = result.candidates
      .filter((item) => !item.alreadyExists && item.mxOk && item.reasons.includes('公司域名'))
      .map((item) => item.email)
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    finderLoading.value = false
  }
}

function toggleCandidate(email: string, value: unknown): void {
  if (Boolean(value)) {
    if (!finderSelected.value.includes(email)) finderSelected.value.push(email)
  } else {
    finderSelected.value = finderSelected.value.filter((item) => item !== email)
  }
}

function selectAllCandidates(): void {
  finderSelected.value = (finderResult.value?.candidates || [])
    .filter((item) => !item.alreadyExists && item.mxOk)
    .map((item) => item.email)
}

function reasonOf(row: EmailCandidate): string {
  return row.reasons.join(' · ')
}

async function addFoundContacts(): Promise<void> {
  if (!current.value || !finderResult.value) return
  const rows = finderResult.value.candidates.filter(
    (item) => finderSelected.value.includes(item.email) && !item.alreadyExists,
  )
  if (!rows.length) {
    ElMessage.warning('先勾选要加入的邮箱')
    return
  }
  finderAdding.value = true
  try {
    const result = await unwrap(
      api.contacts.addMany(
        current.value.id,
        rows.map((item) => ({
          email: item.email,
          priority: item.suggestedPriority,
          mxOk: item.mxOk,
          mxHost: item.mxHost,
          source: 'finder',
        })),
      ),
    )
    finderOpen.value = false
    await refreshContacts()
    await load()
    ElMessage.success(
      result.skipped
        ? `加入 ${result.added} 个，跳过 ${result.skipped} 个`
        : `已加入 ${result.added} 个联系人`,
    )
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    finderAdding.value = false
  }
}

function openEdit(): void {
  if (!current.value) return
  Object.assign(form, {
    name: current.value.name,
    country: current.value.country,
    nature: current.value.nature,
    tier: current.value.tier,
    tickets: current.value.tickets,
    amountUsd: current.value.amountUsd,
    lastDate: current.value.lastDate || '',
    domain: current.value.domain,
    domainConfidence: current.value.domainConfidence,
    productDesc: current.value.productDesc,
    status: current.value.status,
    notes: current.value.notes,
  })
  editOpen.value = true
}

async function saveEdit(): Promise<void> {
  if (!current.value) return
  saving.value = true
  try {
    const updated = await unwrap(
      api.companies.update(current.value.id, {
        ...form,
        lastDate: form.lastDate || null,
        tickets: form.tickets === null ? null : Number(form.tickets),
        amountUsd: form.amountUsd === null ? null : Number(form.amountUsd),
      }),
    )
    current.value = updated
    editOpen.value = false
    await load()
    ElMessage.success('已保存')
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    saving.value = false
  }
}

function openCreate(): void {
  Object.assign(createForm, {
    name: '',
    code: '',
    country: '',
    nature: '',
    domain: '',
    status: 'needs_domain',
    productDesc: '',
    notes: '',
  })
  createOpen.value = true
}

async function createCompany(): Promise<void> {
  if (!createForm.name.trim()) {
    ElMessage.warning('公司名不能为空')
    return
  }
  creating.value = true
  try {
    const created = await unwrap(api.companies.create({ ...createForm }))
    createOpen.value = false
    await Promise.all([load(), loadFacets()])
    ElMessage.success(`已新增 ${created.name}`)
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    creating.value = false
  }
}

async function exclude(): Promise<void> {  if (!current.value) return
  try {
    await ElMessageBox.confirm(
      `确认把「${current.value.name}」标记为已排除？排除后不再进入待审队列，但联系人保留。`,
      '排除商机',
      { confirmButtonText: '排除', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  try {
    const updated = await unwrap(api.companies.exclude(current.value.id))
    current.value = updated
    await load()
    ElMessage.success('已排除')
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

onMounted(async () => {
  await Promise.all([load(), loadFacets()])
})
</script>

<template>
  <div class="content-inner">
    <div class="toolbar">
      <el-input
        v-model="filters.q"
        placeholder="公司名 / 编号 / 域名"
        :prefix-icon="Search"
        clearable
        style="width: 230px"
        @input="scheduleSearch"
        @clear="scheduleSearch"
      />
      <el-select v-model="filters.status" placeholder="状态" clearable style="width: 120px">
        <el-option v-for="item in statusOptions" :key="item.value" :label="item.label" :value="item.value" />
      </el-select>
      <el-select v-model="filters.country" placeholder="国家" clearable style="width: 130px">
        <el-option v-for="item in facets.countries" :key="item" :label="item" :value="item" />
      </el-select>
      <el-select v-model="filters.nature" placeholder="性质" clearable style="width: 120px">
        <el-option v-for="item in facets.natures" :key="item" :label="item" :value="item" />
      </el-select>
      <el-select v-model="filters.hasDomain" placeholder="域名" style="width: 108px">
        <el-option label="全部域名" value="" />
        <el-option label="有域名" value="yes" />
        <el-option label="待补域名" value="no" />
      </el-select>
      <el-checkbox v-model="filters.onlyWithContacts" label="只看有联系人" />
      <span class="spacer" />
      <el-button @click="openCreate">新增商机</el-button>
      <span class="toolbar-hint">共 {{ total }} 家 · 第 {{ page }} / {{ pageCount }} 页</span>
    </div>

    <div class="card">
      <el-table
        v-loading="loading"
        :data="rows"
        row-key="id"
        style="width: 100%"
        @row-click="openDetail"
      >
        <el-table-column label="公司" min-width="230">
          <template #default="{ row }">
            <div style="font-weight: 500">{{ row.name }}</div>
            <div class="tiny muted"><span class="mono">{{ row.code }}</span> · {{ row.country || '未标注' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="性质" width="150" prop="nature" show-overflow-tooltip />
        <el-table-column label="票数" width="76" align="right">
          <template #default="{ row }">{{ row.tickets ?? '—' }}</template>
        </el-table-column>
        <el-table-column label="采购额" width="116" align="right">
          <template #default="{ row }"><span class="num">{{ usd(row.amountUsd) }}</span></template>
        </el-table-column>
        <el-table-column label="最近一票" width="104">
          <template #default="{ row }">{{ row.lastDate || '—' }}</template>
        </el-table-column>
        <el-table-column label="域名" min-width="180">
          <template #default="{ row }">
            <span v-if="row.domain" class="mono">{{ row.domain }}</span>
            <span v-else class="muted">待补</span>
            <span v-if="row.domainConfidence" class="tiny muted"> · {{ confidenceLabel[row.domainConfidence] || row.domainConfidence }}</span>
          </template>
        </el-table-column>
        <el-table-column label="联系人" width="96" align="center">
          <template #default="{ row }">
            <span class="num">{{ row.contactCount }}</span>
            <span v-if="row.priority1" class="p1">P1 {{ row.priority1 }}</span>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="104">
          <template #default="{ row }"><StatusPill :value="row.status" /></template>
        </el-table-column>
      </el-table>
      <div class="pager">
        <el-pagination
          v-model:current-page="page"
          :page-size="pageSize"
          :total="total"
          layout="total, prev, pager, next"
          background
        />
      </div>
    </div>

    <el-drawer v-model="drawer" size="640px" :with-header="true">
      <template #header>
        <div v-if="current" style="display: flex; align-items: center; gap: 10px">
          <span style="font-size: 15px; font-weight: 600">{{ current.name }}</span>
          <StatusPill :value="current.status" />
        </div>
      </template>

      <div v-if="current">
        <div class="kv">
          <div><div class="kv-label">买家编号</div><div class="kv-value mono">{{ current.code }}</div></div>
          <div><div class="kv-label">国家</div><div class="kv-value">{{ current.country || '—' }}</div></div>
          <div><div class="kv-label">性质</div><div class="kv-value">{{ current.nature || '—' }}</div></div>
          <div><div class="kv-label">票数</div><div class="kv-value num">{{ current.tickets ?? '—' }}</div></div>
          <div><div class="kv-label">采购额</div><div class="kv-value num">{{ usd(current.amountUsd) }}</div></div>
          <div><div class="kv-label">最近一票</div><div class="kv-value">{{ current.lastDate || '—' }}</div></div>
          <div><div class="kv-label">域名</div><div class="kv-value mono">{{ current.domain || '未补' }}</div></div>
          <div><div class="kv-label">域名置信度</div><div class="kv-value">{{ confidenceLabel[current.domainConfidence] || current.domainConfidence || '—' }}</div></div>
          <div><div class="kv-label">货描</div><div class="kv-value">{{ current.productDesc || '—' }}</div></div>
        </div>

        <div v-if="current.notes" class="note">{{ current.notes }}</div>

        <div class="contacts-head">
          <span class="section-title" style="margin: 0">联系人 · {{ contacts.length }}</span>
          <span class="spacer" />
          <el-button size="small" type="primary" plain :disabled="!current.domain" :title="current.domain ? '抓取官网找邮箱' : '先补公司域名'" @click="openFinder">找邮箱</el-button>
          <el-button size="small" @click="openContactCreate">新增联系人</el-button>
        </div>
        <div v-if="!current.domain" class="tiny muted" style="margin-bottom: 8px">补上官网域名后即可自动找邮箱；也可以先手工新增联系人。</div>
        <div class="contacts-tools">
          <el-input v-model="contactQuery" size="small" placeholder="搜索姓名 / 邮箱" clearable style="width: 180px" />
          <el-radio-group v-model="contactFilter" size="small">
            <el-radio-button value="all">全部</el-radio-button>
            <el-radio-button value="p1">仅 P1</el-radio-button>
          </el-radio-group>
        </div>
        <div v-if="visibleContacts.length < contacts.length" class="tiny muted" style="margin-bottom: 8px">
          显示 {{ visibleContacts.length }} / {{ contacts.length }} 条（按优先级排序，最多显示 150 条）
        </div>
        <el-table :data="visibleContacts" size="small" style="width: 100%" max-height="360">
          <el-table-column label="姓名 / 职位" min-width="190">
            <template #default="{ row }">
              <div>{{ row.name || '（无名）' }}</div>
              <div class="tiny muted">{{ row.title || '职位未知' }}</div>
            </template>
          </el-table-column>
          <el-table-column label="邮箱" min-width="200">
            <template #default="{ row }"><span class="mono">{{ row.email }}</span></template>
          </el-table-column>
          <el-table-column label="优先级" width="72" align="center">
            <template #default="{ row }"><span class="p1" :class="{ weak: row.priority > 1 }">P{{ row.priority }}</span></template>
          </el-table-column>
          <el-table-column label="状态" width="90">
            <template #default="{ row }">
              <span v-if="!row.valid" class="pill danger"><span class="dot" />失效</span>
              <span v-else-if="row.mxOk" class="pill ok"><span class="dot" />MX 正常</span>
              <span v-else class="pill muted"><span class="dot" />未验证</span>
            </template>
          </el-table-column>
          <el-table-column label="操作" width="110">
            <template #default="{ row }">
              <el-button link type="primary" size="small" @click="openContactEdit(row)">编辑</el-button>
              <el-button link :type="row.valid ? 'danger' : 'success'" size="small" @click="toggleContact(row)">
                {{ row.valid ? '停用' : '启用' }}
              </el-button>
            </template>
          </el-table-column>
        </el-table>

        <div class="drawer-actions">
          <el-button type="primary" @click="openEdit">编辑商机</el-button>
          <el-button v-if="current.status !== 'excluded'" @click="exclude">排除（货代/物流）</el-button>
        </div>
      </div>
    </el-drawer>

    <el-dialog v-model="contactOpen" :title="contactForm.id ? '编辑联系人' : '新增联系人'" width="540px">
      <el-form label-position="top">
        <el-form-item label="邮箱" required>
          <el-input v-model="contactForm.email" :disabled="Boolean(contactForm.id)" placeholder="name@company.com" />
        </el-form-item>
        <div class="form-row">
          <el-form-item label="姓名"><el-input v-model="contactForm.name" /></el-form-item>
          <el-form-item label="职位"><el-input v-model="contactForm.title" placeholder="Procurement Manager" /></el-form-item>
          <el-form-item label="优先级">
            <el-select v-model="contactForm.priority" style="width: 100%">
              <el-option label="P1（满足平衡档条件会自动通过）" :value="1" />
              <el-option label="P2" :value="2" />
              <el-option label="P3" :value="3" />
              <el-option label="P4" :value="4" />
            </el-select>
          </el-form-item>
          <el-form-item label="LinkedIn"><el-input v-model="contactForm.linkedin" /></el-form-item>
        </div>
        <div class="tiny muted" style="margin-top: -8px">
          P1 仍需满足「本域名 + 采购/买手/供应链/高管职位」才会自动通过；否则进待审。
        </div>
      </el-form>
      <template #footer>
        <el-button @click="contactOpen = false">取消</el-button>
        <el-button type="primary" :loading="contactSaving" @click="saveContact">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="finderOpen" title="找邮箱" width="800px">
      <div class="finder-head">
        <span class="tiny muted">{{ current?.name }} · {{ current?.domain }}</span>
        <span class="spacer" />
        <el-checkbox v-model="finderUseSearch" :disabled="finderLoading" @change="runFinder">同时搜索公开网页</el-checkbox>
        <el-button size="small" :loading="finderLoading" :disabled="finderLoading" @click="runFinder">重新查找</el-button>
      </div>
      <div v-if="finderLoading" class="finder-loading">正在抓取官网首页和联系页，通常需要 5–20 秒…</div>
      <template v-else-if="finderResult">
        <el-alert v-if="finderResult.warnings.length" type="warning" :closable="false" show-icon style="margin: 10px 0">
          <div v-for="(warning, index) in finderResult.warnings" :key="index" class="tiny">{{ warning }}</div>
        </el-alert>
        <div class="finder-summary">
          <span>扫描 {{ finderResult.pagesScanned }} 页 · 找到 {{ finderResult.candidates.length }} 个邮箱</span>
          <span class="spacer" />
          <el-button link type="primary" @click="selectAllCandidates">全选可加入</el-button>
        </div>
        <el-table :data="finderResult.candidates" size="small" max-height="420" style="width: 100%" class="finder-table">
          <el-table-column width="44">
            <template #default="{ row }">
              <el-checkbox
                :model-value="finderSelected.includes(row.email)"
                :disabled="row.alreadyExists"
                @change="(value: string | number | boolean) => toggleCandidate(row.email, value)"
              />
            </template>
          </el-table-column>
          <el-table-column label="邮箱" min-width="260">
            <template #default="{ row }">
              <div class="mono">
                {{ row.email }}
                <span v-if="row.alreadyExists" class="tiny muted">（已存在）</span>
              </div>
              <div v-if="row.snippet" class="tiny muted finder-snippet">{{ row.snippet }}</div>
            </template>
          </el-table-column>
          <el-table-column label="判断" width="210">
            <template #default="{ row }"><span class="tiny muted">{{ reasonOf(row) }}</span></template>
          </el-table-column>
          <el-table-column label="MX" width="88">
            <template #default="{ row }">
              <span class="pill" :class="row.mxOk ? 'ok' : 'muted'"><span class="dot" />{{ row.mxOk ? '正常' : '未知' }}</span>
            </template>
          </el-table-column>
          <el-table-column label="建议" width="64" align="center">
            <template #default="{ row }"><span class="p1 weak">P{{ row.suggestedPriority }}</span></template>
          </el-table-column>
        </el-table>
        <div v-if="!finderResult.candidates.length" class="tiny muted" style="padding: 14px 0">
          没有找到邮箱，可以勾选「同时搜索公开网页」重试，或手工新增联系人。
        </div>
      </template>
      <template #footer>
        <span class="tiny muted">已选 {{ finderSelected.length }} 个 · 加入后可在联系人里改优先级或停用</span>
        <el-button @click="finderOpen = false">取消</el-button>
        <el-button type="primary" :loading="finderAdding" :disabled="!finderSelected.length" @click="addFoundContacts">加入联系人</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="editOpen" title="编辑商机" width="620px">
      <el-form label-position="top">
        <div class="form-row">
          <el-form-item label="公司名"><el-input v-model="form.name" /></el-form-item>
          <el-form-item label="国家"><el-input v-model="form.country" /></el-form-item>
          <el-form-item label="性质">
            <el-select v-model="form.nature" allow-create filterable style="width: 100%">
              <el-option label="矿山" value="矿山" />
              <el-option label="经销商" value="经销商" />
              <el-option label="矿山·中资" value="矿山·中资" />
              <el-option label="待核实" value="待核实" />
            </el-select>
          </el-form-item>
          <el-form-item label="状态">
            <el-select v-model="form.status" style="width: 100%">
              <el-option v-for="(label, value) in STATUS_LABEL" :key="value" :label="label" :value="value" />
            </el-select>
          </el-form-item>
          <el-form-item label="票数"><el-input-number v-model="form.tickets" :min="0" :controls="false" style="width: 100%" /></el-form-item>
          <el-form-item label="采购额（USD）"><el-input-number v-model="form.amountUsd" :min="0" :controls="false" style="width: 100%" /></el-form-item>
          <el-form-item label="最近一票"><el-input v-model="form.lastDate" placeholder="2026-10-29" /></el-form-item>
          <el-form-item label="域名"><el-input v-model="form.domain" placeholder="example.com" /></el-form-item>
          <el-form-item label="域名置信度">
            <el-select v-model="form.domainConfidence" clearable style="width: 100%">
              <el-option label="verified" value="verified" />
              <el-option label="high" value="high" />
              <el-option label="medium" value="medium" />
              <el-option label="manual" value="manual" />
            </el-select>
          </el-form-item>
          <el-form-item label="货描"><el-input v-model="form.productDesc" /></el-form-item>
        </div>
        <el-form-item label="备注"><el-input v-model="form.notes" type="textarea" :rows="3" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editOpen = false">取消</el-button>
        <el-button type="primary" :loading="saving" @click="saveEdit">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="createOpen" title="新增商机" width="560px">
      <el-form label-position="top">
        <div class="form-row">
          <el-form-item label="公司名" required><el-input v-model="createForm.name" placeholder="以平台回显为准" /></el-form-item>
          <el-form-item label="编号"><el-input v-model="createForm.code" placeholder="留空自动生成" /></el-form-item>
          <el-form-item label="国家"><el-input v-model="createForm.country" /></el-form-item>
          <el-form-item label="性质">
            <el-select v-model="createForm.nature" allow-create filterable style="width: 100%">
              <el-option label="矿山" value="矿山" />
              <el-option label="经销商" value="经销商" />
              <el-option label="矿山·中资" value="矿山·中资" />
              <el-option label="待核实" value="待核实" />
            </el-select>
          </el-form-item>
          <el-form-item label="域名"><el-input v-model="createForm.domain" placeholder="example.com" /></el-form-item>
          <el-form-item label="状态">
            <el-select v-model="createForm.status" style="width: 100%">
              <el-option v-for="(label, value) in STATUS_LABEL" :key="value" :label="label" :value="value" />
            </el-select>
          </el-form-item>
          <el-form-item label="货描" style="grid-column: span 2"><el-input v-model="createForm.productDesc" placeholder="SIBX 90% PELLET" /></el-form-item>
        </div>
        <el-form-item label="备注"><el-input v-model="createForm.notes" type="textarea" :rows="2" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="createOpen = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="createCompany">新增</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.p1 {
  display: inline-block;
  margin-left: 6px;
  font-size: 10px;
  color: var(--brand);
  background: var(--brand-soft);
  border: 1px solid var(--brand-line);
  border-radius: 5px;
  padding: 1px 5px;
  vertical-align: 1px;
}
.p1.weak {
  color: var(--text-3);
  background: var(--surface-3);
  border-color: var(--line);
}
.pager {
  display: flex;
  justify-content: flex-end;
  padding: 12px 16px;
  border-top: 1px solid var(--line);
}
.contacts-tools {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 8px 0 10px;
}
.finder-head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
}
.finder-loading {
  padding: 30px 0;
  text-align: center;
  color: var(--text-3);
  font-size: 12px;
}
.finder-summary {
  display: flex;
  align-items: center;
  margin: 4px 0 8px;
  font-size: 11.5px;
  color: var(--text-2);
}
.finder-table .pill {
  white-space: nowrap;
}
.finder-snippet {
  max-width: 420px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.note {
  margin-top: 16px;
  padding: 10px 12px;
  border-radius: 8px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  font-size: 12px;
  color: var(--text-2);
  line-height: 1.6;
}
.drawer-actions {
  display: flex;
  gap: 8px;
  margin-top: 22px;
  padding-top: 16px;
  border-top: 1px solid var(--line);
}
.contacts-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 20px 0 10px;
}
.contacts-head .spacer {
  flex: 1;
}
</style>
