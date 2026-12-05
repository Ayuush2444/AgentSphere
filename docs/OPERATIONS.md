# Local operations

The default profile runs only on loopback. API request logs use a generated request ID, route pattern, HTTP status, and elapsed time. UI availability is checked using the local home page and API readiness verifies the database and FastAPI health. Logs live in the workspace reports directory.

For stable session and credential encryption across restarts set `SESSION_SECRET` and `STORAGE_SECRET` in the shell before starting. Ephemeral defaults are generated in memory and are suitable for a synthetic demo. An existing encrypted credential requires its original storage key. The default log files contain no request bodies, bearer tokens, or tool secret values.

## Compose profile

With Docker Desktop running in Linux container mode, create an environment file with `.\scripts\compose-env.ps1` and run:

```powershell
docker compose config --quiet
docker compose up --build --wait
docker compose exec api node src/seed.ts
docker compose ps
docker compose down
```

Compose publishes ports 13080 and 14080 on loopback. PostgreSQL, Redis, the processor, and the worker use internal networking. Project-local bind mounts retain PostgreSQL and Redis data. Docker manages image layers and build cache separately. Run `node scripts/verify-compose.ts` after seeding to check readiness, tenant-filtered vector results, idempotency, and worker execution. The worker updates its local heartbeat after each completed polling job.

## Backup and restore

Run `.\scripts\backup.ps1` for the SQLite online backup API and `.\scripts\restore.ps1` to validate the backup in a separate database. Run `.\scripts\verify-postgres-backup.ps1` with Compose running to create a PostgreSQL archive, restore into a temporary database, verify the synthetic organization count, and clean up the temporary database. Both scripts preserve the active database.

## Live adapter

The default provider is a mock. The OpenAI adapter is selected at the tenant provider screen and uses the service-level `OPENAI_API_KEY`; a live request sends the supplied text to OpenAI and may incur charges. The environment example deliberately leaves the key blank. With mock fallback enabled, a failed provider request can yield a mock response. The processor's health result reports presence of a credential.
