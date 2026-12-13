import type { Database } from './index'

interface Migration {
  version: number
  name: string
  sql: string
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'init',
    sql: `
CREATE TABLE companies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  country TEXT NOT NULL DEFAULT '',
  nature TEXT NOT NULL DEFAULT '',
  tier TEXT NOT NULL DEFAULT '',
  tickets INTEGER,
  amount_usd REAL,
  last_date TEXT,
  product_desc TEXT NOT NULL DEFAULT '',
  domain TEXT NOT NULL DEFAULT '',
  domain_confidence TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'needs_domain',
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_companies_status ON companies(status);
CREATE INDEX idx_companies_domain ON companies(domain);
CREATE INDEX idx_companies_country ON companies(country);

CREATE TABLE contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  company_id INTEGER NOT NULL REFERENCES companies(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL UNIQUE,
  email_domain TEXT NOT NULL DEFAULT '',
  match_type TEXT NOT NULL DEFAULT 'exact',
  priority INTEGER NOT NULL DEFAULT 4,
  has_proc_title INTEGER NOT NULL DEFAULT 0,
  mx_ok INTEGER,
  mx_host TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT '',
  linkedin TEXT NOT NULL DEFAULT '',
  source_file TEXT NOT NULL DEFAULT '',
  valid INTEGER NOT NULL DEFAULT 1,
  last_contacted_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_contacts_company ON contacts(company_id);
CREATE INDEX idx_contacts_priority ON contacts(priority);

CREATE TABLE templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  segment TEXT NOT NULL,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_templates_segment ON templates(segment);

CREATE TABLE messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  draft_code TEXT UNIQUE,
  company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  template_id INTEGER,
  segment TEXT NOT NULL DEFAULT 'mining',
  to_email TEXT NOT NULL,
  to_name TEXT NOT NULL DEFAULT '',
  to_title TEXT NOT NULL DEFAULT '',
  company_name TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  error TEXT NOT NULL DEFAULT '',
  error_code TEXT NOT NULL DEFAULT '',
  message_id TEXT NOT NULL DEFAULT '',
  approved_at TEXT,
  sent_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_messages_status ON messages(status);
CREATE INDEX idx_messages_email ON messages(to_email);
CREATE INDEX idx_messages_company ON messages(company_id);

CREATE TABLE send_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  message_row_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
  to_email TEXT NOT NULL,
  domain TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  error_code TEXT NOT NULL DEFAULT '',
  error TEXT NOT NULL DEFAULT '',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  message_id TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_send_log_created ON send_log(created_at);
CREATE INDEX idx_send_log_email ON send_log(to_email);

CREATE TABLE send_counters (
  day TEXT PRIMARY KEY,
  sent INTEGER NOT NULL DEFAULT 0,
  failed INTEGER NOT NULL DEFAULT 0,
  bounced INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE inbound (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  remote_uid TEXT NOT NULL DEFAULT '',
  message_id TEXT NOT NULL UNIQUE,
  from_email TEXT NOT NULL,
  from_name TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT '',
  snippet TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'reply',
  received_at TEXT NOT NULL,
  is_read INTEGER NOT NULL DEFAULT 0,
  contact_id INTEGER REFERENCES contacts(id) ON DELETE SET NULL,
  company_id INTEGER REFERENCES companies(id) ON DELETE SET NULL,
  reply_to_message_row_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_inbound_read ON inbound(is_read);
CREATE INDEX idx_inbound_category ON inbound(category);
CREATE INDEX idx_inbound_received ON inbound(received_at);

CREATE TABLE optouts (
  email TEXT PRIMARY KEY,
  reason TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  is_secret INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
`,
  },
  {
    version: 2,
    name: 'schedules',
    sql: `
CREATE TABLE schedules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  spec TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 0,
  misfire_grace_seconds INTEGER NOT NULL DEFAULT 60,
  last_run TEXT,
  next_run TEXT,
  last_status TEXT NOT NULL DEFAULT '',
  last_detail TEXT NOT NULL DEFAULT '',
  fail_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE job_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  schedule_id INTEGER REFERENCES schedules(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  trigger TEXT NOT NULL DEFAULT 'schedule',
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  duration_ms INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_job_runs_schedule ON job_runs(schedule_id, id DESC);
CREATE INDEX idx_job_runs_started ON job_runs(started_at);
`,
  },
  {
    version: 3,
    name: 'customs_runs',
    sql: `
CREATE TABLE customs_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  hs_code TEXT NOT NULL,
  country_code TEXT NOT NULL DEFAULT '',
  date_from TEXT NOT NULL,
  date_to TEXT NOT NULL,
  data_type TEXT NOT NULL DEFAULT '02',
  total INTEGER NOT NULL DEFAULT 0,
  fetched INTEGER NOT NULL DEFAULT 0,
  inserted INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ok',
  error TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_customs_runs_created ON customs_runs(created_at DESC);
`,
  },
  {
    version: 4,
    name: 'template_variants',
    sql: `
DROP INDEX IF EXISTS idx_templates_segment;
ALTER TABLE templates ADD COLUMN is_active INTEGER NOT NULL DEFAULT 0;
UPDATE templates SET is_active = 1;
CREATE INDEX idx_templates_segment ON templates(segment);
CREATE UNIQUE INDEX idx_templates_active_segment ON templates(segment) WHERE is_active = 1;
`,
  },
]

export function migrate(db: Database): number {
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    applied_at TEXT NOT NULL
  )`)
  const applied = new Set(
    db.prepare('SELECT version FROM schema_migrations').all<{ version: number }>().map((r) => r.version),
  )
  let count = 0
  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue
    db.exec('BEGIN IMMEDIATE')
    try {
      db.exec(migration.sql)
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        migration.version,
        migration.name,
        new Date().toISOString(),
      )
      db.exec('COMMIT')
      count += 1
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  return count
}

export function currentVersion(db: Database): number {
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get<{ v: number | null }>()
  return row?.v ?? 0
}
