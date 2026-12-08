---
name: abyss-browser-interaction
description: Implement or verify Abyss Chronicle browser controls, keyboard and pointer parity, targeting, safe auto-explore or rest, focus, and animation-independent outcomes.
---

# Abyss Chronicle browser interaction

Read current input and session contracts and the proposal's [interaction and presentation design](../../../docs/PROJECT_PROPOSAL.md#3-interaction-and-presentation). Pick a concrete player task and trace both input paths from intent through the shared command boundary to the visible result. Read the Korean [UI/UX design guidelines](../../../docs/UI_UX_DESIGN.md) for the current product-level camera, HUD, interaction mode, information disclosure, and browser acceptance contracts. Treat proposed bindings, layout budgets and animation durations as provisional; preserve turn safety and player-knowledge boundaries. For UI work, verify the applicable guideline sections and the content-expansion gate.

1. Verify both paths can complete the task with equivalent logical results, including inspection, confirmation, or cancellation as applicable. Keep meaningful target, cost, and outcome information accessible without hover or reliance on color alone. For dialogs and targeting, check focus on entry and exit and check that dismissal does not trigger a turn.
2. Build path previews, affordances, and warnings from player knowledge. Where multi-step movement, rest, or exploration exists, revalidate each step against the latest state. Exercise a meaningful interruption, such as a newly perceived threat or cancellation, and verify that no extra command runs after the stop. Discard queued intents that no longer match the player's decision context.
3. For presentation changes, derive motion and feedback from resolved engine events. Exercise the same commands with the supported normal and reduced or disabled motion settings and compare logical outcomes. Verify that every turn comes from a resolved command, including when input is buffered or an animation finishes.
4. Use the implemented app and a targeted browser check for changed input, focus, and visual behavior. On the same seeded setup where practical, record the keyboard and pointer actions, visible result, and unintended or missing turns. If the browser app is unavailable, report browser verification as pending and state which session-level claims can be checked.
