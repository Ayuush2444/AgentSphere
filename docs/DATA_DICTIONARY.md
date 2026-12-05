# AgentSphere data dictionary

Application IDs are UUID strings. Tenant-owned records scoped by a tenant ID reference organizations directly or use a composite foreign key to a tenant-owned parent. Timestamps are Unix epoch milliseconds.

| Table | Key | Purpose and fields |
| --- | --- | --- |
| organizations | id | Name, cumulative token quota, and simulated plan |
| users | id | Unique normalized email, salted password digest, platform administrator flag |
| organization_members | tenant, user_id | Membership and tenant role |
| sessions | id | Session user and expiry |
| resources | tenant, id | Kind, name, current JSON configuration, and creation time |
| versions | tenant, resource_id, revision | Published config snapshot, summary, author and creation time |
| revision_reviews | tenant, resource_id, id | Base revision, proposed config, summary, state, author, reviewer, timestamps |
| executions | tenant, id | Immutable plan snapshot, input, current output, initiating user, state, cursor, deadline and idempotency key |
| execution_steps | tenant, execution_id, position | Persisted step type, text output and creation time |
| approval_requests | tenant, execution_id, position | Pause reason, decision, reviewer and decision time |
| document_payloads | tenant, document_id | Base64 source file retained for re-indexing |
| document_chunks | tenant, document_id, position | Extracted content and serialized hash embedding |
| usage_records | tenant, execution_id, position | Reserved or estimated token units and estimated cost in millionths of one currency unit |
| spending_limits | tenant | Optional simulated spending ceiling in millionths of one currency unit |
| tool_credentials | tenant, tool_id | AES-GCM encrypted credential with per-record nonce and tag |
| api_keys | tenant, id | Read-only credential digest, name, issued time and revocation time |
| audit_logs | tenant, id | Actor, action, target, correlated request ID and time |
| invoices | tenant, id | Synthetic plan charge and issue time |

The resource index orders tenant and kind before creation time. The execution, revision review, and audit indexes support tenant-scoped ordered listings. The execution idempotency key is unique within a tenant. Usage rows have the same execution and position identity as their associated step. The workflow plan lives with the execution snapshot so edits to the resource do not change the sequence of an existing run.

The [SQL migrations](../backend/migrations/) define all fields, constraints and indexes. The [ER diagram](ARCHITECTURE.md) summarizes relationships.
