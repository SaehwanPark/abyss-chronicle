---
name: abyss-headless-playtest
description: Reproduce Abyss Chronicle gameplay defects or evaluate tactics and balance with seeded traces, curated encounters, and player-equivalent CLI or MCP playtests.
---

# Abyss Chronicle headless playtesting

Find the implemented run instructions, session controls, and supported observation modes. Consult the proposal's [headless interface](../../../docs/PROJECT_PROPOSAL.md#mcp-and-headless-playtesting) and [evaluation criteria](../../../docs/PROJECT_PROPOSAL.md#8-evaluation-translate-metrics-into-player-experience). If CLI and MCP are unavailable, use existing public session fixtures where possible and state what could be reproduced. If the session is also unavailable, record the proposed seed, intents, and expected outcome as a reproduction plan.

## Reproduce a defect

- Capture the engine revision, content version or revision, seed, scenario, class or starting fixture, and ordered commands. Keep the rejected commands if their presence matters. Use isolated sessions or test saves.
- Record the first observable divergence, including the expected outcome and the actual turn, event, observation, or terminal state. Reduce the trace while preserving the failure and rerun it against the same inputs. After a fix, replay the original case and a nearby valid path when it helps confirm behavior.

## Compare tactics or balance

- Pair the same seeds and starting scenarios across versions. Fix the policy, its randomness if used, and its stopping conditions. Use a curated encounter to explain a representative difference in choices, then use seeded batches when spread or frequency matters.
- Drive ordinary policies only with observations and affordances available to the player. Bound batches and stop at decision points the policy must handle. If privileged diagnostics help explain a result, label them and keep them out of policy decisions and player-equivalent results.
- Report compact evidence such as a pass/fail trace, paired outcomes and effect size, a representative decision, and policy limitations. Tie metrics to the scoped experience, such as retreat viability, wasted backtracking, consumable timing, or one action crowding out alternatives. Use real-browser checks for claims about input, presentation, or accessibility.
