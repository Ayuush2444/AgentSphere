CREATE TABLE IF NOT EXISTS organizations (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, quota INTEGER NOT NULL DEFAULT 100000 CHECK(quota >= 0),
  plan TEXT NOT NULL DEFAULT 'sandbox' CHECK(plan IN ('sandbox','team','enterprise'))
);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, platform_admin INTEGER NOT NULL DEFAULT 0 CHECK(platform_admin IN (0,1))
);
CREATE TABLE IF NOT EXISTS organization_members (
  tenant TEXT NOT NULL REFERENCES organizations(id), user_id TEXT NOT NULL REFERENCES users(id),
  role TEXT NOT NULL CHECK(role IN ('owner','builder','operator','auditor')), PRIMARY KEY(tenant,user_id)
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), expires BIGINT NOT NULL
);
CREATE TABLE IF NOT EXISTS resources (
  tenant TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, kind TEXT NOT NULL,
  name TEXT NOT NULL, config TEXT NOT NULL, created BIGINT NOT NULL,
  CHECK(kind IN ('agents','prompts','tools','workflows','documents','providers')),
  PRIMARY KEY(tenant,id)
);
CREATE INDEX IF NOT EXISTS resource_listing ON resources(tenant,kind,created);
CREATE TABLE IF NOT EXISTS versions (
  tenant TEXT NOT NULL, resource_id TEXT NOT NULL, revision INTEGER NOT NULL,
  config TEXT NOT NULL, summary TEXT NOT NULL, author TEXT NOT NULL REFERENCES users(id), created BIGINT NOT NULL,
  PRIMARY KEY(tenant,resource_id,revision), FOREIGN KEY(tenant,resource_id) REFERENCES resources(tenant,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS executions (
  tenant TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, resource_id TEXT NOT NULL, started_by TEXT NOT NULL REFERENCES users(id),
  state TEXT NOT NULL CHECK(state IN ('QUEUED','RUNNING','WAITING_FOR_APPROVAL','COMPLETED','FAILED','CANCELLED','TIMED_OUT')),
  steps TEXT NOT NULL, input TEXT NOT NULL, output TEXT NOT NULL DEFAULT '', cursor INTEGER NOT NULL DEFAULT 0,
  created BIGINT NOT NULL, deadline BIGINT NOT NULL, idempotency TEXT NOT NULL,
  PRIMARY KEY(tenant,id), UNIQUE(tenant,idempotency), FOREIGN KEY(tenant,resource_id) REFERENCES resources(tenant,id)
);
CREATE INDEX IF NOT EXISTS execution_listing ON executions(tenant,created);
CREATE TABLE IF NOT EXISTS execution_steps (
  tenant TEXT NOT NULL, execution_id TEXT NOT NULL, position INTEGER NOT NULL, kind TEXT NOT NULL,
  output TEXT NOT NULL, created BIGINT NOT NULL, PRIMARY KEY(tenant,execution_id,position),
  FOREIGN KEY(tenant,execution_id) REFERENCES executions(tenant,id)
);
CREATE TABLE IF NOT EXISTS approval_requests (
  tenant TEXT NOT NULL, execution_id TEXT NOT NULL, position INTEGER NOT NULL, reason TEXT NOT NULL,
  state TEXT NOT NULL CHECK(state IN ('pending','approved','rejected','cancelled')), reviewer TEXT REFERENCES users(id),
  created BIGINT NOT NULL, decided BIGINT, PRIMARY KEY(tenant,execution_id,position),
  FOREIGN KEY(tenant,execution_id) REFERENCES executions(tenant,id)
);
CREATE TABLE IF NOT EXISTS document_chunks (
  tenant TEXT NOT NULL, document_id TEXT NOT NULL, position INTEGER NOT NULL, content TEXT NOT NULL,
  embedding TEXT NOT NULL, PRIMARY KEY(tenant,document_id,position),
  FOREIGN KEY(tenant,document_id) REFERENCES resources(tenant,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS usage_records (
  tenant TEXT NOT NULL, execution_id TEXT NOT NULL, position INTEGER NOT NULL, tokens INTEGER NOT NULL CHECK(tokens >= 0),
  micros INTEGER NOT NULL CHECK(micros >= 0), PRIMARY KEY(tenant,execution_id,position),
  FOREIGN KEY(tenant,execution_id) REFERENCES executions(tenant,id)
);
CREATE TABLE IF NOT EXISTS audit_logs (
  tenant TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, actor TEXT NOT NULL REFERENCES users(id),
  action TEXT NOT NULL, target TEXT NOT NULL, request_id TEXT NOT NULL, created BIGINT NOT NULL, PRIMARY KEY(tenant,id)
);
CREATE INDEX IF NOT EXISTS audit_listing ON audit_logs(tenant,created);
CREATE TABLE IF NOT EXISTS tool_credentials (
  tenant TEXT NOT NULL, tool_id TEXT NOT NULL, encrypted TEXT NOT NULL, PRIMARY KEY(tenant,tool_id),
  FOREIGN KEY(tenant,tool_id) REFERENCES resources(tenant,id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS invoices (
  tenant TEXT NOT NULL REFERENCES organizations(id), id TEXT NOT NULL, plan TEXT NOT NULL,
  micros INTEGER NOT NULL, created BIGINT NOT NULL, PRIMARY KEY(tenant,id)
);
