#!/bin/sh
# Run from any directory. Preserve Playwright filters and stop on the first failure.
set -eu
cd "$(dirname "$0")/.."
case "${1-}" in
  docs)
    git diff --check
    git diff --cached --check
    exec node --import tsx tools/check-agents.ts
    ;;
  verify)
    [ "$#" -eq 1 ] || exit 2
    npm run typecheck
    npm run quality
    npm test
    shift
    ;;
  browser) shift ;;
  *) echo 'Usage: .agents/check.sh docs | verify | browser [Playwright arguments...]' >&2; exit 2 ;;
esac
npm run build
GULMASIL_FRESH_SERVER=1 exec npm run test:e2e -- "$@"
