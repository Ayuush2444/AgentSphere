# AgentSphere architecture

```mermaid
flowchart LR
    Browser --> Next[Next.js App Router]
    Next -->|same-origin API proxy| API[Express]
    API -->|validation, RBAC and data writes| DB[(SQLite or PostgreSQL)]
    API -->|extract and embed| FastAPI
    Redis[(Redis / BullMQ)] --> Worker
    Worker -->|claim and record persisted steps| DB
    Worker -->|generate or embed| FastAPI
    API -->|embedded worker in default profile| DB
    FastAPI -->|explicit opt-in| Provider[OpenAI adapter]
```

The API owns tenant data and execution state. FastAPI handles file validation, extraction, embeddings, and model calls without a tenant database connection. Next.js uses a same-origin rewrite. The SQL query layer exposes explicit tenant predicates and transaction boundaries. SQLite serializes operations in one process. PostgreSQL claims runs with conditional updates and serializes quota reservations by updating the organization row.

```mermaid
erDiagram
    ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : contains
    USERS ||--o{ ORGANIZATION_MEMBERS : joins
    USERS ||--o{ SESSIONS : authenticates
    ORGANIZATIONS ||--o{ RESOURCES : owns
    RESOURCES ||--o{ VERSIONS : versions
    RESOURCES ||--o{ REVISION_REVIEWS : proposes
    RESOURCES ||--o{ DOCUMENT_CHUNKS : indexes
    RESOURCES ||--o| DOCUMENT_PAYLOADS : retains
    RESOURCES ||--o| TOOL_CREDENTIALS : encrypts
    RESOURCES ||--o{ EXECUTIONS : runs
    EXECUTIONS ||--o{ EXECUTION_STEPS : traces
    EXECUTIONS ||--o{ USAGE_RECORDS : reserves
    EXECUTIONS ||--o{ APPROVAL_REQUESTS : pauses
    ORGANIZATIONS ||--o{ AUDIT_LOGS : records
    ORGANIZATIONS ||--o{ INVOICES : simulates
    ORGANIZATIONS ||--o{ API_KEYS : scopes
```

Resource configuration is JSON in a shared resource table. Revisions, source payloads, chunks, executions, and accounting are separate records with composite tenant foreign keys where they refer to tenant-owned records. Resource listing, execution history, and audit history have composite indexes. Embeddings use signed hashing in 64 dimensions. The PostgreSQL profile can use pgvector distance queries. The default uses an application-side similarity scan capped at 10,000 chunks.

Prompt and tool updates stage a proposal against a published revision. Owner approval locks the resource, verifies the proposal still targets the published revision, appends a new revision, and writes the audit event in the same transaction. Restoration uses the same proposal flow. The release script records content hashes for source and dependency locks in an append-only workspace directory.

```mermaid
stateDiagram-v2
    [*] --> QUEUED
    QUEUED --> RUNNING
    RUNNING --> QUEUED
    RUNNING --> WAITING_FOR_APPROVAL
    RUNNING --> COMPLETED
    RUNNING --> FAILED
    WAITING_FOR_APPROVAL --> QUEUED
    WAITING_FOR_APPROVAL --> COMPLETED
    WAITING_FOR_APPROVAL --> FAILED
    QUEUED --> CANCELLED
    RUNNING --> CANCELLED
    WAITING_FOR_APPROVAL --> CANCELLED
    QUEUED --> TIMED_OUT
    RUNNING --> TIMED_OUT
    WAITING_FOR_APPROVAL --> TIMED_OUT
```
