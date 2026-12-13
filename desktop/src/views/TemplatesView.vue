<script setup lang="ts">
import { computed, nextTick, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { Plus } from '@element-plus/icons-vue'
import { api, errorText, unwrap } from '@/api'
import type { Segment, TemplateRow, TemplateValidation } from '@shared/types'
import { SEGMENT_LABEL, TEMPLATE_VARS } from '@shared/constants'

const templates = ref<TemplateRow[]>([])
const currentId = ref<number | null>(null)
const validation = ref<TemplateValidation | null>(null)
const preview = reactive({ subject: '', body: '' })
const saving = ref(false)
const loading = ref(false)
const createOpen = ref(false)
const creating = ref(false)
const activatingId = ref<number | null>(null)
const createForm = reactive({
  name: '',
  segment: 'mining' as Segment,
  subject: '',
  body: '',
  enabled: true,
  active: false,
})
const bodyRef = ref<{ textarea?: HTMLTextAreaElement } | null>(null)

const form = reactive({
  name: '',
  segment: 'mining' as Segment,
  subject: '',
  body: '',
  enabled: true,
})

const current = computed(() => templates.value.find((item) => item.id === currentId.value) || null)

watch(() => createForm.enabled, (enabled) => {
  if (!enabled) createForm.active = false
})

const testOpen = ref(false)
const testTo = ref('')
const testing = ref(false)

let previewTimer: number | undefined

async function load(): Promise<void> {
  loading.value = true
  try {
    templates.value = await unwrap(api.templates.list())
    if (templates.value.length) select(templates.value[0])
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    loading.value = false
  }
}

function select(template: TemplateRow): void {
  currentId.value = template.id
  form.name = template.name
  form.segment = template.segment
  form.subject = template.subject
  form.body = template.body
  form.enabled = template.enabled
  void refreshPreview()
}

async function refreshPreview(): Promise<void> {
  if (!currentId.value) return
  try {
    const result = await unwrap(
      api.templates.preview({ segment: form.segment, subject: form.subject, body: form.body }),
    )
    preview.subject = result.subject
    preview.body = result.body
    validation.value = result.validation
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

function schedulePreview(): void {
  window.clearTimeout(previewTimer)
  previewTimer = window.setTimeout(() => void refreshPreview(), 350)
}

watch([() => form.subject, () => form.body], schedulePreview)

async function save(enabled = form.enabled): Promise<void> {
  if (!currentId.value) return
  saving.value = true
  try {
    const result = await unwrap(
      api.templates.save({
        id: currentId.value,
        name: form.name,
        subject: form.subject,
        body: form.body,
        enabled,
      }),
    )
    validation.value = result.validation
    templates.value = templates.value.map((item) => (item.id === result.template.id ? result.template : item))
    ElMessage.success('模板已保存')
  } catch (error) {
    form.enabled = false
    ElMessage.error(errorText(error))
  } finally {
    saving.value = false
  }
}

function onEnabledChange(value: string | number | boolean): void {
  void save(Boolean(value))
}

function insertVar(name: string): void {
  const token = `{${name}}`
  const textarea = bodyRef.value?.textarea
  if (!textarea) {
    form.body += token
    return
  }
  const start = textarea.selectionStart ?? form.body.length
  const end = textarea.selectionEnd ?? start
  form.body = form.body.slice(0, start) + token + form.body.slice(end)
  void nextTick(() => {
    textarea.focus()
    const cursor = start + token.length
    textarea.setSelectionRange(cursor, cursor)
  })
}

async function sendTest(): Promise<void> {
  if (!currentId.value) return
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(testTo.value)) {
    ElMessage.warning('先填一个有效的测试收件邮箱')
    return
  }
  testing.value = true
  try {
    const result = await unwrap(api.templates.testSend({ id: currentId.value, to: testTo.value }))
    ElMessage.success(result.detail)
    testOpen.value = false
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    testing.value = false
  }
}

function openCreate(): void {
  const segment = form.segment
  const base = templates.value.find((item) => item.segment === segment && item.isActive) ||
    templates.value.find((item) => item.segment === segment)
  createForm.name = `${SEGMENT_LABEL[segment]} · 新模板`
  createForm.segment = segment
  createForm.subject = base?.subject || ''
  createForm.body = base?.body || ''
  createForm.enabled = true
  createForm.active = false
  createOpen.value = true
}

function onCreateSegmentChange(segment: Segment): void {
  const base = templates.value.find((item) => item.segment === segment && item.isActive) ||
    templates.value.find((item) => item.segment === segment)
  createForm.name = `${SEGMENT_LABEL[segment]} · 新模板`
  createForm.subject = base?.subject || ''
  createForm.body = base?.body || ''
}

async function createTemplate(): Promise<void> {
  if (!createForm.name.trim()) {
    ElMessage.warning('先填模板名')
    return
  }
  if (!createForm.subject.trim() || !createForm.body.trim()) {
    ElMessage.warning('主题和正文不能为空')
    return
  }
  creating.value = true
  try {
    const created = await unwrap(
      api.templates.create({
        name: createForm.name.trim(),
        segment: createForm.segment,
        subject: createForm.subject,
        body: createForm.body,
        enabled: createForm.enabled,
        active: createForm.active,
      }),
    )
    await load()
    const target = templates.value.find((item) => item.id === created.template.id)
    if (target) select(target)
    createOpen.value = false
    ElMessage.success(createForm.active ? '模板已创建并设为使用中' : '模板已创建，可在左侧选用')
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    creating.value = false
  }
}

async function activateTemplate(id: number): Promise<void> {
  activatingId.value = id
  try {
    const result = await unwrap(api.templates.activate(id))
    templates.value = result.templates
    select(result.template)
    ElMessage.success('已切换该分段的使用中模板')
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    activatingId.value = null
  }
}

onMounted(load)
</script>

<template>
  <div v-loading="loading" class="content-inner">
    <div class="tpl-layout">
      <aside class="card">
        <div class="card-head">
          <span class="card-title">模板</span>
          <span class="tiny muted">{{ templates.length }}</span>
          <span class="spacer" />
          <el-button link type="primary" size="small" :icon="Plus" @click="openCreate">新建</el-button>
        </div>
        <div class="row-list">
          <div
            v-for="item in templates"
            :key="item.id"
            class="tpl-item"
            :class="{ active: item.id === currentId }"
            @click="select(item)"
          >
            <div class="tpl-name">{{ item.name }}</div>
            <div class="tpl-meta">
              <span>{{ SEGMENT_LABEL[item.segment] }} · v{{ item.version }}</span>
              <span class="mini-tag" :class="item.isActive ? 'using' : item.enabled ? 'enabled' : 'off'">
                {{ item.isActive ? '使用中' : item.enabled ? '备用' : '已停用' }}
              </span>
            </div>
          </div>
        </div>
      </aside>

      <div style="display: flex; flex-direction: column; gap: 14px; min-width: 0">
        <section class="card">
          <div class="card-head">
            <span class="card-title">{{ form.name || '模板编辑' }}</span>
            <span v-if="current?.isActive" class="pill ok"><span class="dot" />使用中</span>
            <span class="spacer" />
            <el-button v-if="current && !current.isActive" size="small" :loading="activatingId === current.id" @click="activateTemplate(current.id)">设为使用中</el-button>
            <el-switch v-model="form.enabled" active-text="启用" @change="onEnabledChange" />
            <el-button type="primary" :loading="saving" @click="save()">保存</el-button>
          </div>
          <div class="card-body">
            <el-form label-position="top">
              <div class="form-row">
                <el-form-item label="模板名"><el-input v-model="form.name" /></el-form-item>
                <el-form-item label="适用分段">
                  <el-input :model-value="SEGMENT_LABEL[form.segment]" disabled />
                </el-form-item>
              </div>
              <el-form-item label="主题">
                <el-input v-model="form.subject" />
              </el-form-item>
              <el-form-item label="正文">
                <el-input ref="bodyRef" v-model="form.body" type="textarea" :rows="17" class="tpl-body" />
              </el-form-item>
            </el-form>
            <div class="tpl-note">
              同一分段可以有多套模板；只有「使用中」的一套会被生成器使用。启用但未使用中的模板作为备用，不会自动发送。
            </div>
            <div class="vars">
              <span class="tiny muted">可插入变量：</span>
              <button v-for="name in TEMPLATE_VARS" :key="name" class="var-chip" @click="insertVar(name)">
                {{ '{' + name + '}' }}
              </button>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="card-head">
            <span class="card-title">预览</span>
            <span class="card-sub">用 Ecuacorriente 的样例数据渲染</span>
            <span class="spacer" />
            <el-button @click="testOpen = true">发给自己测试</el-button>
          </div>
          <div class="card-body">
            <el-alert
              v-if="validation && !validation.ok"
              type="error"
              :closable="false"
              show-icon
              :title="validation.errors.join('；')"
              style="margin-bottom: 12px"
            />
            <el-alert
              v-else-if="validation"
              type="success"
              :closable="false"
              show-icon
              title="模板校验通过：变量齐全，可以启用与发送"
              style="margin-bottom: 12px"
            />
            <div class="mail">
              <div class="mail-subject">{{ preview.subject }}</div>
              <div class="mail-body">{{ preview.body }}</div>
            </div>
            <div v-if="validation?.warnings.length" class="issue warn" style="margin-top: 10px">
              <span>⚠</span><span>{{ validation.warnings.join('；') }}</span>
            </div>
          </div>
        </section>
      </div>
    </div>

    <el-dialog v-model="createOpen" title="新建模板" width="720px">
      <p class="tiny muted" style="margin-top: 0; line-height: 1.7">
        默认复制该分段当前使用中模板的内容，可直接修改。同一分段只有一套「使用中」模板会被生成器采用。
      </p>
      <el-form label-position="top">
        <div class="form-row">
          <el-form-item label="模板名">
            <el-input v-model="createForm.name" placeholder="例如：矿山 · 春季跟进" />
          </el-form-item>
          <el-form-item label="适用分段">
            <el-select v-model="createForm.segment" style="width: 100%" @change="onCreateSegmentChange">
              <el-option label="矿山" value="mining" />
              <el-option label="经销商" value="dealer" />
              <el-option label="中资中文" value="cn" />
            </el-select>
          </el-form-item>
        </div>
        <el-form-item label="主题">
          <el-input v-model="createForm.subject" />
        </el-form-item>
        <el-form-item label="正文">
          <el-input v-model="createForm.body" type="textarea" :rows="12" class="tpl-body" />
        </el-form-item>
        <div class="create-checks">
          <el-checkbox v-model="createForm.enabled">创建后启用</el-checkbox>
          <el-checkbox v-model="createForm.active" :disabled="!createForm.enabled">设为该分段使用中</el-checkbox>
          <span class="tiny muted">不勾选“使用中”时，现有模板继续生效。</span>
        </div>
      </el-form>
      <template #footer>
        <el-button @click="createOpen = false">取消</el-button>
        <el-button type="primary" :loading="creating" @click="createTemplate">创建模板</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="testOpen" title="发一封测试信" width="460px">
      <p class="tiny muted" style="margin-top: 0; line-height: 1.7">
        走真实 SMTP 发送，用来确认送达与排版。会消耗 1 封当日额度？不会——测试信不计入商机发送额度。
      </p>
      <el-input v-model="testTo" placeholder="你的收件邮箱" />
      <template #footer>
        <el-button @click="testOpen = false">取消</el-button>
        <el-button type="primary" :loading="testing" @click="sendTest">发送测试</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.tpl-layout {
  display: grid;
  grid-template-columns: 258px minmax(0, 1fr);
  gap: 14px;
  align-items: start;
}
.tpl-item {
  padding: 12px 16px;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
}
.tpl-item:last-child {
  border-bottom: 0;
}
.tpl-item:hover {
  background: var(--surface-2);
}
.tpl-item.active {
  background: var(--brand-soft);
  box-shadow: inset 2px 0 0 var(--brand);
}
.tpl-name {
  font-size: 12.5px;
  font-weight: 600;
  margin-bottom: 3px;
}
.tpl-meta {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--text-3);
  font-size: 11px;
}
.mini-tag {
  border-radius: 4px;
  padding: 0 4px;
  font-size: 10px;
  line-height: 16px;
}
.mini-tag.using {
  color: var(--brand);
  background: var(--brand-soft);
  border: 1px solid var(--brand-line);
}
.mini-tag.enabled {
  color: var(--text-3);
  background: var(--surface-3);
}
.mini-tag.off {
  color: var(--text-3);
  background: var(--surface-3);
  text-decoration: line-through;
}
.tpl-note {
  margin: 2px 0 8px;
  padding: 8px 10px;
  border-radius: 7px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  color: var(--text-3);
  font-size: 11px;
  line-height: 1.6;
}
.create-checks {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}
.tpl-body :deep(textarea) {
  font-family: var(--mono);
  font-size: 12px;
  line-height: 1.7;
}
.vars {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px;
  padding-top: 4px;
}
.var-chip {
  font-family: var(--mono);
  font-size: 11px;
  color: var(--brand);
  background: var(--brand-soft);
  border: 1px solid var(--brand-line);
  border-radius: 6px;
  padding: 3px 6px;
  cursor: pointer;
  transition: 0.12s ease;
}
.var-chip:hover {
  background: var(--brand);
  color: #fff;
  border-color: var(--brand);
}
</style>
