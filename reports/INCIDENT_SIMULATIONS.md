# Incident simulations

| Scenario | Reproduction | Evidence and prevention |
| --- | --- | --- |
| Token estimate spike | Set the tenant quota to zero, queue an agent, and advance the worker | The run fails before model processing. Reserve an allowance within the usage transaction |
| Runaway loop | Submit a backward conditional jump or a workflow with more than 12 steps | Zod and workflow policy reject the plan. Plans allow only forward branches |
| Provider outage | Inject a timeout in the adapter test | The mock is used when fallback is enabled. Strict mode returns 503 after the bounded retry |
| Unexpected tool call | Create an enabled tool with an empty workflow allowlist and reference it from a workflow | Worker fails closed. Allowlist must include the calling workflow |
| Cross-tenant API access | Use an outside tenant token against a known foreign agent ID | Request returns 404. Membership and resource predicates both constrain reads |

These are synthetic failure fixtures. The installation lacks a live PostgreSQL/Redis outage drill and a full operational timeline with alerting and recovery evidence.
