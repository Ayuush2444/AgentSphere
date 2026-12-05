# AgentSphere

AgentSphere is a localhost multi-tenant workspace for agents, prompts, workflows, document retrieval, approvals, and simulated billing. The default profile uses the local mock model and a project-local SQLite database. The Compose profile defines PostgreSQL with pgvector, Redis, and a separate BullMQ worker.

If the verified Compose stack is still running, open [the Compose workspace](http://127.0.0.1:13080). Its [Swagger UI](http://127.0.0.1:14080/docs/) uses the Compose API port. Run `docker compose down` from the workspace to stop that profile and retain its bind-mounted data.

## Start on Windows

Requires Python 3.11+, Node 24+, npm, and PowerShell. Use installed Microsoft Edge or a Playwright Chromium installation for the browser tests. Docker Desktop is required for the separate Compose profile.

```powershell
.\scripts\setup.ps1
.\scripts\start.ps1
.\scripts\health-check.ps1
```

Open [AgentSphere](http://127.0.0.1:3000). Sign in with `owner@atlas.example` and `AgentSphere-Demo-2026`. Other seeded members use `builder`, `operator`, or `auditor` at `atlas.example`, `orbit.example`, or `signal.example`. The Atlas owner also has platform metadata access. All records and accounts are synthetic. Use a clean database and set a different `DEMO_PASSWORD` before enabling seed data outside a demo.

The setup script installs Python dependencies in `.venv` and npm packages in each app directory. It starts the processor and API briefly, applies SQL schema files, and seeds the three organizations. The start script launches Next.js on port 3000, Express on 14000, and FastAPI on 18000. Run `.\scripts\stop.ps1` to stop services and retain the database. The batch wrappers call the corresponding PowerShell scripts.

## Demonstrate the main flows

1. In **Knowledge**, upload [the synthetic release policy](sample_data/release-policy.txt), inspect its chunks, and search for “release”.
2. In **Agent Studio**, inspect an agent, enter synthetic test input, and select **Run**. In **Executions**, inspect the result and step trace.
3. In **Workflows**, run **Publication review**. In **Approvals**, approve it as an owner. Inspect the completed execution to verify the allowlisted uppercase preview.
4. In **Prompt Studio**, submit a revision with a change summary, approve it as an owner, and compare it with the previous version. Propose a restoration to republish an earlier revision.
5. Sign in to a second organization and inspect its dashboard, knowledge, and run history. The backend API tests exercise attempted cross-tenant reads.

## Tests and evidence

Run `.\scripts\test.ps1` with local services stopped. Run `.\scripts\evidence.ps1` for tests, screenshots, and the SQLite backup and isolated restore. The [assessment matrix](docs/ASSESSMENT_TRACEABILITY_MATRIX.md), [completion checklist](reports/FINAL_COMPLETION_CHECKLIST.md), and [final project report](reports/FINAL_PROJECT_REPORT.md) distinguish implemented, tested, and outstanding work.

## API and architecture

- [Swagger UI](http://127.0.0.1:14000/docs/) and [FastAPI documentation](http://127.0.0.1:18000/docs) run locally.
- [OpenAPI](docs/api/openapi.json) and [Postman collection](docs/api/AgentSphere.postman_collection.json) can be regenerated with `node scripts/export-api.ts`.
- [Architecture and ER diagram](docs/ARCHITECTURE.md) cover service ownership and transaction boundaries.
- [Operations runbook](docs/OPERATIONS.md) covers Docker, backups, logs, and optional model credentials.
- [Integration status](docs/INTEGRATIONS_STATUS.md) lists the default mock, live adapter, and limits.

The source lives in `frontend`, `backend`, and `processor`. Schema files live under `backend/migrations`. Local database and backups live under `data`. Test reports and captured evidence live under `reports`.
