#!/usr/bin/env bash
set -euo pipefail

# Move to repository root regardless of where the script is invoked from
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

SKIP_BUILD=0
SKIP_INSTALL=0
RUN_SMOKE=0
RUN_VISUAL=0

usage() {
  cat <<'EOF'
Usage: ./scripts/test.sh [options]

Runs Workdesk verification checks:
  1. TypeScript type check (npm run typecheck)
  2. Server contract, auth & WebSocket tests (server/test/*.test.ts)
  3. Frontend library unit tests (src/lib/**/*.test.ts)
  4. Production frontend build (npm run build)
  5. Optional live HTTP smoke test (--smoke)
  6. Optional Playwright visual smoke suites (--visual)

Options:
  --skip-build     Skip the Vite production build step
  --skip-install   Do not run npm install if node_modules is missing
  --smoke          Start a temporary server on an ephemeral port and verify HTTP endpoints
  --visual         Run 4-suite headless browser visual smoke checks (Docs pagination, editors, mobile, templates)
  -h, --help       Show this help message
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --skip-build)
      SKIP_BUILD=1
      shift
      ;;
    --skip-install)
      SKIP_INSTALL=1
      shift
      ;;
    --smoke)
      RUN_SMOKE=1
      shift
      ;;
    --visual)
      RUN_VISUAL=1
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Error: Unknown option '$1'" >&2
      usage >&2
      exit 1
      ;;
  esac
done

# Ensure Node.js supports native TypeScript type stripping (>= 22.18 / recommended >= 24)
if ! command -v node >/dev/null 2>&1; then
  echo "Error: Node.js is not installed. Install Node.js >= 24 (or >= 22.18) and try again." >&2
  exit 1
fi

NODE_OK="$(node -p "const [maj,min]=process.versions.node.split('.').map(Number); (maj>22 || (maj===22 && min>=18)) ? 'yes' : 'no'")"
if [[ "$NODE_OK" != "yes" ]]; then
  echo "Error: Node.js >= 22.18 (recommended >= 24) is required (found $(node -v))." >&2
  exit 1
fi

MISSING_DEPS="$(node -e "
const fs = require('fs');
const path = require('path');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const names = Object.keys({ ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) });
const missing = names.filter((n) => !fs.existsSync(path.join('node_modules', n)));
if (missing.length) process.stdout.write(missing.join(', '));
")"

if [[ ! -d node_modules || -n "$MISSING_DEPS" ]]; then
  if [[ "$SKIP_INSTALL" -eq 1 ]]; then
    if [[ ! -d node_modules ]]; then
      echo "Error: node_modules is missing and --skip-install was passed." >&2
    else
      echo "Error: Missing dependencies in node_modules ($MISSING_DEPS) and --skip-install was passed. Run: npm install --legacy-peer-deps" >&2
    fi
    exit 1
  fi
  if [[ -n "$MISSING_DEPS" && -d node_modules ]]; then
    echo "==> Missing dependencies detected ($MISSING_DEPS); syncing node_modules (npm install --legacy-peer-deps)..."
  else
    echo "==> Installing dependencies (npm install --legacy-peer-deps)..."
  fi
  npm install --legacy-peer-deps
fi

echo "==> [1/4] Type checking..."
npm run typecheck

echo "==> [2/4] Running server tests..."
npm test

echo "==> [3/4] Running client library tests..."
CLIENT_TESTS=()
while IFS= read -r file; do
  CLIENT_TESTS+=("$file")
done < <(find src -name '*.test.ts' | sort)

if [[ ${#CLIENT_TESTS[@]} -gt 0 ]]; then
  npx tsx --test "${CLIENT_TESTS[@]}"
else
  echo "No client test files found under src/."
fi

if [[ "$SKIP_BUILD" -eq 0 ]]; then
  echo "==> [4/4] Building production bundle..."
  npm run build
else
  echo "==> [4/4] Skipping production build (--skip-build)."
fi

if [[ "$RUN_SMOKE" -eq 1 ]]; then
  echo "==> Running live HTTP smoke check on an ephemeral port..."
  SMOKE_PORT="$(node -e "const net=require('net'); const s=net.createServer(); s.listen(0,'127.0.0.1',()=>{console.log(s.address().port); s.close();});")"
  SMOKE_DATA_DIR="$(mktemp -d "${TMPDIR:-/tmp}/workdesk-smoke.XXXXXX")"
  SMOKE_LOG="$SMOKE_DATA_DIR/server.log"
  SERVER_PID=""

  cleanup() {
    if [[ -n "$SERVER_PID" ]] && kill -0 "$SERVER_PID" >/dev/null 2>&1; then
      kill "$SERVER_PID" >/dev/null 2>&1 || true
      wait "$SERVER_PID" >/dev/null 2>&1 || true
    fi
    rm -rf "$SMOKE_DATA_DIR"
  }
  trap cleanup EXIT

  NODE_ENV=production \
    PORT="$SMOKE_PORT" \
    HOST=127.0.0.1 \
    DATA_DIR="$SMOKE_DATA_DIR" \
    node server/src/main.ts >"$SMOKE_LOG" 2>&1 &
  SERVER_PID=$!

  READY=0
  for _ in $(seq 1 40); do
    if curl -fsS "http://127.0.0.1:${SMOKE_PORT}/api/v1/health" >/dev/null 2>&1; then
      READY=1
      break
    fi
    if ! kill -0 "$SERVER_PID" >/dev/null 2>&1; then
      echo "Error: Temporary server exited early. Log:" >&2
      cat "$SMOKE_LOG" >&2
      exit 1
    fi
    sleep 0.25
  done

  if [[ "$READY" -ne 1 ]]; then
    echo "Error: Temporary server did not become healthy in time. Log:" >&2
    cat "$SMOKE_LOG" >&2
    exit 1
  fi

  curl -fsS "http://127.0.0.1:${SMOKE_PORT}/api/v1/health" >/dev/null
  curl -fsS "http://127.0.0.1:${SMOKE_PORT}/api/health" >/dev/null
  curl -fsS "http://127.0.0.1:${SMOKE_PORT}/api/docs" >/dev/null
  curl -fsS "http://127.0.0.1:${SMOKE_PORT}/api/android-bundles" >/dev/null
  if [[ "$SKIP_BUILD" -eq 0 && -f dist/index.html ]]; then
    curl -fsS "http://127.0.0.1:${SMOKE_PORT}/" | grep -q '<div id="root">'
  fi
  echo "    Smoke checks passed on port ${SMOKE_PORT}."
fi

if [[ "$RUN_VISUAL" -eq 1 ]]; then
  echo "==> Running Playwright visual smoke test suites..."
  node scripts/visual-smoke.mjs
fi

echo ""
echo "All requested checks passed."
