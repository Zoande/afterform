# Engine and world

## World generation

The finite surface spans 4,096 metres on each axis. A coordinate hash derives noise, species choices, variants and rotations from the world seed. Generated identities contain the seed, generation version, chunk coordinates and spawn coordinates. Story-site identities use named keys. The cave approach and major landmarks reserve space in the distribution.

A warped erosion channel runs through the starting basin. Regional ridges, shelves and escarpments blend into a lower trench and into sulphurous growth plains. The cave is an independent vault mesh with an accessible entrance, layered stone and an enclosed rear. The arch and paired rib arrays use swept profiles. Those same axes generate spatially indexed collision approximations.

The canonical surface is triangulated on a two-metre lattice. Movement and placement query those triangles independently of rendering distance. The renderer streams 64-metre chunks at two-, four- and eight-metre spacing through a worker. Boundary skirts and retention of an old LOD during replacement cover the transition. A coarse neighbourhood is available immediately at a new camera location. The procedural spawn cache is capped at 256 chunks. Decorative gravel uses a separate 24-chunk cache. GPU resources are destroyed on eviction and reconfiguration.

Biome weights influence terrain, species density, material colours, mist and illumination. Time and weather live in the simulation. The initial day is 1,500 simulated seconds. Automatic weather changes its target over time and the local storm intensity approaches that target exponentially. The trench suppresses daylight throughout the global cycle. Spore columns emit local particles and cause exposure within their active radius. Breathing changes before exposure causes numerical health damage.

## Rendering

The pipeline has four stages.

1. An orthographic directional shadow pass records nearby terrain and solid geometry. The shadow projection is anchored around the camera in metre increments.
2. A procedural sky and cloud pass establishes the horizon colour and atmospheric lighting. The perspective geometry pass uses a depth attachment. Indexed terrain and batched mesh instances render into an offscreen colour target. LODs, camera-frustum tests and a separate shadow distance limit the submitted geometry.
3. Windblown dust and local spore particles render as depth-tested, blended GPU instances. Six nearby lumen sources or fixtures illuminate adjacent surfaces. The flashlight adds a distance-attenuated cone.
4. A full-screen optical pass samples the internal colour target, applies mild halation, grain, dithering, colour saturation, contrast and peripheral darkening, then writes the canvas image. The default internal width is 480 pixels with linear magnification. DOM inventory controls retain display resolution.

Strata follow world coordinates and elevation. Mineral deposits, ripple structure, roughness and normal variation stay attached to the surface during movement. Cloud shadows, distant haze and ground mist soften silhouettes at different distances. Vascular trees grow tapered trunks, surface channels, exposed roots and slitted crowns. Spore chimneys have spiral gills. Sacs wrap swollen tissue in external tendons. Lumen colonies form low, illuminated cups on runners.

Scene formation uses handwritten WGSL in `src/client/shaders/`. WebGPU buffers, bind groups and pipelines are reused. The renderer bounds outstanding GPU work to two frames during ordinary play. Screenshot capture reads the final GPU texture and uses a 2D context solely to encode those pixels as a PNG. The original reference remains an independent HTML file.

## Simulation and transport

`src/shared/simulation.ts` owns the 30 Hz world tick. Player identities index transforms, inventories, health, selected equipment, exposure and command sequence numbers. Each command includes a player identity and monotonic sequence. The local transport exposes commands, detached snapshots and events. The authority computes reach, target visibility, capacity and structural support before accepting interactions. The client interpolates eye position between completed ticks.

Trunk durability is a delta against its generated identity. The fourth cut records authoritative fall time and direction. The client animates that transition. The simulation later creates three physical logs exactly once, including when a save resumes mid-fall. Generated stumps survive chunk eviction. Dropped stacks have unique IDs, velocity, orientation and a sleep state. An accepted pickup transfers the entire available stack and removes the world entity in the same command.

Damage, death drops, input suppression and respawn occur on the authority. The severity of persistent screen stains follows health. New damage also adds transient splashes. A reduced-effects option is in the development panel under input and accessibility. State mutation never reads the blood overlay.

The shared placement solver accepts a horizontal target and rotation intent, evaluates the player’s authoritative feet position and derives the final transform. Oriented footprint tests reject overlaps. Joint, deck, edge and top supports persist their parent and socket. Render previews and committed pieces share the solver. The Island-Z reference informed endpoint pivots, oriented collision and support records. AFTERFORM performs no terrain grading. See [Island-Z construction documentation](https://github.com/Zoande/island-z/blob/main/docs/building.md).

The IndexedDB adapter implements a storage interface over snapshots. Version 1 accepts generation version 1. Unknown versions fail explicitly. A future server can operate the simulation and use its own transport, persistence, authentication and scheduling. Local development commands have direct access to the authority and need an administrative permission boundary before remote hosting.

## Visual controls

F2 opens the development panel. Its settings are hidden throughout ordinary play.

| Control group | Effect |
| --- | --- |
| Survey sites | Teleport to the cave, basin, plains, trench or close vascular study |
| Four presets | Set related optics, time, weather and a study location. Storm weather takes time to build. |
| World and simulation | Adjust time, day duration, weather, free camera, damage, healing and issued supplies |
| Generation study | Create a separate seeded survey with changed relief, density or organism scale. Existing saves preserve their base terrain. |
| Input and accessibility | Field of view, look sensitivity, audio, backpack binding and reduced injury effects |
| Optics and atmosphere | Internal width, sampling, view distance, scattering, ground mist, grading, grain, dither, shading bands, vignette and local lighting |
| Diagnostics and capture | Normals, depth, atmosphere, chunk boundaries, lighting, draw counts, completed-frame rate, PNG capture and versioned optics import/export |

Free camera uses WASD, mouse look, Space to ascend, Control to descend and Shift for speed. The player’s authoritative body stays in place. Screenshot capture records the optical image without the instrument panel.

