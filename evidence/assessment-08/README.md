# Assessment 08 · AI provider integrations

Status: TESTED

Mock and live adapter code, persisted vectors, deterministic tool adapters.

Implementation: processor/main.py; backend/src/engine.ts.

API: /generate, /retrieve, /resources/providers.

Data: resources, document_chunks.

Run the [local setup and test instructions](../../README.md). For the current assessment, inspect Provider outage fixture; browser retrieval. Evidence: reports/processor-tests.log; reports/playwright.log.

## Checklist

- [x] Scope and implementation locations recorded
- [x] [Setup and demonstration instructions](../../README.md)
- [x] [Design and data model](../../docs/ARCHITECTURE.md)
- [x] Relevant automated results captured
- [ ] All success, invalid-input, authorization, boundary, and failure paths verified for this assessment
- [ ] Every required assessment artifact captured

## Outstanding evidence

Live provider request and external tool API. The [Compose smoke test](../../reports/compose-verification.log) verified PostgreSQL vector retrieval.
