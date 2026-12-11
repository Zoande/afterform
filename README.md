# AFTERFORM

A first-person procedural survival horror game built directly on WebGPU. A new expedition begins inside the threshold cave. Saved expeditions resume in place. The nine-slot hotbar is the only persistent interface in ordinary play.

## Run

Use Node.js 22.12 or newer and a desktop browser with WebGPU enabled. Serve over localhost or HTTPS.

```sh
npm ci
npm run dev
```

Open the local address printed by Vite. Click the landscape to capture the mouse and activate environmental audio. Arrow keys also control the view. New worlds use seed 7319.

```sh
npm test
npm run typecheck
npm run build
npx vite preview
```

The production build is a static site in `dist/`. Deploy that directory at the root of an HTTPS origin. A missing WebGPU adapter produces an on-screen diagnostic.

## Controls

| Input | Action |
| --- | --- |
| WASD, Shift, Space | Walk, sprint, jump |
| Mouse or arrows | Look |
| F | Flashlight |
| E or captured left click | Cut a trunk, collect a physical item, place the selected construction kit |
| 1–9 or wheel | Select a hotbar slot |
| Tab | Open or close the backpack |
| Q | Drop one item from the selected slot |
| R / Shift+R | Rotate a building part by 15 degrees in either direction |
| T | Toggle wall stacking |
| Escape | Close an open panel or release the pointer |
| F2 | Open or close development instruments |

The field cutter starts in slot one. Outside the cave, approach a vascular trunk and look at it. Four spaced cuts sever the tree. Step towards the fallen sections, look down and collect them. In the backpack, choose a stack and then a destination. **Split stack** moves half, rounded up. **Drop one** and **Drop stack** release physical items.

Construction kits are available under **F2 → Issue test supplies**. Select a kit in the hotbar. Aim at ground to lay a deck, aim near its edge to attach a wall, then aim beside the upper wall’s footprint to seat a roof. Adjacent walls can pivot around an endpoint. A green preview permits placement and a red preview rejects it. Decks and supports follow the existing ground height. Put a culture lamp inside to illuminate the shelter.

## Persistence and scope

IndexedDB stores a complete, versioned transaction per world seed. Inventories, positions, health, time, weather, stump records, physical items and construction attachments resume together. Durable interactions trigger a save. A periodic checkpoint covers movement and time. Visual preferences live separately in local storage.

This milestone runs locally. The headless tests exercise two identities competing for the same item. Remote multiplayer, combat, hostile wildlife and hosted persistence remain future work.

- [Architecture, rendering and visual controls](docs/engine.md)
- [Visual review, performance and remaining work](docs/validation.md)
- [Original Field Study 02 reference](afterform_field_study_02.html)

## Reproduce the visual review

Run the development server and the review in separate terminals. The review uses an isolated browser profile, seed 7319 and fixed cameras. It checks the ordinary game entry, backpack, screenshot capture, stack splitting and a reload before inspecting the renderer.

```sh
npm run dev -- --port 3000 --strictPort
CHROMIUM=/path/to/chrome npm run review
```

On a Linux machine configured like the development environment, use `SOFTWARE_GPU=1 CHROMIUM=/usr/bin/chromium npm run review` for Chromium's SwiftShader WebGPU adapter. `REVIEW_URL` chooses the Vite origin. `REVIEW_DIR` chooses the capture directory, which defaults to `.review/`. The suite writes PNG images and per-scene timing data. The game itself always uses the browser's available WebGPU adapter.

