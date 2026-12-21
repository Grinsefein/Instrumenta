#!/usr/bin/env bash
set -euo pipefail

# Move to repository root regardless of where the script is invoked from
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

MODE="production"
SKIP_BUILD=0
SKIP_INSTALL=0
PORT_OVERRIDE=""
HOST_OVERRIDE=""

usage() {
  cat <<'EOF'
Usage: ./scripts/host.sh [options]

Builds (in production mode) and hosts the Workdesk web app, API, and WebSocket server.

Options:
  --dev            Run in development mode (Vite middleware; skips dist/ build)
  --skip-build     Skip npm run build in production mode (requires dist/index.html)
  --skip-install   Do not run npm install if node_modules is missing
  --port <port>    Override listening port (default: $PORT or 3000)
  --host <addr>    Override bind host (default: $HOST or 0.0.0.0)
  -h, --help       Show this help message

Environment variables:
  PORT, HOST, DATA_DIR, DB_PATH, WORKSPACE_STORE_PATH, JWT_SECRET,
  TOKEN_TTL_DAYS, ALLOW_REGISTRATION, PUBLIC_URL (also loaded from server/.env or .env)
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dev)
      MODE="development"
      shift
      ;;
    --skip-build)
      SKIP_BUILD=1
      shift
      ;;
    --skip-install)
      SKIP_INSTALL=1
      shift
      ;;
    --port)
      if [[ $# -lt 2 ]]; then
        echo "Error: --port requires a value." >&2
        exit 1
      fi
      PORT_OVERRIDE="$2"
      shift 2
      ;;
    --host)
      if [[ $# -lt 2 ]]; then
        echo "Error: --host requires a value." >&2
        exit 1
      fi
      HOST_OVERRIDE="$2"
      shift 2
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

if [[ -n "$PORT_OVERRIDE" ]]; then
  export PORT="$PORT_OVERRIDE"
fi
if [[ -n "$HOST_OVERRIDE" ]]; then
  export HOST="$HOST_OVERRIDE"
fi

EFFECTIVE_PORT="${PORT:-3000}"
EFFECTIVE_HOST="${HOST:-0.0.0.0}"
EFFECTIVE_DATA_DIR="${DATA_DIR:-$ROOT_DIR/data}"
mkdir -p "$EFFECTIVE_DATA_DIR"

if [[ "$MODE" == "production" ]]; then
  if [[ "$SKIP_BUILD" -eq 0 ]]; then
    echo "==> Building production frontend (npm run build)..."
    npm run build
  elif [[ ! -f dist/index.html ]]; then
    echo "Error: dist/index.html not found. Run without --skip-build to build first." >&2
    exit 1
  fi
  export NODE_ENV="production"
else
  export NODE_ENV="development"
fi

echo "==> Hosting Workdesk"
echo "    Mode:     $NODE_ENV"
echo "    Address:  http://localhost:${EFFECTIVE_PORT} (bound to ${EFFECTIVE_HOST})"
echo "    Data dir: $EFFECTIVE_DATA_DIR"
echo ""

# Replace shell with node so SIGINT/SIGTERM trigger clean shutdown
exec node server/src/main.ts
