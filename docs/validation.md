# Validation

![Fixed-seed WebGPU captures of the cave, basin, storm, organisms, night, trench, injury effects and player-built shelter](field-review.webp)

## What ran

- Strict TypeScript checks, including unused declarations.
- Vite production build, with a separate terrain worker bundle.
- Seventeen headless tests across deterministic generation, cache eviction, IDs, terrain seams, canonical triangle collision, valid geometry, landmark obstruction, movement, jumping, exposure, death, respawn, inventory splitting and merging, physical pickup, reach, occlusion, concurrent pickup, retry rejection, harvesting, settling, persistent stumps, save round trips, socket placement, support rejection, wall collision and immutable terrain.
- A Chromium browser run through the ordinary entry point. A fresh profile woke in the cave with nine hotbar slots. Tab opened 27 inventory slots. The test captured the initial camera via the game's screenshot action, issued supplies, split a stack into the backpack, moved and reloaded the page. The inventory survived the IndexedDB round trip.
- A production-build smoke check served the static bundle, captured pointer input, walked the player from the cave spawn at z = −10 m to the surface at z = 7.84 m, toggled the flashlight and verified the saved position and equipment state. Reload, backpack access and a forced missing-WebGPU diagnostic passed.
- A second browser fixture rendered the production shaders and geometry at fixed cameras. The shelter fixture submitted ordinary authoritative placement commands for one deck, two connected walls, one roof and one interior lamp. The reference HTML was rendered separately in its four approved presets.

The review script uses a clean browser context. Changing its test fixtures does not change a player's save. It reads actual final WebGPU textures for captures because the software adapter's headless browser compositor can return a blank screenshot. For injury review, it composites the game's original SVG blood mask onto that readback. The standalone captures omit the DOM hotbar and development panel.

## Reference comparison

Field Study 02 established the short atmospheric visibility, restrained geological palette, soft 480-pixel image and biological silhouettes. AFTERFORM preserves that scale of presentation while adding continuous perspective depth, real terrain and organism shadows, local light pools and stable material detail. The trench is intentionally readable by natural illumination. The original HTML remains available for side-by-side comparison.

The first pass exposed overly bright lumen pools, repeating inflated stalks, a crowded study site and two adjacent deck walls that could not meet. The revised scenes use dimmer cup colonies, spiral spore gills, open vascular crowns, a reserved windbreak, greater separation from nearby buttes and corner-aware placement. A regression test constructs and reloads the same shelter. An unrelated geometry test found non-finite vertices at the tip of a sac. The generator now clamps its fractional-power input at the endpoint.

## Measured performance

Chromium 156 used Dawn's SwiftShader software WebGPU adapter on the Cloud CPU. The canvas was 960 × 540 and the internal scene was 480 × 270. Each sample includes CPU submission and waiting for the GPU queue to finish one complete frame. The table gives the median of five warm, sequential frames at a fixed camera. It is a short scene comparison, not a long traversal benchmark.

| Scene | Median complete frame | Visible scene triangles |
| --- | ---: | ---: |
| Cave exit | 158.2 ms | 166,214 |
| Oxide Basin | 126.6 ms | 206,696 |
| Oxide storm | 127.1 ms | 206,696 |
| Vascular tree study | 228.9 ms | 437,944 |
| Failed Growth Plains | 207.9 ms | 414,530 |
| Cold night | 124.9 ms | 206,696 |
| Shadow Trench | 124.1 ms | 229,670 |
| Trench with flashlight | 141.7 ms | 229,670 |
| Constructed shelter | 134.6 ms | 238,612 |

These samples correspond to approximately 4–8 frames per second on software rendering. A hardware desktop or integrated GPU was unavailable for this review. The 60 FPS desktop target remains unverified. Dense branching organisms are the most expensive measured view. F2 exposes resolution, terrain distance, completed-frame rate, draw count, active terrain buffers and visible triangle count. Rendering uses a two-frame backpressure limit so a slow adapter cannot queue an unbounded sequence of frames.

## Limits and next work, in priority order

1. **Hardware profiling and vegetation LOD.** Measure a moving route on integrated and discrete desktop GPUs. Reduce distant crown, gill and shadow complexity where silhouette changes are imperceptible. An intermediate billboard or mesh LOD and measured GPU timings per pass are the next performance work.
2. **Precise contact and movement.** The player uses a capsule-like footprint with separated horizontal axes. Natural objects and landmark spans use simplified collision, dropped items use simple bouncing bodies and trees use a timed fall. Extend contacts on irregular buttes, cave exteriors, falling trunks and sloped construction. The flashlight has a lighting cone without its own shadow map.
3. **Construction and field use.** The initial catalogue has four parts. The shared solver uses ground footprints, oriented overlaps, socket supports and proximity checks. Add detailed first-hit selection for aiming at stacked pieces, structural removal, costs and more interaction testing on steep sites. Timber currently has no crafting recipe.
4. **Long-lived worlds.** The local IndexedDB store writes a complete snapshot of mutable state under the seed in one transaction. Very large saves will need incremental checkpoints, spatial indexing for dynamic drops and structures, cross-session coordination and tested schema migrations. Treat a world as one local session at a time.
5. **Remote co-op and narrative.** Bind commands to authenticated sessions, add remote snapshot delivery, interest management, reconnection and dedicated persistence. The current two-player test covers authority and resource contention. Networking, combat, wildlife AI and narrative progression are deferred.

