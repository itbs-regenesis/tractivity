# Security scans

Everything runs locally; nothing is sent anywhere except what each tool downloads (its own rules
or vulnerability database). Reports go to `docs/reports/security/`. How to read them and what was
done about each finding: `docs/reports/SECURITY_REPORT.md`.

| Command | Tool | Needs |
|---|---|---|
| `pnpm security:audit` | `pnpm audit --prod` | nothing |
| `pnpm security:gitleaks` | gitleaks over the git history (`.gitleaks.toml`) | Docker |
| `pnpm security:semgrep` | Semgrep, TypeScript, Next.js, OWASP rules, telemetry off | Docker |
| `pnpm security:trivy` | Trivy on the `runner` image and on the lockfile | Docker, the image (`docker build --target runner -t uriage-ba:chaos .`) |
| `pnpm security:zap` | OWASP ZAP baseline scan and API scan from `docs/openapi.json` | Docker, the app running on :3200 (`bash scripts/load/serve.sh`) |
| `pnpm security:schemathesis` | Schemathesis fuzzing from `docs/openapi.json` | Docker, the app running on :3200 |

The ZAP and Schemathesis runs attack the app on port 3200 and its throwaway database
`uriage_load` (`pnpm load:prepare`). Never point them at a real server. They use
`RATE_LIMIT_FACTOR=1000` on that test server only (the rate limits would otherwise answer 429 to
most of the attack and hide what is behind them).
