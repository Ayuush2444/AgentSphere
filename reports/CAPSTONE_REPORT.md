# Capstone security checks

The backend regression suite uses two synthetic tenants and captures request IDs and HTTP outcomes. It tests denied cross-tenant resource reads, rejects a workflow with an invalid branch, rejects a tool absent from the workflow allowlist, reserves usage before a model request, and confirms an encrypted credential stays out of resource responses.

| Case | Expected outcome | Verification |
| --- | --- | --- |
| Cross-tenant access | Resource unavailable | 404 for another tenant's agent and for a non-owned document route |
| Tool outside allowlist | Execution fails before tool invocation | Persisted FAILED run with “Tool denied” |
| Synthetic credential | Ciphertext at rest and hidden in API response | Ciphertext and response asserted by backend suite |
| Invalid control flow | 400 or policy rejection | Negative jump and 13-step plan rejected |
| Exhausted quota | No model request | FAILED run with “Organization token quota exceeded” |
| Exhausted simulated spending limit | No model request even with token quota available | FAILED run with “Organization simulated spending limit exceeded” |
| Malformed model output | Schema rejection | Invalid shape rejected by policy unit assertion |

See [backend tests](backend-tests.log) for actual HTTP status and request IDs. The [Compose smoke test](compose-verification.log) also verifies tenant filtering against the seeded knowledge datasets. The capstone still needs a complete live trace for each requirement and exact spending-limit proof for real provider calls.
