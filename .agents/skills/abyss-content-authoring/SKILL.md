---
name: abyss-content-authoring
description: Add or tune Abyss Chronicle gameplay definitions, validate content packs, or diagnose objective and exit reachability in generated scenarios.
---

# Abyss Chronicle content authoring

Read the current loader, definitions, and scenario contracts alongside the proposal's [content and scenario design](../../../docs/PROJECT_PROPOSAL.md#4-content-and-scenario-design). Check the mechanics the engine already supports before choosing fields. The proposal's `shield_bash` example is illustrative. During bootstrap, use the real slice to establish the smallest vocabulary it needs.

1. Describe the player decision the content creates and the conditions where it matters. For an optional mission, identify the tradeoff involved in pursuing or abandoning it. Reuse existing mechanics when they express that decision. If a new mechanic is needed, model it as a typed engine rule that data can select and combine. Keep entity IDs out of mechanic dispatch.
2. Keep definition IDs stable and localized labels separate. Follow the existing schema, versioning, and reference rules. When changing accepted data, check affected references and saved-run compatibility under current contracts. Exercise relevant loader failures, such as a missing status reference or an incompatible target and effect, and verify the error identifies the source and field.
3. Verify effective placement as well as valid data. For spawn or loot changes, check a representative eligible and excluded case. For required scenario goals, verify a legal completion route from the start through prerequisite objectives or gates to the exit. Use the current movement and progression rules when assessing reachability. A seeded fixture can expose bad placement. The generation contract must guarantee a valid layout or reject and regenerate it.
4. Exercise at least one meaningful use through the implemented command/session or generation boundary. Record the definition IDs, fixture or seed, and the outcome that demonstrates the intended gameplay. Add targeted invalid-data or placement coverage where the changed contract could otherwise regress.
