# 심연록 · Abyss Chronicle

A browser-native, open-source dungeon-crawling roguelike RPG with traditional tactical depth, modern controls, and data-driven content.

[한국어 README](README.ko.md) · [Project proposal](docs/PROJECT_PROPOSAL.md) · [Development guide](AGENTS.md) · [Changelog](CHANGELOG.md) · [Content authoring](docs/CONTENT_AUTHORING.md) · [Asset provenance](docs/ASSET_PROVENANCE.md)

**Status: v1.1.0 (Post-MVP Polish).** Full playable release featuring verified DCSS 32×32 CC0 tileset, turn-by-turn continuous movement & combat animations, level-up full recovery, 4 classes, 3 biomes, YAML-driven skills/statuses/scenarios/encounters, Web Audio SFX, minimap, browser save/resume, and headless CLI/MCP/playtest tooling.

## Build and Play

```bash
npm install
npm run dev        # Start browser dev server (Vite)
npm run typecheck  # Run strict TypeScript check
npm test           # Run Vitest contract tests
npm run test:e2e   # Run Playwright browser smoke tests
npm run build      # Build static bundle (dist/)
npm run cli -- --seed abyss-0 --commands "e,e,wait"
npm run mcp        # Start stdio MCP server
npm run playtest   # Run paired-seed policy balance simulation
```

## Vision

Inspired by Dungeon Crawl Stone Soup (DCSS, Tiles) and the approachable pointing-device interaction of Diablo, Abyss Chronicle aims to remove friction from playing a deep roguelike without removing the decisions that make it interesting.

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
- [GitHub Issues](https://github.com/SaehwanPark/abyss-chronicle/issues): bugs and feature requests.
- [Pull requests](https://github.com/SaehwanPark/abyss-chronicle/pulls): ongoing implementation and decisions.

## License

Project-authored code and documentation are available under the [MIT License](LICENSE), unless otherwise noted. Third-party assets and dependencies retain their own licenses; asset-level attribution and provenance will be recorded before inclusion. DCSS and Diablo are design references; this is an independent project, not an official derivative or affiliation.

