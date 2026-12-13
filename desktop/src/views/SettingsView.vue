<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { FolderOpened } from '@element-plus/icons-vue'
import { api, errorText, unwrap } from '@/api'
import type {
  AppInfo,
  AutomationTier,
  ConnectionTestResult,
  MigrationStatus,
  SettingsPayload,
  SystemInfo,
} from '@shared/types'
import { PROVIDER_PRESETS, TIER_LABEL } from '@shared/constants'

const settings = ref<SettingsPayload | null>(null)
const info = ref<AppInfo | null>(null)
const system = ref<SystemInfo | null>(null)
const migration = ref<MigrationStatus | null>(null)
const provider = ref('tencent')
const router = useRouter()
const loading = ref(false)

const form = reactive({
  sender: { name: '', title: '', company: '', address: '', phone: '', email: '' },
  smtp: { host: '', port: 465, security: 'ssl' as 'ssl' | 'starttls', user: '', from: '', fromName: '' },
  imap: { host: '', port: 993, security: 'ssl' as 'ssl' | 'starttls', user: '' },
  send: { dailyLimit: 30, domainLimit: 30, intervalSeconds: 120, windowStart: '09:00', windowEnd: '17:30', weekdaysOnly: true },
  inbox: { autoSync: true, syncIntervalMinutes: 5, notify: true },
  tier: 'balanced' as AutomationTier,
})

const smtpPassword = ref('')
const imapPassword = ref('')
const smtpTest = ref<ConnectionTestResult | null>(null)
const imapTest = ref<ConnectionTestResult | null>(null)
const testingSmtp = ref(false)
const testingImap = ref(false)
const savingSender = ref(false)
const savingMail = ref(false)
const savingSend = ref(false)

const tiers: { key: AutomationTier; title: string; desc: string; disabled?: boolean }[] = [
  { key: 'conservative', title: '保守', desc: '每一封都要人工点通过' },
  { key: 'balanced', title: '平衡', desc: 'priority 1 自动通过，其余人工；单日 30 封' },
  { key: 'aggressive', title: '激进', desc: '全部自动发送，只看日报（P2 开放）', disabled: true },
]

async function load(): Promise<void> {
  loading.value = true
  try {
    const [settingsData, migrationData, infoData, systemData] = await Promise.all([
      unwrap(api.settings.get()),
      unwrap(api.migration.status()),
      unwrap(api.app.info()),
      unwrap(api.app.systemInfo()),
    ])
    settings.value = settingsData
    migration.value = migrationData
    info.value = infoData
    system.value = systemData
    Object.assign(form.sender, settingsData.sender)
    Object.assign(form.smtp, {
      host: settingsData.smtp.host,
      port: settingsData.smtp.port,
      security: settingsData.smtp.security,
      user: settingsData.smtp.user,
      from: settingsData.smtp.from,
      fromName: settingsData.smtp.fromName,
    })
    Object.assign(form.imap, {
      host: settingsData.imap.host,
      port: settingsData.imap.port,
      security: settingsData.imap.security,
      user: settingsData.imap.user,
    })
    Object.assign(form.send, settingsData.send)
    Object.assign(form.inbox, settingsData.inbox)
    form.tier = settingsData.automation.tier
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    loading.value = false
  }
}

function applyPreset(value: string): void {
  provider.value = value
  const preset = PROVIDER_PRESETS.find((item) => item.id === value)
  if (!preset || preset.id === 'custom') return
  form.smtp.host = preset.smtpHost
  form.smtp.port = preset.smtpPort
  form.imap.host = preset.imapHost
  form.imap.port = preset.imapPort
}

async function saveSender(): Promise<void> {
  savingSender.value = true
  try {
    settings.value = await unwrap(api.settings.save({ sender: form.sender }))
    ElMessage.success('发件人信息已保存')
    info.value = await unwrap(api.app.info())
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    savingSender.value = false
  }
}

async function saveMail(): Promise<void> {
  savingMail.value = true
  try {
    settings.value = await unwrap(
      api.settings.save({
        smtp: {
          ...form.smtp,
          ...(smtpPassword.value ? { password: smtpPassword.value } : {}),
        },
        imap: {
          ...form.imap,
          ...(imapPassword.value ? { password: imapPassword.value } : {}),
        },
      }),
    )
    smtpPassword.value = ''
    imapPassword.value = ''
    info.value = await unwrap(api.app.info())
    ElMessage.success('邮箱配置已保存（授权码已加密存储）')
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    savingMail.value = false
  }
}

async function testSmtp(): Promise<void> {
  testingSmtp.value = true
  smtpTest.value = null
  try {
    smtpTest.value = await unwrap(
      api.settings.testSmtp({ ...form.smtp, password: smtpPassword.value || undefined }),
    )
  } catch (error) {
    smtpTest.value = { ok: false, detail: errorText(error), latencyMs: 0 }
  } finally {
    testingSmtp.value = false
  }
}

async function testImap(): Promise<void> {
  testingImap.value = true
  imapTest.value = null
  try {
    imapTest.value = await unwrap(
      api.settings.testImap({ ...form.imap, password: imapPassword.value || undefined }),
    )
  } catch (error) {
    imapTest.value = { ok: false, detail: errorText(error), latencyMs: 0 }
  } finally {
    testingImap.value = false
  }
}

async function saveSend(): Promise<void> {
  savingSend.value = true
  try {
    settings.value = await unwrap(api.settings.save({ send: form.send, inbox: form.inbox }))
    ElMessage.success('发送节奏已保存')
  } catch (error) {
    ElMessage.error(errorText(error))
  } finally {
    savingSend.value = false
  }
}

async function saveTier(): Promise<void> {
  try {
    settings.value = await unwrap(api.settings.save({ automation: { tier: form.tier } }))
    ElMessage.success('自动化档位已更新')
  } catch (error) {
    ElMessage.error(errorText(error))
  }
}

async function openDataDir(): Promise<void> {
  await api.app.openDataDir()
}

onMounted(load)
</script>

<template>
  <div v-loading="loading" class="content-inner">
    <div class="settings-grid">
      <section class="card">
        <div class="card-head">
          <span class="card-title">发件人身份</span>
          <span class="spacer" />
          <el-button type="primary" size="small" :loading="savingSender" @click="saveSender">保存</el-button>
        </div>
        <div class="card-body">
          <el-form label-position="top">
            <div class="form-row">
              <el-form-item label="姓名（英文）"><el-input v-model="form.sender.name" /></el-form-item>
              <el-form-item label="职务"><el-input v-model="form.sender.title" /></el-form-item>
            </div>
            <el-form-item label="公司"><el-input v-model="form.sender.company" /></el-form-item>
            <el-form-item label="地址（CAN-SPAM 要求）"><el-input v-model="form.sender.address" /></el-form-item>
            <div class="form-row">
              <el-form-item label="电话"><el-input v-model="form.sender.phone" /></el-form-item>
              <el-form-item label="发件邮箱"><el-input v-model="form.sender.email" /></el-form-item>
            </div>
          </el-form>
          <div class="tiny muted" style="line-height: 1.7">
            发件人信息会原样出现在邮件签名里；带 TODO_ 或缺字段时发送会被服务层拒绝。
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <span class="card-title">自动化档位</span>
          <span class="spacer" />
          <el-button type="primary" size="small" @click="saveTier">应用</el-button>
        </div>
        <div class="card-body">
          <div class="tier-list">
            <button
              v-for="item in tiers"
              :key="item.key"
              class="tier-option"
              :class="{ active: form.tier === item.key, disabled: item.disabled }"
              :disabled="item.disabled"
              @click="form.tier = item.key"
            >
              <div class="tier-head">
                <span>{{ item.title }}</span>
                <span v-if="form.tier === item.key" class="pill ok"><span class="dot" />当前</span>
              </div>
              <div class="tiny muted">{{ item.desc }}</div>
            </button>
          </div>
          <div class="issue warn" style="margin-top: 12px">
            <span>⚠</span>
            <span>五条红线与档位无关：TODO_ 未填 / optout / 异域名 / 超日上限 / 模板变量缺失，任何档位都不发。</span>
          </div>
        </div>
      </section>

      <section class="card span-2">
        <div class="card-head">
          <span class="card-title">邮箱连接</span>
          <span class="card-sub">SMTP 发信 · IMAP 收信</span>
          <span class="spacer" />
          <el-button type="primary" size="small" :loading="savingMail" @click="saveMail">保存连接</el-button>
        </div>
        <div class="card-body">
          <div class="conn-grid">
            <div>
              <div class="section-title">SMTP</div>
              <el-form label-position="top">
                <el-form-item label="服务商">
                  <el-select :model-value="provider" style="width: 100%" @change="applyPreset">
                    <el-option v-for="item in PROVIDER_PRESETS" :key="item.id" :label="item.label" :value="item.id" />
                  </el-select>
                </el-form-item>
                <div class="form-row">
                  <el-form-item label="服务器"><el-input v-model="form.smtp.host" placeholder="smtp.exmail.qq.com" /></el-form-item>
                  <el-form-item label="端口">
                    <el-input-number v-model="form.smtp.port" :min="1" :max="65535" :controls="false" style="width: 100%" />
                  </el-form-item>
                </div>
                <div class="form-row">
                  <el-form-item label="加密">
                    <el-select v-model="form.smtp.security" style="width: 100%">
                      <el-option label="SSL（465）" value="ssl" />
                      <el-option label="STARTTLS（587）" value="starttls" />
                    </el-select>
                  </el-form-item>
                  <el-form-item label="账号"><el-input v-model="form.smtp.user" placeholder="you@company.com" /></el-form-item>
                </div>
                <el-form-item label="授权码">
                  <el-input
                    v-model="smtpPassword"
                    type="password"
                    show-password
                    :placeholder="settings?.smtp.passwordConfigured ? '已保存，留空表示不修改' : '邮箱的客户端授权码'"
                  />
                </el-form-item>
                <div class="form-row">
                  <el-form-item label="发件地址"><el-input v-model="form.smtp.from" placeholder="默认同账号" /></el-form-item>
                  <el-form-item label="显示名"><el-input v-model="form.smtp.fromName" placeholder="Li Wei" /></el-form-item>
                </div>
              </el-form>
              <div class="form-actions">
                <el-button :loading="testingSmtp" @click="testSmtp">测试 SMTP 连接</el-button>
                <span class="tiny muted">只做登录验证，不发信</span>
              </div>
              <div v-if="smtpTest" class="test-result" :class="smtpTest.ok ? 'ok' : 'fail'">
                {{ smtpTest.ok ? '✓ ' : '✕ ' }}{{ smtpTest.detail }}
                <span class="latency">{{ smtpTest.latencyMs }}ms</span>
                <div v-if="smtpTest.hint" style="margin-top: 4px">{{ smtpTest.hint }}</div>
              </div>
            </div>

            <div>
              <div class="section-title">IMAP</div>
              <el-form label-position="top">
                <el-form-item label="服务器"><el-input v-model="form.imap.host" placeholder="imap.exmail.qq.com" /></el-form-item>
                <div class="form-row">
                  <el-form-item label="端口">
                    <el-input-number v-model="form.imap.port" :min="1" :max="65535" :controls="false" style="width: 100%" />
                  </el-form-item>
                  <el-form-item label="加密">
                    <el-select v-model="form.imap.security" style="width: 100%">
                      <el-option label="SSL（993）" value="ssl" />
                      <el-option label="STARTTLS" value="starttls" />
                    </el-select>
                  </el-form-item>
                </div>
                <el-form-item label="账号"><el-input v-model="form.imap.user" /></el-form-item>
                <el-form-item label="授权码">
                  <el-input
                    v-model="imapPassword"
                    type="password"
                    show-password
                    :placeholder="settings?.imap.passwordConfigured ? '已保存，留空表示不修改' : '邮箱的客户端授权码'"
                  />
                </el-form-item>
              </el-form>
              <div class="form-actions">
                <el-button :loading="testingImap" @click="testImap">测试 IMAP 连接</el-button>
                <span class="tiny muted">只列目录，不改邮件状态</span>
              </div>
              <div v-if="imapTest" class="test-result" :class="imapTest.ok ? 'ok' : 'fail'">
                {{ imapTest.ok ? '✓ ' : '✕ ' }}{{ imapTest.detail }}
                <span class="latency">{{ imapTest.latencyMs }}ms</span>
                <div v-if="imapTest.hint" style="margin-top: 4px">{{ imapTest.hint }}</div>
              </div>
              <div class="tiny muted" style="margin-top: 12px; line-height: 1.7">
                授权码经系统安全存储加密后入库（Windows DPAPI / macOS Keychain），界面永不回显；logs 里也会脱敏。
              </div>
            </div>
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <span class="card-title">发送节奏</span>
          <span class="spacer" />
          <el-button type="primary" size="small" :loading="savingSend" @click="saveSend">保存</el-button>
        </div>
        <div class="card-body">
          <div class="form-row">
            <el-form-item label="单日上限（封）">
              <el-input-number v-model="form.send.dailyLimit" :min="1" :max="200" style="width: 100%" />
            </el-form-item>
            <el-form-item label="单域每日上限（封）">
              <el-input-number v-model="form.send.domainLimit" :min="1" :max="200" style="width: 100%" />
            </el-form-item>
            <el-form-item label="每封间隔（秒）">
              <el-input-number v-model="form.send.intervalSeconds" :min="10" :max="3600" style="width: 100%" />
            </el-form-item>
            <el-form-item label="工作日发送">
              <el-switch v-model="form.send.weekdaysOnly" />
            </el-form-item>
            <el-form-item label="发送时段开始">
              <el-time-picker v-model="form.send.windowStart" format="HH:mm" value-format="HH:mm" style="width: 100%" />
            </el-form-item>
            <el-form-item label="发送时段结束">
              <el-time-picker v-model="form.send.windowEnd" format="HH:mm" value-format="HH:mm" style="width: 100%" />
            </el-form-item>
          </div>
          <div class="tiny muted" style="line-height: 1.7">
            超出日上限或单域上限直接拦截；不在时段内只警告，手动发送可确认继续。
          </div>
        </div>
      </section>

      <section class="card">
        <div class="card-head">
          <span class="card-title">收件与通知</span>
          <span class="spacer" />
          <el-button type="primary" size="small" :loading="savingSend" @click="saveSend">保存</el-button>
        </div>
        <div class="card-body">
          <el-form label-position="top">
            <div class="form-row">
              <el-form-item label="自动轮询收件箱"><el-switch v-model="form.inbox.autoSync" /></el-form-item>
              <el-form-item label="轮询间隔（分钟）">
                <el-input-number v-model="form.inbox.syncIntervalMinutes" :min="1" :max="120" :disabled="!form.inbox.autoSync" style="width: 100%" />
              </el-form-item>
            </div>
            <el-form-item label="新回复弹系统通知"><el-switch v-model="form.inbox.notify" /></el-form-item>
          </el-form>
          <div class="tiny muted" style="line-height: 1.7">
            启动后不补跑错过的轮询；托盘图标会显示未读红点，点击打开收件箱。
          </div>
        </div>
      </section>

      <section class="card span-2">
        <div class="card-head">
          <span class="card-title">数据导入（可选）</span>
          <span class="spacer" />
          <el-button size="small" :icon="FolderOpened" @click="openDataDir">打开数据目录</el-button>
        </div>
        <div class="card-body">
          <div class="kv" style="margin-bottom: 14px">
            <div><div class="kv-label">数据目录</div><div class="kv-value mono tiny">{{ info?.dataDir }}</div></div>
            <div><div class="kv-label">数据库</div><div class="kv-value mono tiny">{{ info?.dbPath }}</div></div>
            <div><div class="kv-label">结构版本</div><div class="kv-value">SQLite · WAL</div></div>
          </div>

          <div class="migration-box">
            <div>
              <div class="migration-title">CSV 导入已移到「数据同步」</div>
              <div class="tiny muted" style="margin-top: 2px">
                当前：{{ migration?.counts.companies ?? 0 }} 家公司 ·
                {{ migration?.counts.contacts ?? 0 }} 个联系人 ·
                {{ migration?.counts.messages ?? 0 }} 封草稿 ·
                {{ migration?.counts.optouts ?? 0 }} 个退订。扫描、预览与冲突策略都在那一页。
              </div>
            </div>
            <span class="spacer" />
            <el-button type="primary" :icon="FolderOpened" @click="router.push('/data')">打开数据同步</el-button>
          </div>
        </div>
      </section>

      <section class="card span-2">
        <div class="card-head"><span class="card-title">关于</span></div>
        <div class="card-body">
          <div class="kv">
            <div><div class="kv-label">应用版本</div><div class="kv-value">{{ system?.appVersion }}</div></div>
            <div><div class="kv-label">Electron</div><div class="kv-value">{{ system?.electron }}</div></div>
            <div><div class="kv-label">Chromium</div><div class="kv-value">{{ system?.chrome }}</div></div>
            <div><div class="kv-label">Node</div><div class="kv-value">{{ system?.node }}</div></div>
            <div><div class="kv-label">日志目录</div><div class="kv-value mono tiny">{{ system?.logsDir }}</div></div>
            <div><div class="kv-label">当前档位</div><div class="kv-value">{{ TIER_LABEL[form.tier] }}</div></div>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.tier-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.tier-option {
  text-align: left;
  font-family: inherit;
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 10px;
  padding: 10px 12px;
  cursor: pointer;
  transition: 0.14s ease;
}
.tier-option:hover {
  border-color: var(--line-strong);
}
.tier-option.active {
  background: var(--brand-soft);
  border-color: var(--brand-line);
  box-shadow: inset 0 0 0 1px var(--brand-line);
}
.tier-option.disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.tier-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  font-size: 12.5px;
  font-weight: 600;
  margin-bottom: 2px;
}
.conn-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 22px;
}
.migration-box {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  background: var(--surface-2);
  border: 1px solid var(--line);
  border-radius: 10px;
}
.migration-box .spacer {
  flex: 1;
}
.migration-title {
  font-size: 12.5px;
  font-weight: 600;
}
</style>
