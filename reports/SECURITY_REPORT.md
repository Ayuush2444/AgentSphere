# Security controls and remaining work

| Boundary | Control and evidence |
| --- | --- |
| Tenant records | Membership-first routing, tenant-scoped SQL, and composite references. The backend test run records denied cross-tenant requests |
| Tool execution | Workflow-specific opt-in allowlists and two side-effect-free operations. A denied tool run is tested |
| Credentials | Passwords use salted scrypt. Stored tool credentials use AES-GCM with tenant and tool ID as associated data. API key storage uses SHA-256 digests |
| Model output | Validated bounded text, escaped by React and excluded from tool selection. Workflow plans control step types |
| Usage | Transactionally reserved character-based token estimates and simulated spending. Zero-quota and zero-estimated-spend executions are tested. Provider charges and precise token accounting require additional work |
| Loop prevention | Maximum 12 steps and forward-only transitions. Rejection paths are tested |
| Logging | Route templates and request metadata without bodies or authorization headers |

The capstone evidence covers the controls above using synthetic data. This implementation still needs broader role and resource tests, a full capstone evidence package, continuous dependency scanning, and stronger controls for externally billed provider calls.
