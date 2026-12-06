# BULWARK

A browser-based wall-building / territory-capture arcade game: fire walls to seal off empty space, trap the swarm, and capture 80% of the field to clear each stage. It draws on the 1996 Mac shareware game *Barrack* (Ambrosia Software) and the JezzBall genre, but its names, art, enemies and boss are original. It is meant as a base to grow into your own game.

**Almost everything is procedural.** Sprites, effects, UI, sound effects and music are generated at runtime with Canvas 2D and WebAudio. The only image files are the nine painted backdrops in `assets/` (one per stage) that captured territory reveals. They were made with an image model at 5056×3392 and downscaled to 1536×1024. If one is missing, the game falls back to a procedurally generated landscape for that stage.

## Play

- **Web:** https://stevencasteel.github.io/bulwark/
- **itch.io:** https://stevencasteel.itch.io/bulwark

To run it locally, open `index.html` in a browser, or serve the folder:

```bash
python3 -m http.server 8000
```

Then visit http://localhost:8000.

## Controls

| Action | Mouse | Keyboard |
|---|---|---|
| Aim | Move the mouse | Arrows / WASD (hold Shift to move faster) |
| Fire a wall | Left-click | Space / Enter / Z / J |
| Rotate the wall | Right-click, mouse wheel, or the HUD button | Q / E / Tab / R / X, or tap Shift |
| Pause | — | P / Esc (also pauses when the window loses focus) |
| Music / sound | Pause menu | M / N |

## Rules

- A wall grows in **two arms** from the cursor. Each arm turns solid when it reaches an obstacle.
- If an enemy touches an arm while it is still growing, that arm breaks and you **lose a life**. The other arm keeps going.
- When an arm becomes solid, any region with no enemies inside is **captured** and reveals the painting underneath.
- Capture **80%** to clear a stage. Extra coverage, speed and remaining lives earn bonuses, and you get +1 life per stage cleared.

## Enemies (one realm, 9 stages)

| Enemy | Behaviour |
|---|---|
| **Drifter** | Plain bouncer. |
| **Skitter** | Darts in a random direction at high speed when you start a wall near it. |
| **Splitter** | Bursts into two Drifters if it breaks a wall, or if a wall seals right beside it. |
| **Volatile** | Fast and erratic. Trap it in a pocket of 64 cells or fewer and it detonates after a short fuse, destroying every enemy in its blast radius (walls block nothing). |
| **Seeker** | *(new)* Steers toward the tip of your growing wall, or toward your cursor when you aren't building. |
| **The Warden** (boss) | A large core that fires telegraphed spark rings (sparks break growing walls) and hatches minions. It gets faster and angrier at 62% and 30% territory. Shrink its region to 90 cells or fewer to crush it. |

## Pickups

Pickups drift around the field. Collect one by touching it with a growing wall, or by sealing it inside a captured region.

- **Overdrive**: your next 3 walls fire at triple speed.
- **Stasis**: enemies, the boss and sparks slow to a crawl for 5 seconds.
- **Lightning**: walls grow 25% faster for the rest of the stage (stacks up to +75%).
- **Shield**: your next broken wall costs no life.
- **Extra life**: +1 life.
- **Multiplier coins** (×2, ×3, ×4) multiply the stage score. The red **½** coin halves it, so avoid sealing it in.

## Modern additions over the classic formula

- Each arm breaks independently, and the Shield pickup gives you a safety net.
- **Chain captures**: capturing again within 4 seconds raises the score multiplier, up to ×5.
- **Lockdown** bonus for sealing a single enemy alone in a small pocket.
- **Massive** bonus for capturing a huge region in one move.
- The Volatile turns trapping into a tactic rather than just a hazard.
- A wall preview line, a danger flash on arms when an enemy is close, a telegraphed boss attack, and a tile-by-tile reveal wave.
- Screen shake, hit-stop, particles, procedural music that changes mood for the boss, and auto-pause when the window loses focus.
- Saves your best score and furthest stage (Continue), and unlocks an **Endless mode** with randomized enemy mixes and a boss every 4th stage after you beat the Warden.

## Code map

```
index.html      canvas + script tags (no build step, no dependencies)
assets/         stage1–9.jpg painted reveal backdrops (optional)
js/config.js    ALL tuning: grid, speeds, enemies, gifts, stage list, palette
js/audio.js     WebAudio SFX synth + step-sequencer music
js/world.js     grid + flood fill, tile physics, wall arms, enemies, boss, pickups
js/render.js    procedural paintings, tiles, sprites, UI helpers
js/game.js      state machine, rules, scoring, input, HUD, main loop
```

To reskin the game, start with `config.js` (names, colours, stage list) and the `draw*` functions in `render.js`. `window.G` is exposed for poking at state from the console.

## Deploying

- **GitHub Pages** redeploys automatically on every push to `main`.
- **itch.io:** run `./deploy-itch.sh [version]`. It needs [butler](https://itch.io/docs/butler/) on your PATH and a one-time `butler login`.
