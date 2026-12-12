# 굴마실 · Gulmasil

A browser-native, open-source dungeon-crawling roguelike RPG with traditional tactical depth, modern controls, and data-driven content.

[한국어 README](README.md) · [Play Online (GitHub Pages)](https://saehwanpark.github.io/gulmasil/) · [Releases](https://github.com/SaehwanPark/gulmasil/releases) · [Project proposal](docs/PROJECT_PROPOSAL.md) · [Development guide](AGENTS.md) · [Changelog](CHANGELOG.md) · [Content authoring](docs/CONTENT_AUTHORING.md) · [Asset provenance](docs/ASSET_PROVENANCE.md)

**Play in Browser:** Launch directly on [GitHub Pages](https://saehwanpark.github.io/gulmasil/) with zero setup, or download a static web bundle from [Releases](https://github.com/SaehwanPark/gulmasil/releases).

**Status: v1.31.0 (Adventure map coverage, warnings and multi-shot confirmation).** After a dialog closes, keyboard focus returns to the game area; Tab and Shift+Tab stay within open dialogs. Equipment previews show the resulting stats, resources, and effects for the current character. Duplicate gear rewards display an ownership note when the same performance signature is already owned. Inventory and shop items are grouped into consumables and equipment, with the same item presentation used for boss rewards. In the three long campaigns, players can explicitly salvage gear, exchange a major reward for shards, and craft from fixed offers at optional Forges. The game also includes the verified 52-PNG DCSS 32×32 CC0 tileset, the default 12-floor `deep_campaign` and short scenarios, plus three independent campaigns (**Golden Abyss** `golden_abyss` 20F, **Forgotten Kingdom** `forgotten_kingdom` 14-node branching/merging graph, and **Seven Citadels** `seven_citadels` 17-node 4-of-7 seal conquest). It includes 5 classes, bow shoot (`T`), AoE targeting, major encounter rewards and unique gear effects, dungeon shops, run history, and headless CLI/MCP/playtest tooling.

**Experiment** — Append `?mode=adventure` to the game URL to enter the WebGL 2 crypt as a warrior on seed `travel-1`. At the root URL choose mode, class, scenario and seed. Adventure supports the default campaign and both short scenarios. The three long campaigns are Classic only. WASD moves, arrows look, E interacts, F attacks in melee, T shoots, digits use skills and P pauses. While [aiming](docs/v2/EXPERIENCE.md#casting), Tab toggles the tactical map, Enter confirms and Esc cancels. O explores and picks up items, R rests, and Esc stops. Threats or damage pause automatic actions. I opens inventory and skills. E opens a shop or encounter. Trade and manage skills while paused. Reserve one item or encounter action and resume with P. Adjust bindings, camera FOV, sensitivity, reduced motion, effects and volume in the pause menu. Save while paused or choosing a reward. Resume paused from the start screen, where Adventure records are grouped by ruleset. [Threat previews](docs/audit/v2-signals.md) · [Combat Feel Lab](docs/audit/v2-feel.md) · [Screenshot and checks](docs/v2/EXPERIENCE.md#crypt) · [v2 Adventure mode proposal (Korean)](docs/v2/README.md) — a first-person voxel real-time RPG sharing the existing Classic core. v2.0.0 is reserved for its first public MVP.

[Adventure policy and latency audit (Korean)](docs/audit/v2-clock.md) covers all 15 combinations and response delays.

## Build and Play

```bash
npm install
npm run dev        # Start browser dev server (Vite)
npm run typecheck  # Run strict TypeScript check
npm run quality    # Check type escapes and unsafe flows
npm test           # Run Vitest contract tests
npm run test:e2e   # Run Playwright browser smoke tests
npm run build      # Build static bundle (dist/)
npm run cli -- --seed abyss-0 --commands "e,e,wait"
npm run experiment:clock -- --seed v2-clock-cli --move e --advance 1200  # Experimental movement and enemy clock
npm run experiment:clock -- --seed v2-melee-13 --before 5000 --target f1-goblin-4 --advance 5200  # Experimental melee
npm run experiment:clock -- --seed v2-clock-cli --advance 400 --trace '[{"at":0,"command":"submit","intent":{"kind":"move","dir":"e"}},{"at":160,"command":"queue","intent":{"kind":"move","dir":"w"}}]'
npm run experiment:clock -- --scenario crypt_relic --class warrior --seed v2-clock-cli --advance 1200
npm run experiment:clock -- --scenario deep_gauntlet --seed travel-1 --advance 26000 --trace "$(cat tests/fixtures/clock-travel.json)"
npm run mcp        # Start stdio MCP server
npm run playtest   # Run paired-seed policy balance simulation
```

[Experimental MCP clock and saves](docs/v2/ENGINE.md#experimental-mcp) · Select `mode: "adventure"` in `new_run`.

## Vision

Inspired by Dungeon Crawl Stone Soup (DCSS, Tiles) and the approachable pointing-device interaction of Diablo, Gulmasil aims to remove friction from playing a deep roguelike without removing the decisions that make it interesting.

- Turn-based tactical combat, procedural dungeons, permadeath, and meaningful character builds.
- Full keyboard and pointing-device control, contextual actions, safe auto-exploration, and readable combat feedback.
- Discrete grid-based simulation with smooth sprite movement, lightweight animation, and adjustable presentation speed.
- Data-defined classes, monsters, equipment, abilities, missions, scenarios, and loot, independent of engine logic.
- CC0 and CC-BY graphical and audio assets, with traceable provenance and a coherent pixel-art style.
- Local-first single-player play in a browser, with reproducible headless and MCP-assisted playtesting.

## Development

The first milestone is a small but complete dungeon run, not a general-purpose game engine. Development proceeds through independently verifiable vertical slices.

- [Project proposal](docs/PROJECT_PROPOSAL.md): design, architecture, stack, roadmap, and evaluation.
- [AGENTS.md](AGENTS.md): engineering contracts, testing, and autonomous development workflow.
- [GitHub Issues](https://github.com/SaehwanPark/gulmasil/issues): bugs and feature requests.
- [Pull requests](https://github.com/SaehwanPark/gulmasil/pulls): ongoing implementation and decisions.

## License

Project-authored code and documentation are available under the [MIT License](LICENSE), unless otherwise noted. Third-party assets and dependencies retain their own licenses; asset-level attribution and provenance will be recorded before inclusion. DCSS and Diablo are design references; this is an independent project, not an official derivative or affiliation.
