# Integration status

| Integration | Status |
| --- | --- |
| Local Next.js, Express, FastAPI | Implemented and built or tested |
| SQLite persistence | Local profile with verified API tests |
| OpenAI | Adapter implemented. Credential required. Live request unverified |
| Mock model | Deterministic local adapter used for tests and demo |
| Document vectors | Local hash embeddings and application similarity tested. Tenant-filtered pgvector retrieval verified with Compose |
| PostgreSQL, Redis, BullMQ | Compose startup and worker execution verified locally |
| Billing | Local plan changes and synthetic invoices |
| Tools | Deterministic uppercase and length adapters with tenant workflow allowlists |
| External side-effecting tools and webhooks | Pending |
| Password reset | Request acceptance simulation |
| Public hosting and remote CI | Excluded by the local-only master prompt |
