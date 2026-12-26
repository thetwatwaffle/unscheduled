# Agent skills for Unscheduled

This directory contains Phaser skills found locally and the official Retro Diffusion pixel-art skill. Use the matching SKILL.md when a task calls for it. Skill instructions remain subordinate to the repository's AGENTS.md and the user's request.

## phaser-gamedev

- Location: phaser-gamedev/SKILL.md
- Purpose: Phaser 3 browser game development with scenes, sprites, input, physics, tilemaps and performance guidance. This is the relevant skill for Unscheduled's existing Phaser package.
- Dependencies: Phaser 3 for implementation. TypeScript is used in this repository. The skill and its Markdown references require no additional runtime to read. Use the project's existing tooling and follow its Context7 documentation instructions for library-specific work.
- Usage: Read SKILL.md for the scene and architecture patterns. Before loading spritesheets or working on nine-slice panels, read references/spritesheets-nineslice.md and measure the actual assets. Read the other references as relevant.
- Supporting files
  - references/arcade-physics.md — Arcade Physics configuration, collisions and pooling.
  - references/performance.md — profiling and performance techniques.
  - references/spritesheets-nineslice.md — frame measurement, spacing and nine-slice guidance.
  - references/tilemaps.md — Tiled maps, layers and collisions.
  - LICENSE — upstream MIT notice.
- Provenance: Installed in both the shared .agents and Codex skill directories. The shared copy was exported once. Its SKILL.md and four references match the corresponding .claude skill files in [chongdashu/phaserjs-oakwoods](https://github.com/chongdashu/phaserjs-oakwoods/tree/main/.claude/skills/phaser-gamedev). Local installer metadata was omitted.

## phaser-ae

- Location: phaser-ae/SKILL.md
- Purpose: Work with the separate Phaser AE service and its game projects. The skill distinguishes it from the open-source Phaser npm library.
- Dependencies: Node.js 20 or later and the @phaser-ae/cli tool for service operations. An authorized phaser.io account is needed for account and publishing operations. No account data or credentials are included here.
- Usage: Read this skill when the user explicitly requests Phaser AE or the task concerns an AE project with .phaser/build.json. Follow the user's authorization before creating, publishing or purchasing anything on the service. For an ordinary Unscheduled Phaser task, use phaser-gamedev.
- Supporting files
  - agents/openai.yaml — Codex display metadata.
  - LICENSE — MIT notice from @phaser-ae/cli 0.8.1, which generates the skill.
- Provenance: Installed in the shared .agents skill directory. The [Phaser AE CLI guide](https://www.phaser.io/cli/guide) describes the generated skill. The CLI's MIT license does not cover the Phaser AE engine or expansion packs. None of those files are included.

## Using these skills

Agents that discover project skills can read each folder's SKILL.md directly. Other agents can open the same files explicitly. Keep the supporting files alongside each skill so relative links continue to work. These are documentation exports and do not install dependencies, configure accounts or grant service access.

## pixel-art (Retro Diffusion)

- Location: pixel-art/SKILL.md
- Purpose: Guide pixel-art sprites, tilesets, animation, visual QA and related Design Studio workflows.
- Dependencies: Retro Diffusion MCP tools and an authorized account for service operations. Some generation operations cost credits. No MCP configuration or credentials are included.
- Usage: Read SKILL.md for the workflow. Confirm the available tools and current prices before paid generation, obtain authorization for spending, and review the resulting assets before adding them to the game. The server supplies additional rd:// guides when connected.
- Provenance: No local Retro Diffusion skill was found. Exported the vendor's [pixel-art skill](https://github.com/Retro-Diffusion/retro-diffusion-mcp/blob/master/plugins/pixel-art/skills/pixel-art/SKILL.md) and MIT LICENSE. Skill Git blob 87aa30473c5454c3c511445f397c9011c060319f. The upstream skill has no additional files in its directory.
