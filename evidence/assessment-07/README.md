# Assessment 07 · Agent orchestration engine

Status: TESTED

Bounded steps, durable execution, approval, cancellation, idempotency.

Implementation: backend/src/engine.ts; backend/src/api.ts.

API: /execute, /executions, /approvals.

Data: executions, execution_steps, approval_requests.

Run the [local setup and test instructions](../../README.md). For the current assessment, inspect Approval transition and tool/quota outcomes. Evidence: reports/backend-tests.log; reports/screenshots.

## Checklist

- [x] Scope and implementation locations recorded
- [x] [Setup and demonstration instructions](../../README.md)
- [x] [Design and data model](../../docs/ARCHITECTURE.md)
- [x] Relevant automated results captured
- [ ] All success, invalid-input, authorization, boundary, and failure paths verified for this assessment
- [ ] Every required assessment artifact captured

## Outstanding evidence

Worker crash drill, deadline and cancel regression tests, step dependency DAG.
