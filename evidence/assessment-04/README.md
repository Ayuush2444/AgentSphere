# Assessment 04 · AI platform security

Status: TESTED

Tenant scope, role checks, encrypted secrets, scoped hashed keys, allowlists.

Implementation: backend/src/auth.ts; backend/src/policy.ts; backend/src/api.ts.

API: /keys, /tools/{id}/secret.

Data: api_keys, tool_credentials, organization_members.

Run the [local setup and test instructions](../../README.md). For the current assessment, inspect Tenant isolation, allowlist, encryption, key revoke. Evidence: reports/SECURITY_REPORT.md; reports/backend-tests.log.

## Checklist

- [x] Scope and implementation locations recorded
- [x] [Setup and demonstration instructions](../../README.md)
- [x] [Design and data model](../../docs/ARCHITECTURE.md)
- [x] Relevant automated results captured
- [ ] All success, invalid-input, authorization, boundary, and failure paths verified for this assessment
- [ ] Every required assessment artifact captured

## Outstanding evidence

Full role matrix, security events UI, and adversarial coverage.
