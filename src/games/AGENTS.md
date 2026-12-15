# src/games

- Each game keeps its DOM-free logic in `src/games/<slug>/`, its screens in `src/components/games/<slug>/`, one entry in `catalog.ts`, and one route file `src/routes/_authenticated/games.<slug>.tsx`. Why: the Games page and the member-only test both read the catalog, so a game cannot ship outside sign-in.
- A game restyles itself with a scope class on its wrapper (see `.waffle-dash` in `src/styles.css`) that redefines the semantic color variables; never change the site-wide tokens for a game. Why: TRS pages must keep their own palette.
- Waffle Dash: engine timers count whole simulation steps, the course uses a fixed seed, all art is Canvas 2D in `render.ts` and all sound is synthesized in `audio.ts`. Why: every player races the same layout with exact times, and the game ships no media files.
- Waffle Dash gets its member identity from `myAccountOptions` on its protected page, seeds and retains that player on reset, and scopes existing local party saves by account ID. Why: members start with their current TRS username without mixing another account's party on a shared browser.
