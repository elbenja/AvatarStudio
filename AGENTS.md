# Avatar Studio design engineering

These conventions cover the React studio, its Three.js avatars and the Vite integration. `telepa/` is a separate app.

Before editing, inspect the closest existing component and its callers. State assumptions, the smallest change and how to verify it. Keep unrelated edits intact.

## Components and state

- Keep each component in `src/components/<layer>/<Name>/` with `Name.tsx` and `Name.css`. Put helpers used only by that component beside it.
- Use the existing layers. Atoms provide primitives such as `Button`. Molecules combine controls such as `MotionSwitch`. Organisms own a feature such as `Stage`. Templates arrange features for each layout. Pages connect the application to the templates.
- Share studio state and actions through `src/state/`. Keep transient presentation state, such as an open panel, local. Both layouts must preserve the selected character, emotion and motion when resizing.
- Reuse an existing component when the interaction is the same. Extract a new one when it has a distinct responsibility or a repeated use. Keep one-off layout details in their parent.

## Variants and visual quality

- Give mutually exclusive variants one typed prop with a default, as in `Button.kind`. Use independent props for traits that can coexist, such as `size` and `wide`. Use a discriminated union when combinations would be invalid.
- Keep styles with the component. Use `sd-` classes, `--` modifiers and semantic tokens from `src/styles/tokens.css` for colour, type, radius, elevation, motion and touch targets. Add a shared token only when it describes a reusable design decision.
- Use native controls, accessible names and visible keyboard focus. Reflect state with `aria-pressed` or `aria-expanded` where applicable. Check hover, focus, pressed, disabled and loading states that the control supports. Honour reduced motion.
- A new character or movement label belongs in the catalogue. For example, Pipo supplies `Trot` to the same `MotionSwitch` on desktop and mobile. Keep character checks out of shared controls.

## Adding an avatar

1. Keep the standalone Three.js model in `html/`. Group geometry, expressions and motion by responsibility. Preserve the hooks in `vite/avatar-source.ts` and the emotion order in `src/avatar/characters.ts`.
2. Add one entry to `src/avatar/catalog.ts` and the matching lazy import to `src/avatar/mount.ts`. Keep IDs and slugs unique. The catalogue defines picker order, character IDs, labels and source pages.
3. In `public/characters/`, provide `<id>-tile.webp` (240 px), `<slug>-poster.webp` (800 px) and a transparent `<slug>.png`. Match the poster to the model's framing. Vite serves the standalone page at `characters/source/<id>.html`.
4. Keep the stage lifecycle in `src/avatar/`. Reuse geometry and materials during animation. Preserve pause, resume and cleanup when switching characters.

## Verification

- Run `npm test` and `npm run build` for code changes. Add a focused regression test when a shared contract changes.
- Check affected variants on both sides of the 960 px breakpoint. Verify keyboard and touch interaction, long labels, clipping and reduced motion where relevant.
- For avatar changes, check the standalone page and the studio. Switch away and back, try the expressions and moves, tap to jump, rotate, pause and verify both downloads. Report checks performed and any remaining gaps.
