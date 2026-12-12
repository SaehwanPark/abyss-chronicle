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
  replay)
    shift
    case "${1-}" in
      classic) script=cli ;;
      adventure) script=experiment:clock ;;
      *) echo 'Expected classic or adventure' >&2; exit 2 ;;
    esac
    shift
    work=$(mktemp -d)
    trap 'rm -rf "$work"' EXIT
    for run in first second; do
      npm run --silent "$script" -- "$@" > "$work/$run"
    done
    cmp "$work/first" "$work/second"
    cat "$work/first"
    exit 0
    ;;
  verify)
    [ "$#" -eq 1 ] || exit 2
    npm run typecheck
    npm run quality
    npm test
    shift
    ;;
  browser) shift ;;
  *) echo 'Usage: .agents/check.sh docs | verify | browser [filters...] | replay classic|adventure [arguments...]' >&2; exit 2 ;;
esac
npm run build
GULMASIL_FRESH_SERVER=1 exec npm run test:e2e -- "$@"
