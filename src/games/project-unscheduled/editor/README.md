# Map Studio · Phase 1

Open the existing authenticated PROJECT: UNSCHEDULED page as an administrator. The Map Studio button appears outside a run (beside the menu). The editor is a local authoring tool, not an admin API or a new security boundary.

- Select City, Swamp or Office; the preview loads only that theme's private PNG and JSON with the member's existing session. The normal game is unmounted while editing.
- Brush Floor or Wall; Erase removes floor (returns it to solid wall), Fill changes the contiguous region. The two-cell perimeter is immutable to leave room for wall faces and tops. Drag one finger to paint, two fingers to pan/pinch; pan mode also works with one finger. A two-finger gesture rolls back the uncommitted stroke. Fit and zoom buttons work on desktop and mobile.
- Resize is explicit, keeps intersecting interior tiles, and is undoable. Grid sizes are 7–31 cells in each direction, including the solid perimeter. Art and world grid stay 64px.
- Grid and collision overlays are editor-only. The preview uses production autotile rules, including wall faces, shadows and floor variation; no gameplay code changes. Connectivity warnings identify drafts with blocked centres or unreachable floor.
- Undo/redo is per committed edit or brush stroke. One account-scoped draft is autosaved into IndexedDB on this device. Export JSON for a backup or transfer to a different device. Import validates version, grid, theme and tile values; the previous draft is undoable. Do not rely on IndexedDB as a cloud backup.
- No database changes, private asset exports, public files, or production progression writes. The JSON is geometry only. Multiple editor tabs share the same local draft (last save wins).
- Raised-wall occlusion, arbitrary prop placement, entrances, enemy markers, real gameplay tests, and procedural assembly from templates are not implemented in Phase 1. The preview adapter is not a playable dungeon compiler; never pass it to GameScene until the playtest phase adds proper room and gate semantics.

## Verification before merging

Run the normal project build and Vitest suite, including `src/test/project-unscheduled-editor.test.ts`. In a signed-in Android browser, open Map Studio from the menu; switch themes, paint a continuous line, undo then redo it, fill a separated area, drag and pinch with two fingers (no stray paint), resize and rotate the viewport, toggle collision overlay, export and re-import, reload to restore the draft, and return to the game. Verify ordinary members do not see the editor and do not gain access to any new privileged operations. Test the normal game and developer panel remain functional.

## 2.5D Interaction Lab (isolated prototype)

With the local Industrial atlas imported, open **2.5D Lab** from Map Studio. This is a fixed 14×10 room with a three-cell corridor and five props, not a playtest of the current draft or a procedural level. It uses the selected privately downloaded Character 01–10 sheet (Character 01 by default), City prop atlas, and optional animated breakable atlas as temporary artwork. The new wall projection places caps/faces on separate depth-sorted sprites, leaves the collision floor grid unchanged, and exposes a Footprints overlay. Use the two touch sticks (landscape recommended), or WASD + arrow keys. Fire test shots at the three drums and crate; the tall dumpster blocks movement and shots. Destruction uses the existing PropSystem; the prototype-only projectile checks ground-plane prop hitboxes rather than visual rectangles. Reset rebuilds the room. No rewards, enemies, full weapon simulation or run progression. This preview is for geometry approval, not final art or new live gameplay.
