# Abyss Chronicle — project proposal

Status: initial design baseline (2026-12-07). This is a proposal and roadmap, not a claim of implementation. Update it when a design decision changes; detailed contracts may move into focused specifications as slices mature.

## 1. Concept and product boundaries

Abyss Chronicle (심연록, 深淵錄) is a browser-native, open-source, single-player dungeon-crawling roguelike RPG. It combines DCSS Tiles' tactical decision-making and replayability, Diablo-inspired pointing-device interaction, smooth 2D presentation, and data-defined scenarios and content.

The objective is to lower operational friction without lowering the intellectual demands of play. Build a good game first, not a generic RPG engine or a clone of either reference.

Initial assumptions:
- Traditional turn-based, grid-based simulation; no real-time combat. Player actions advance logical time; menus, inspection and invalid actions do not.
- Procedural dungeons, run-based progression and permadeath; saving resumes a run, not an unrestricted undo feature.
- Desktop browser as the initial target, local-first single-player, no required account, backend or network connection after resources load (offline installation is a later option).
- No multiplayer, persistent power progression, full scripting language, content editor, large overworld or mandatory mobile support before the core loop is fun.
- Korean and English are desirable; use stable identifiers and separate localized strings from mechanics from the outset, without committing to complete translations at every early slice.

## 2. What should make the game fun?

The core loop is explore -> assess -> act -> resolve -> loot/grow -> decide whether to proceed, retreat or pursue another objective.

| Pillar | Intended player experience | Anti-pattern |
| --- | --- | --- |
| Tactical problem solving | Terrain, enemies, abilities and scarce resources create distinct viable solutions | Repeatedly clicking the strongest attack |
| Exploration and discovery | Uncertain rooms, encounters and rewards invite curiosity | Empty corridors, repetitive room templates |
| Adaptive builds | Found equipment changes how a run is played | Strictly dominant upgrades or predetermined builds |
| Risk and reward | Retreat, optional encounters and resource spending matter | Mandatory full clearing or tedious safe farming |
| Emergent narrative | A run produces memorable situations and meaningful consequences | Cosmetic quest text or repetitive scripted errands |

Example: a warrior discovers a poison dagger, adapts to a mobile build, then encounters poison-resistant undead. A captive alchemist can supply fire consumables, but freeing the alchemist requires navigating an elite enemy near a narrow corridor and a volatile trap. The player may fight, improvise, retreat, or abandon the objective. The value comes from the interaction of existing rules, not the number of assets.

Follow the spirit of DCSS: meaningful choices, transparent mechanics, and avoidance of tedious but optimal behavior. Do not import a mechanic simply because the reference game has it. Prefer a few mechanically distinct monsters and items over many stat variants.

## 3. Interaction and presentation

### Input and information

Keyboard and pointing-device paths should reach the same actions and gameplay outcomes. Both must support a complete run, including targeting, inventory, inspection, stairs, wait/rest and escape from dialogs. Provide configurable bindings where practical; do not make hover the only way to obtain information.

| Intent | Keyboard example | Pointer example |
| --- | --- | --- |
| Move | Directions/WASD; configurable diagonal input | Click a known reachable tile; preview path |
| Melee / interact | Direction or context action | Click adjacent hostile, door or object |
| Target an ability | Hotkey, select, confirm | Quick slot, select, confirm |
| Inspect | Look mode, navigate targets | Hover or explicit inspect |
| Pick up, inventory, rest | Dedicated bindings | Context control / HUD |
| Explore | Auto-explore command | Auto-explore control |

These bindings are provisional. Keep the main viewport central, HUD with HP/resources/status and threat information, compact combat log, quick slots, minimap and mission summary as appropriate. Use progressive disclosure, consistent terminology, readable contrast and indicators not solely dependent on color.

Automatic multi-step movement, exploration and rest must revalidate each step and stop on newly perceived threats, damage, important state change, unreachable paths or explicit cancellation. Do not reveal unknown tiles or enemies through pathfinding, previews or warnings. Avoid accidental consumption of valuable resources and unintentional attacks or turns. Show known range, costs, targets and relevant uncertainties before commitment; do not expose hidden RNG results.

### Discrete simulation, continuous presentation

Grid coordinates, occupancy, FOV and action costs are authoritative. Sprites interpolate between logical positions. Engine advancement is independent of requestAnimationFrame, animation duration and browser refresh rate. An action produces ordered domain events; renderers may group concurrent visual effects but cannot determine rules or advance simulation time.

Start with 60–100 ms movement, 100–150 ms melee lunge and simple hit flashes, projectile trajectories, death fades and sound. Treat these as UX tuning hypotheses, not acceptance constants. Support faster/reduced/no animation and mute controls. Keep input buffering bounded; cancel stale queued actions when the player's decision context changes. Animation speed must never alter game outcomes.

## 4. Content and scenario design

Use validated data definitions with stable IDs and references for classes, enemies, abilities, weapons, armor, consumables, status effects, loot tables, biomes, encounter templates, missions, story text and scenarios. A definition is not a runtime entity instance. Track content version and schema version, resolve references once during loading, and report errors with file and field context.

Use a small typed vocabulary of targets, conditions, effects and triggers that grows from actual gameplay: damage, heal, status, push/pull, move, spawn, reveal, terrain changes and event-driven effects. Engine code defines mechanics; data selects and combines them. Avoid arbitrary executable scripts or a general DSL until demonstrated needs warrant it. New mechanic families may require engine code; new variants of existing mechanics should not.

Illustrative ability (not a frozen schema):

    id: shield_bash
    target: adjacent_enemy
    cost:
      stamina: 4
    cooldown: 3
    effects:
      - type: damage
        damage_type: physical
        power_multiplier: 0.8
      - type: knockback
        distance: 1
      - type: apply_status
        status: stunned
        duration: 1
        probability: 0.6

Validate shape, ranges, unique IDs, reference integrity, effect compatibility, spawn/loot constraints and scenario reachability. Use data packs as a future modding seam; no runtime untrusted code loading is needed initially.

### Missions and stories

Prefer independent, replayable scenarios with explicit victory/failure conditions and optional local objectives. Missions should change the player's decisions, not merely add checklists.

- First scenario: recover a relic in a crypt and escape alive; balance depth, supplies and retreat.
- Later candidates: escort prisoners to safety, disable seals in a chosen order, steal treasure and escape rather than kill all enemies.
- Local encounters: rescue an alchemist, accept a cursed weapon, interact with a faction or shrine, share scarce healing with a wounded traveler.
- Model missions through typed events, conditions, objectives, rewards and failures. Check that procedural generation can place required objectives and exits; guarantee a valid completion path or reject/regenerate the layout.

## 5. Architecture and technical stack

A functional, domain-driven simulation is the source of truth. Prefer a small, explicit set of bounded responsibilities over an elaborate DDD or ECS framework.

    UI / renderer / headless runner / MCP adapter
                 |
         application commands + observations
                 |
         pure domain transitions + events
                 |
         validated content + explicit RNG state

Conceptual contract: step(state, action, content) -> { state, events } or a typed rejection. Keep RNG state explicit, seeded and serializable; do not rely on wall-clock time, global randomness, browser APIs or unordered iteration for rules. Separate authoritative state from player-visible observations and presentation state. If monsters act at different speeds, use explicit action costs and deterministic scheduling/tie-breaking. Define invariants for occupancy, HP, death, time, resource usage and event order as each system arrives.

Proposed layout (create only when needed):
- src/engine/: domain types, transitions, combat, AI, scheduling, FOV, pathfinding, generation.
- src/content/: schema, loaders, registry and validation.
- src/application/: sessions, command/observation contract, shared orchestration.
- src/renderer/ and src/ui/: PixiJS, React, keyboard/pointer adapters, HUD.
- src/platform/: browser persistence and audio.
- content/base/, assets/: source data, presentation assets and provenance.
- tools/: headless CLI, MCP server, simulation/content checks.
- tests/: focused contracts and cross-system scenarios; colocate unit tests if simpler.
- docs/: current design, architecture and gameplay contracts, operational instructions.

| Area | Initial choice | Rationale / alternative |
| --- | --- | --- |
| Language | TypeScript strict | Shared engine in browser and Node; explicit domain contracts |
| Build | Vite, npm, lockfile | Small toolchain and static deployment |
| Renderer | PixiJS | Rendering-focused; keep simulation independent. Canvas 2D is acceptable for the first spike if cheaper; Phaser is an alternative if its extra services are justified |
| UI | React + CSS | Accessible DOM controls for HUD and menus; avoid per-frame React state updates |
| Data | YAML authoring -> validated data; JSON acceptable | Readable diffs; prefer one canonical source per definition |
| Validation | Zod, or JSON Schema if tooling interoperability wins | Runtime validation and clear failure messages; avoid duplicate sources of truth |
| Audio | Web Audio or thin library | Respect browser gesture requirements and mute preferences |
| Persistence | IndexedDB; localStorage for settings | Versioned saves; include seed, RNG, content/schema version and state; explicit handling of incompatible saves |
| Tests | Vitest, Playwright | Contract tests plus real browser coverage where needed |
| AI playtest | Node headless runner + MCP SDK | Same application and engine code, no browser required for rules |
| Hosting | Static build (GitHub Pages candidate) | No production server dependency |

Pin compatible versions at the first implementation slice; verify package support and browser behavior then. Avoid speculative abstractions, network layers and dependencies. Bundle or load validated content locally; avoid shipping dev tooling/MCP server to the production client. No current build commands or dependencies are claimed.

### MCP and headless playtesting

Treat MCP as a first-class development interface, not a player-facing server requirement. A Node CLI and local stdio MCP adapter should call the same session/command layer as the browser.

Proposed tools: new_run(seed, scenario, class), observe(session), legal_actions(session) or bounded affordances, act(session, action), get_events(session, cursor), save/load or export_replay, and end_run. Names are illustrative. Return compact structured observations (known map, visible actors, inventory, objectives, recent events, available actions) and typed rejections. A rejected command must not consume a turn. Bound output and multi-action budgets; stop batches at meaningful decision points. Separate explicit privileged diagnostic queries from player-equivalent observations, never use hidden state in ordinary playtesting policies. Use local isolated test saves and avoid arbitrary file paths, shell execution or exposed network endpoints.

Implement the minimal new_run/observe/act loop alongside the first playable slice; add replay, batch policies and diagnostics as needed. Check equivalence of browser, CLI and MCP transitions for identical seed/content/action sequences. Headless tests validate rules; Playwright and visual review validate actual rendering, input and accessibility.

## 6. Art, sound and licensing

Target a cohesive 32x32 pixel-art grid initially, readable silhouettes, consistent perspective/light/palette, and modern uncluttered UI. Evaluate actual assets before fixing resolution or scaling; prefer a coherent base set over a patchwork. Use procedural tweens and particles to animate static sprites rather than requiring bespoke frame sets for every monster.

Candidate sources: [DCSS Tiles repository](https://github.com/crawl/crawl), [Dungeon Crawl 32x32 Tiles](https://opengameart.org/content/dungeon-crawl-32x32-tiles), [Kenney Tiny Dungeon](https://kenney.nl/assets/tiny-dungeon), [Kenney Roguelike/RPG Pack](https://kenney.nl/assets/roguelike-rpg-pack), [Kenney RPG Audio](https://kenney.nl/assets/rpg-audio). These are candidates, not approved imports. Verify the precise asset license and source revision before inclusion; do not assume all DCSS assets are CC0. Do not copy DCSS GPL code into the MIT project. Do not use Diablo assets or proprietary material.

Prefer CC0-1.0 and CC-BY-4.0. Track each file or homogeneous source pack in a manifest with stable asset ID, path, source URL/revision, original author, SPDX license, attribution, and modification indication. Generate human-readable credits and distribute required notices alongside assets. Reject unknown, ambiguous, NC/ND or unapproved licenses; separately review dependencies. Record even CC0 provenance for auditability. Keep source packs, unused binaries and simulation dumps out of the repository unless genuinely required; keep runtime assets and manifests reproducible.

## 7. Roadmap (dependency-ordered vertical slices)

Each phase contains small playable or observable slices, not a single giant PR. Integrate presentation and engine in each slice; use the workflow in [AGENTS.md](../AGENTS.md). Open human issues take precedence over routine roadmap work when actionable.

| Phase | Scope and ordering | Exit criterion |
| --- | --- | --- |
| 0 — playable foundation | Strict TS project; seeded room/corridor generation, movement/FOV, turn loop, one hostile, melee, death and victory/exit; both input paths, basic tiles and interpolation; minimal headless/MCP session | A short complete run in browser and via MCP, same seed/actions produce same state; invalid inputs do not advance time |
| 1 — dungeon loop | Multi-floor generation and stairs, safe auto-explore/rest, items, equipment, progression, save/resume, enemy AI | Explore/fight/loot/grow/descend/finish without developer intervention; save/resume preserves deterministic continuation |
| 2 — tactical depth | Data-defined skills, statuses, ranged combat, terrain effects, differentiated enemies and adaptive builds | Multiple sensible tactics can solve distinct encounters; no universally dominant default action in curated cases |
| 3 — scenarios and missions | First complete relic scenario, objectives, optional encounters, failure/reward, narrative text | Required targets reachable; pursuing or abandoning optional objectives changes play meaningfully |
| 4 — content and balance | Additional classes, enemies, biomes, equipment and missions; seeded policy simulations, tuning | Repeated runs differ in decisions and builds, not just layout; known degenerate strategies investigated |
| 5 — public MVP | Polish, audio, onboarding, accessibility, performance, credits, docs, static deployment, content authoring guide | New player can complete a run without assistance; keyboard/pointer parity and documented clean build/play verified |

Phase 0 should be very small (one floor, one enemy type and one win condition). The first public MVP may target one scenario, 8–10 floors, 4 classes, 3 biomes, 20–30 ordinary enemy types, 3 bosses, 15–20 weapons, 10–15 armor types, 15 consumables, 20–30 active skills and 10–15 local encounters, with 45–90 minute runs. These are sizing hypotheses, not required quotas. Reduce scope if the loop is already satisfying or content is redundant. Implement the smallest scenario objective early; richer mission framework can wait until phase 3.

## 8. Evaluation: translate metrics into player experience

Run seeded batches with reproducible policy bots (aggressive, defensive, resource-conserving, exploration-focused) and curated tactical fixtures. Separate player-visible and diagnostic data. Use paired seeds when comparing changes; report policy limitations, effect magnitude, representative runs and regressions. No statistical significance gate or arbitrary equal-win-rate target.

| Dimension | Evidence | Player-facing interpretation |
| --- | --- | --- |
| Correctness | Repeated seed/action traces, save roundtrip, invalid-action invariants, no unreachable required goals | Fair, reproducible runs; no softlocks |
| Tactical depth | Policy performance gap; curated terrain/ability decisions; review of dominant actions | Better judgment creates meaningful advantages |
| Build diversity | Equipment/ability choices, survival conditioned on class and seed, distinct tactical patterns | Found loot changes how one plays |
| Exploration | Layout/encounter distributions, dead-end and backtrack burden, discovery rate | New runs feel different; little empty walking |
| Resource pressure | Use timing, death with unused items, rest/farming patterns | Consumables matter without forcing tedious optimization |
| Mission design | Completion/abandonment, opportunity cost and representative trajectories | Optional goals produce genuine tradeoffs |
| Interaction | Task completion, inputs, errors, unwanted turns, animation wait; compare keyboard/pointer | Intention translates into action with little friction |
| Difficulty | Depth-specific deaths, causes, telegraphing, recovery opportunities | Losses are understandable and teachable |

Keep automated tests and playtest evidence proportionate. Set quantitative targets only after a baseline or explicit contract exists; deterministic equivalence, invalid-action no-turn and required reachability are hard invariants. Automated policies identify issues, not subjective fun. Record qualitative observations and actual human play when available; do not block routine progress on a human being present. Prioritize removing dominant strategies and boring repetition over adding features.

## 9. References and decision status

- [DCSS design philosophy](https://github.com/crawl/crawl/blob/master/crawl-ref/docs/develop/philosophy.md) and [DCSS project](https://crawl.develz.org/).
- [PixiJS](https://pixijs.com/), [Vite](https://vite.dev/), [Model Context Protocol](https://modelcontextprotocol.io/).
- [CC0](https://creativecommons.org/publicdomain/zero/1.0/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Chosen initial direction: discrete turn-based rules with continuous rendering; local-first browser; metadata-driven content; headless/MCP parity; independent MIT code and verified asset licenses. Exact package versions, action timing, schema fields, balance, art pack and MVP quantities remain subject to implementation evidence. Record significant changes in the relevant PR and update this proposal; avoid parallel stale specifications.
