#!/usr/bin/env bash
# One entry for the Docker based scanners. See scripts/security/README.md.
#   bash scripts/security/run.sh gitleaks|semgrep|trivy|zap|schemathesis
set -u
tool="${1:-}"
out="docs/reports/security"
mkdir -p "$out"
here="$(pwd -W 2>/dev/null || pwd)"
export MSYS_NO_PATHCONV=1

# The attack must not be able to switch off the account it attacks with, so the account and session
# routes are left out of the specification it is given (they are covered by the integration tests).
filtered_spec() {
  node -e "
    const fs = require('fs');
    const spec = JSON.parse(fs.readFileSync('docs/openapi.json', 'utf8'));
    const skip = /^\/api\/v1\/(users|auth\/(logout|change-password|sessions|2fa|trusted-devices))/;
    for (const path of Object.keys(spec.paths)) if (skip.test(path)) delete spec.paths[path];
    fs.writeFileSync('$out/openapi-scan.json', JSON.stringify(spec));
  "
}

session() { node -e "console.log(JSON.parse(require('fs').readFileSync('.load/sessions.json','utf8'))['$1'])"; }

case "$tool" in
  gitleaks)
    docker run --rm -v "$here:/repo" zricethezav/gitleaks:v8.30.1 detect --source /repo --no-banner --redact \
      -c /repo/.gitleaks.toml --report-format json --report-path "/repo/$out/gitleaks.json"
    ;;
  semgrep)
    docker run --rm -v "$here:/src" -e SEMGREP_SEND_METRICS=off returntocorp/semgrep semgrep scan \
      --config p/typescript --config p/nextjs --config p/owasp-top-ten --config p/security-audit \
      --metrics=off --exclude node_modules --exclude .next --exclude docs --exclude tests --exclude scripts/load \
      --json -o "/src/$out/semgrep.json" /src/src /src/scripts
    ;;
  trivy)
    docker run --rm -v /var/run/docker.sock:/var/run/docker.sock -v trivy-cache:/root/.cache aquasec/trivy:latest \
      image --severity HIGH,CRITICAL --format json -o /dev/stdout "${TRIVY_IMAGE:-tractivity:chaos}" > "$out/trivy-image.json"
    docker run --rm -v "$here:/repo" -v trivy-cache:/root/.cache aquasec/trivy:latest \
      fs --scanners vuln,misconfig --timeout 15m --severity HIGH,CRITICAL \
      --skip-dirs node_modules --skip-dirs .next --skip-dirs .load --skip-dirs docs --skip-dirs tests \
      --format json -o "/repo/$out/trivy-fs.json" /repo
    ;;
  zap)
    filtered_spec
    # two passes: a Manager (every staff route) and a BA (the BA routes)
    for who in manager1 ba01; do
      token="$(session "$who")"
      replacer="-config replacer.full_list(0).description=session -config replacer.full_list(0).enabled=true -config replacer.full_list(0).matchtype=REQ_HEADER -config replacer.full_list(0).matchstring=Cookie -config replacer.full_list(0).replacement=tractivity_session=$token"
      replacer="$replacer -config replacer.full_list(1).description=csrf -config replacer.full_list(1).enabled=true -config replacer.full_list(1).matchtype=REQ_HEADER -config replacer.full_list(1).matchstring=X-Requested-With -config replacer.full_list(1).replacement=tractivity"
      replacer="$replacer -config replacer.full_list(2).description=origin -config replacer.full_list(2).enabled=true -config replacer.full_list(2).matchtype=REQ_HEADER -config replacer.full_list(2).matchstring=Origin -config replacer.full_list(2).replacement=http://host.docker.internal:3200"
      docker run --rm -v "$here/$out:/zap/wrk:rw" -v "$here/$out/openapi-scan.json:/zap/openapi.json:ro" ghcr.io/zaproxy/zaproxy:stable \
        zap-api-scan.py -t /zap/openapi.json -f openapi -O http://host.docker.internal:3200 \
        -r "zap-api-$who.html" -J "zap-api-$who.json" -I -T 15 -z "$replacer"
    done
    docker run --rm -v "$here/$out:/zap/wrk:rw" ghcr.io/zaproxy/zaproxy:stable \
      zap-baseline.py -t http://host.docker.internal:3200 -r zap-baseline.html -J zap-baseline.json -I -m 3
    ;;
  schemathesis)
    filtered_spec
    token="$(session manager1)"
    docker run --rm -v "$here/$out/openapi-scan.json:/openapi.json:ro" -v "$here/$out:/out" schemathesis/schemathesis:stable run /openapi.json \
      --origin http://host.docker.internal:3200 \
      -H "Cookie: tractivity_session=$token" -H "X-Requested-With: tractivity" -H "Origin: http://host.docker.internal:3200" \
      --checks all --max-examples 25 --workers 1 --max-time 600 --continue-on-failure \
      --exclude-path-regex '/auth/(logout|change-password|sessions|2fa|trusted-devices)' \
      --report junit --report-dir /out
    ;;
  *)
    echo "usage: bash scripts/security/run.sh gitleaks|semgrep|trivy|zap|schemathesis"; exit 2 ;;
esac
