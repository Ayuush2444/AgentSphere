# Test coverage and reproduction

| Suite | Command | Evidence |
| --- | --- | --- |
| Backend integration and policy | `node --experimental-test-coverage --test backend/test/api.test.ts` | [TAP-style output and coverage](backend-tests.log) |
| Backend TypeScript | `.\scripts\check-local.ps1` | [Local CI log](local-ci.log) |
| Processor | `.venv\Scripts\python.exe -m pytest processor -q` | [pytest output](processor-tests.log) |
| Frontend components | Run `node node_modules/vitest/vitest.mjs run` from frontend | [Vitest output](frontend-tests.log) |
| Frontend build | `npm.cmd --prefix frontend run build` | [Next.js compile and type-check](frontend-build.log) |
| Browser | Run Playwright from frontend with `PLAYWRIGHT_BASE_URL=http://127.0.0.1:13080` while Compose is running | [Playwright output](playwright.log) and [screenshots](screenshots/) |
| Mock evaluations | `.venv\Scripts\python.exe -m processor.evaluate` | [Fixture scores](prompt-evaluations.json) |
| Document benchmark | `.venv\Scripts\python.exe -m processor.benchmark` | [30 measured samples](processor-benchmark.json) |

The captured backend run passed eight tests with 76.21% line coverage, 71.84% branch coverage, and 72.28% function coverage. Processor tests passed seven cases, including PDF and DOCX extraction, timeout, fallback, and streaming. Frontend component tests passed two cases. The browser journey passed on the Compose stack and produced eighteen screenshots. These suites use synthetic records and the mock adapter or injected provider faults. Coverage percentages apply to the measured backend files only.
