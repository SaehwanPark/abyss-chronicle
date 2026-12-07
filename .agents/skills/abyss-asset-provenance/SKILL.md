---
name: abyss-asset-provenance
description: Review Abyss Chronicle tiles, sprites, effects, or audio for import, replacement, licensing, attribution, and fit in the browser presentation.
---

# Abyss Chronicle asset provenance

Read the proposal's [art, sound, and licensing policy](../../../docs/PROJECT_PROPOSAL.md#6-art-sound-and-licensing) and find the current asset manifest, credits, and loader if they exist. The proposal's candidate sources require verification at the exact file or pack revision before import.

1. Identify the files needed for the slice. At a stable upstream revision or release, verify which files the license covers and who must be credited. For a mixed-license source, inspect file-level notices where relevant and record only the verified subset. Prefer the licenses adopted in the proposal. If a needed asset remains ambiguous, select a verified alternative or report the specific licensing blocker.
2. Record stable asset IDs, repository paths, source URL and revision, original author, SPDX license, attribution, and whether the files were modified. A pack entry can cover files with the same source, author and license when it clearly identifies the included files. Follow the project's manifest format. When making the first import, establish a minimal record using those fields.
3. Update credits and include the required notices with the distributed assets. Commit the runtime files the slice uses and any provenance material needed for attribution or reproducibility. For replacements, check affected consumers and update provenance and credits to match what ships.
4. Check the asset in its intended presentation when the app is available. For tiles or sprites, check scale and legibility against nearby terrain or actors. For audio, check in-game playback under the current browser gesture and mute behavior. Record provenance verification and any browser checks still pending.
