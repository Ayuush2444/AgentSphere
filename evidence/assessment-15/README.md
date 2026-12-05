# Assessment 15 · AI incident simulation

Status: TESTED

Synthetic regressions for tool denial, tenant read, estimate limit, malformed plan, and timeout.

Implementation: backend/test/api.test.ts; processor/test_processor.py.

API: /execute, /generate.

Data: executions, approval_requests, audit_logs.

Run the [local setup and test instructions](../../README.md). For the current assessment, inspect Backend and provider fixture reports. Evidence: reports/INCIDENT_SIMULATIONS.md.

## Checklist

- [x] Scope and implementation locations recorded
- [x] [Setup and demonstration instructions](../../README.md)
- [x] [Design and data model](../../docs/ARCHITECTURE.md)
- [x] Relevant automated results captured
- [ ] All success, invalid-input, authorization, boundary, and failure paths verified for this assessment
- [ ] Every required assessment artifact captured

## Outstanding evidence

Full investigation timelines, severity, alert triage, and recovery drills.
