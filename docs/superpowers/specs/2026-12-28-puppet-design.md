# Puppet Studio

The portfolio author wants to block shots, revise them and preview timed action without drawing every frame. The approved first milestone is an Astro posing workspace at /puppet. Desktop editing comes first. Keep the existing public studio, standalone pages and downloads intact.

## 01 · Puppet

Use the original Astro model in a separate, on-demand Three.js viewport. An editor-only adapter exposes the rig, effects and pose presets without running the autonomous animation loop. Show handles on hands, elbows, feet, knees, head and body. Drag on a plane facing the camera. Offer precise XYZ positioning and rotation, uniform character scale and independent camera orbit, pan, zoom, reset and lock.

Two-bone IK respects segment lengths unless stretch is enabled. A pinned hand or foot stays at its world target within reach. Use FK to refine angles. Support limb mirroring, joint and limb resets, removing stretch, and undo/redo per gesture. Natural pose keeps the character transform and camera. Astro's boots share geometry with his shins and need a blended ankle pivot. Show explicit loading and WebGL failure states.

## 02 · Storyboard

Capture the pose, expression and camera as values. Edits after capture change the draft. Selecting restores a snapshot, Update replaces it and Capture adds another. Allow duplicate, insert, reorder, delete, onion skin, timed holds, cuts, easing, scrub and playback. Start with a simple strip. Expand timing for camera, character, expression and props when needed. Use quaternion interpolation and orbit about the camera target.

## 03–06 · Composition and delivery

Add imported references with opacity and locking, aspect presets and guides, text, screens, modals and simple geometry. A project owns assets and named sequences. Each sequence contains ordered captures with notes, timing and triggers. Use browser autosave plus downloadable versioned .puppet files. Export PNGs, a numbered PDF and an interactive presentation. Keep private sketches and guides out of the React player. Support scroll, click/tap and automatic playback, return to idle, reduced motion and responsive HTML anchors. Extend the character adapters after Astro. Video is deferred.

## Verification

Test reach, bends, pins, recovery and route isolation. In a browser pose Astro, change viewpoint, undo and restore on both sides of 960 px. Confirm unchanged public controls and downloads. For timing, test boundary frames, cuts and identical start/end poses. Run npm test and npm run build before delivery.
