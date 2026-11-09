# Security scans

Everything runs locally; nothing is sent anywhere except what each tool downloads (its own rules
or vulnerability database). Reports go to `docs/reports/security/`. How to read them and what was
done about each finding: `docs/reports/SECURITY_REPORT.md`.

| Command | Tool | Needs |
|---|---|---|
| `pnpm security:audit` | `pnpm audit --prod` | nothing |
| `pnpm security:gitleaks` | gitleaks over the git history (`.gitleaks.toml`) | Docker |
| `pnpm security:semgrep` | Semgrep, TypeScript, Next.js, OWASP rules, telemetry off | Docker |
| `pnpm security:trivy` | Trivy on the `runner` image and on the lockfile | Docker, the image (`docker build --target runner -t tractivity:chaos .`) |
| `pnpm security:zap` | OWASP ZAP baseline scan and API scan from `docs/openapi.json` | Docker, the app running on :3200 (`bash scripts/load/serve.sh`) |
| `pnpm security:schemathesis` | Schemathesis fuzzing from `docs/openapi.json` | Docker, the app running on :3200 |

The ZAP and Schemathesis runs attack the app on port 3200 and its throwaway database
`tractivity_load` (`pnpm load:prepare`). Never point them at a real server. They use
`RATE_LIMIT_FACTOR=1000` on that test server only (the rate limits would otherwise answer 429 to
most of the attack and hide what is behind them).

## Strix (AI pentest agent): not part of the local, offline set

Strix (github.com/usestrix/strix) is an agent that attacks a target with the help of an LLM. It needs an API
key of an LLM provider (`STRIX_LLM`, `LLM_API_KEY`) and pulls a Docker sandbox image, and what it sees
(responses, pages, findings) is sent to that provider. So it is a decision of the owner, not something a script
here does by itself. If you choose to run it: only against the throwaway test server (`bash scripts/load/serve.sh`,
port 3200, database `tractivity_load`, demo data only), never against the pilot server, and with the sessions in
`.load/sessions.json` as test accounts. Record the result in `docs/reports/SECURITY_REPORT.md`.
