CREATE TABLE IF NOT EXISTS spending_limits (
  tenant TEXT PRIMARY KEY REFERENCES organizations(id),
  micros INTEGER NOT NULL CHECK(micros >= 0)
);
