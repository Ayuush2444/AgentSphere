CREATE TABLE IF NOT EXISTS api_keys (
  tenant TEXT NOT NULL REFERENCES organizations(id),
  id TEXT NOT NULL, digest TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
  created BIGINT NOT NULL, revoked BIGINT,
  PRIMARY KEY(tenant,id)
);
CREATE TABLE IF NOT EXISTS document_payloads (
  tenant TEXT NOT NULL, document_id TEXT NOT NULL, content TEXT NOT NULL,
  PRIMARY KEY(tenant,document_id),
  FOREIGN KEY(tenant,document_id) REFERENCES resources(tenant,id) ON DELETE CASCADE
);
