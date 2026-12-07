---
name: abyss-engine-contracts
description: Implement or debug Abyss Chronicle turn rules, deterministic engine state, and the shared browser, CLI, and MCP command and observation contracts.
---

# Abyss Chronicle engine contracts

Read the current contracts for the affected rule and the proposal's [architecture and MCP baseline](../../../docs/PROJECT_PROPOSAL.md#5-architecture-and-technical-stack). Find the actual session boundary, transition, observation projection, and relevant tests before choosing where the change belongs. During bootstrap, establish only the boundary needed by the slice.

1. Describe the initial state, command, preconditions, and observable outcome. Identify whether the command is an inspection, a rejection, or a turn-taking action. For a turn-taking action, identify when the scheduler advances and when its ordered events become visible. Inspecting or rejecting a command leaves logical time intact. Verify that a rejection cannot perturb the next valid command's deterministic result.
2. Put the rule in the shared transition. Validate transport input at the boundary and send a typed intent through the same session API from each implemented adapter. Keep random draws and scheduling tie-breaks explicit. If the change touches persisted state, check the current save contract and verify that restoration preserves deterministic continuation for compatible saves.
3. Audit affected observations, affordances, rejections, and events for hidden information. Verify a player-equivalent response against two states that differ only in information the player cannot know when the change might reveal it. Compare outcomes observable through the affected response, including hints about unseen actors or tiles.
4. Record a minimal seed, scenario or content fixture, and action trace. Repeat it with the same initial inputs and versions. Check the relevant state, event order, and time or resource costs. For adapter changes, first exercise the public session contract, then check that the affected adapters submit the same intent and apply its result consistently.

For a blocked move report, first establish whether the destination is known and occupied, then check the documented rejection and time behavior. When the original trace includes an invalid command, compare its next valid transition to the same trace with the invalid command omitted.
