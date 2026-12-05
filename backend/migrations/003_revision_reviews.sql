CREATE TABLE IF NOT EXISTS revision_reviews (
  tenant TEXT NOT NULL, resource_id TEXT NOT NULL, id TEXT NOT NULL,
  base_revision INTEGER NOT NULL, config TEXT NOT NULL, summary TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','approved','rejected')),
  author TEXT NOT NULL REFERENCES users(id), reviewer TEXT REFERENCES users(id), created BIGINT NOT NULL, decided BIGINT,
  PRIMARY KEY(tenant,resource_id,id),
  FOREIGN KEY(tenant,resource_id) REFERENCES resources(tenant,id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS revision_review_listing ON revision_reviews(tenant,resource_id,created);
