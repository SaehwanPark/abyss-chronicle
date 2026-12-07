# AGENTS.md — Abyss Chronicle

These instructions govern all work in this repository. The owner is not assumed to be present during development. Deliver small, verified vertical slices autonomously.

## 1. Orientation and source of truth

Read [README.md](README.md), [docs/PROJECT_PROPOSAL.md](docs/PROJECT_PROPOSAL.md), relevant current specs, open issues and active PRs before changing behavior. The proposal defines product intent and roadmap; current detailed contracts supersede its provisional implementation sketches when reconciled. Do not treat planned features as implemented. Resolve conflicting documents in the same slice; do not silently change product intent to match a bug.

Priority: explicit owner requests and actionable human issues, existing in-progress work, then the next dependency-ready roadmap slice. Inspect the issue/PR history and avoid duplicating another agent's work. If an issue is blocked, document why and proceed with independent work. Do not create a backlog of speculative issues in place of implementation.

### Project skills

Load the relevant `SKILL.md` from `.agents/skills/` when its workflow matches the task. For work across boundaries, use the applicable skills together. Current code and specs establish the available commands and contracts.

| Skill | Use for |
| --- | --- |
| [abyss-engine-contracts](.agents/skills/abyss-engine-contracts/SKILL.md) | Turn rules, deterministic transitions, or the shared command and observation boundary |
| [abyss-content-authoring](.agents/skills/abyss-content-authoring/SKILL.md) | Data-defined gameplay, content validation, or procedural objective placement |
| [abyss-headless-playtest](.agents/skills/abyss-headless-playtest/SKILL.md) | Seeded gameplay reproduction, CLI/MCP playtesting, or balance comparisons |
| [abyss-browser-interaction](.agents/skills/abyss-browser-interaction/SKILL.md) | Keyboard and pointer parity, targeting, automation, or presentation timing |
| [abyss-asset-provenance](.agents/skills/abyss-asset-provenance/SKILL.md) | Importing, replacing, or auditing tiles, sprites, effects, or audio |

## 2. Engineering rules

- Type- and domain-driven programming: model game concepts, valid states and transitions explicitly. Use strict TypeScript; discriminated unions, narrow types, exhaustive cases and typed errors where they improve correctness. Avoid any, unsafe assertions and invalid states hidden behind generic bags of properties. Validate external content, saved data and MCP inputs at boundaries; use typed validated data inside.
- Functional programming: prefer pure functions, composition, explicit inputs and returned state/events. Keep I/O, clocks, persistence, renderer and MCP transport at boundaries. Avoid ambient RNG and mutable global state. Use local mutation or data-oriented storage only when justified by simplicity/performance, with externally clear contracts. No blanket class ban, but prefer functions and plain data to inheritance and needless DI frameworks.
- One authoritative engine: browser, CLI and MCP share application commands and transitions. Rendering and audio never decide rules or advance logical time. Seeded randomness and stable ordering must make replay deterministic for matching engine/content versions. Player-equivalent observations must not leak hidden information.
- Content is data: new instances/variants of existing mechanics should be expressible through validated definitions, not hardcoded IDs, per-monster branches or UI logic. Implement general mechanics only as real content demands them; do not build a generic scripting platform.
- Keep code readable for human review: 2 spaces for indentation, no hard tabs or non-breaking Unicode spaces; prefer topologically ordered function definitions (helpers before callers) within modules where practical. Use precise names, cohesive modules and simple control flow. Prefer existing conventions and a small dependency surface.
- Write helpful JSDoc/docstrings for public domain contracts, non-obvious semantics, invariants, units, side effects, error behavior and tricky algorithms. Add comments for why, tradeoffs and surprising constraints, not line-by-line restatements. Keep comments correct as code evolves.
- Keep repository size reasonable: do not commit caches, builds, bulk simulation logs or unused asset archives. Include only useful reproducible fixtures and runtime assets. Verify provenance and licenses before importing external assets (see proposal).
- Protect player experience: tactical depth over feature count; keyboard/pointer parity, readable outcomes, safe automation, and animation-independent rules. No tedious optimal strategies by design. Prefer accessible controls and explainable failure.

## 3. Tests are executable contracts

Unit tests define observable function/domain contracts rather than implementation details. Cover meaningful normal cases, boundaries, invalid input, invariants and regressions. A test should have a specific reason to exist. Do not test trivial getters, language/library behavior, private helper call sequences or duplicate equivalent cases across layers. Prefer table-driven cases for equivalent classes. Refactor tests with production code frequently: remove redundancy, simplify fixtures, and replace brittle snapshots/mocks with assertions on meaningful outcomes. Never delete a useful failing contract merely to obtain green tests.

Use the cheapest sufficient validation:
- Pure domain logic: focused unit contracts and deterministic seeded fixtures; property/invariant checks where they add coverage.
- Cross-system behavior: small integration tests through the real command/session API. Validate content schemas/references and generation reachability.
- Gameplay, balance and AI: headless CLI/MCP by default when GUI is not under test. Reuse real engine; preserve seed, content version, action trace and compact evidence. Evaluate player-equivalent policies separately from privileged diagnostics.
- Rendering, animation, focus, input mapping, browser persistence and accessibility: targeted real-browser/Playwright testing; inspect visuals where needed. Do not claim headless checks prove GUI correctness.
- Code or runtime-affecting content/config changes: run relevant contract tests, type checks, build and integration/browser checks as appropriate to the risk; broaden checks for shared core changes. Before merge, run the applicable established CI checks and report actual results.
- Documentation-only or other changes with neither codebase nor runtime behavior changes: do not run unit tests; conserve tokens and compute. Inspect links, consistency, formatting and diff instead. Asset/content/config changes affecting runtime are not documentation-only.

Do not invent test commands before scripts exist, or claim checks that were not run. Maintain runnable MCP/headless instructions as soon as those tools are implemented. Record commands, seed/replay where relevant, pass/fail, and skipped checks with reasons in the PR. No arbitrary test-count or coverage quota.

## 4. Default workflow: one vertical slice

1. Read current state, issue/PR context, relevant contracts and roadmap; select the smallest cohesive end-to-end improvement. State scope, non-goals, dependencies and observable acceptance criteria. Reuse an existing matching WIP PR rather than duplicating it.
2. Sync main without overwriting unrelated work. Create a short-lived descriptive branch from main. Make a small meaningful initial commit and push it; open a WIP/draft PR early, before most implementation. The PR description must explain what changes, why (player or engineering benefit), how (approach and affected contracts), acceptance checklist and planned validation. Link related issues without prematurely closing them.
3. Implement end-to-end, not isolated speculative layers. Push coherent commits as progress occurs; do not leave significant completed work only locally. Record decisions, plan changes, evidence, caveats and blockers in PR conversation when useful, especially before handing off or switching models. Keep the PR body current; avoid repetitive status spam.
4. Validate against acceptance criteria and actual gameplay. Review the diff for contract consistency, simplicity, regressions, data/license correctness and test proportionality. Run required checks or report and resolve real blockers. Use MCP/headless instead of GUI when appropriate.
5. Before completion, synchronize affected core documents (README and translation if present, current design/specs, roadmap/status, run instructions, MCP/CLI contracts and agent guidance as relevant). Remove stale claims; do not add unnecessary documents or duplicate existing guidance. Update release/version bookkeeping only under an adopted versioning policy and actual applicable changes.
6. Push final commits. Update the PR with completed checklist, validation evidence, decisions and known limitations. Mark ready, respect required checks and review gates, merge into main when complete and authorized, verify merge, and delete the temporary remote/local branch if it is no longer used. Do not force-push main or bypass protections. If unable to merge or delete, record the exact blocker and leave an actionable state. Do not wait for optional human review merely out of habit; follow actual repository rules.
7. Sync main, verify final state, and proceed to the next actionable issue or dependency-ready roadmap slice unless explicitly asked to stop. An incomplete slice stays open with clear next steps and evidence; never label it complete merely because the session ends.

Initial empty-repository bootstrap and explicitly authorized documentation-only maintenance may be committed directly to main; do not use this exception for routine runtime implementation.

## 5. Human bug reports and feature requests

GitHub Issues are the owner-to-agent task channel. Check open issues regularly at slice boundaries. For a bug, reproduce it (prefer a minimal seed/action trace or test), identify the violated contract, fix and verify. For a feature, translate the request into acceptance criteria and choose a reasonable implementation, maintaining product goals. Related work may be split into multiple dependent PRs; keep the issue open until the requested scope is actually resolved.

Follow the same vertical-slice PR workflow. After successful merge and verification, post an issue comment summarizing the original problem/request, how it was addressed, PR/commit links, tests or playtest evidence and any limitations. Only then close the issue as completed. Avoid automatic closing keywords in PRs when they would close the issue before this summary. If declined, duplicate or blocked, explain the disposition and link relevant work; do not close as completed without evidence. Do not close partially resolved issues.

## 6. Autonomous judgment and handoff

Default to action: humans are not sitting at the terminal. Make the most reasonable decision under ambiguity, favoring simple reversible changes consistent with the project. Record materially important assumptions and tradeoffs in the PR and update the appropriate contract. Investigate using repository history, tests, headless play and documentation rather than requesting confirmation for routine decisions. Continue unblocked work if a dependency cannot be resolved.

Escalate only when truly necessary (e.g. credentials, irreversible destructive actions, licensing uncertainty for a required asset, major product direction conflict, or mandatory approval). Never circumvent access controls, expose secrets, make external paid commitments or discard unrelated work. Explain what was tried, what remains blocked, and the next concrete step; do not pretend success.

A new agent should be able to resume from main, the current proposal/specs, open issues and WIP PRs without relying on private chat history. Keep this handoff trail compact and accurate.

## 7. Definition of done

A slice is done when the scoped user-visible or engineering outcome works, acceptance criteria and relevant invariants are met, appropriate validation was actually performed, code and docs agree, provenance is recorded if applicable, and the PR is merged (or the precise merge blocker is recorded). For human issues, also post the resolution comment before closing. The number of features, tests, commits or lines is never the measure of success.
