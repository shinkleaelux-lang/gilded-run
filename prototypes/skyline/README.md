# Skyline (prototype, not live)

Real-time, head-to-head Klondike ("double solitaire") with Empire Run's weapons.
Parked here on the `skyline-test` branch; it is not part of the live game.

Test page: https://claude.ai/artifact/6YitMox913UbRsJ1CnU4vq

## Rules in this build
- 5 columns dealt 1-5, top card face up; build down alternating red/black; Kings only in empty columns.
- Tap the deck to turn three; all three playable.
- Shared middle row (8 piles, two per suit, A to K): 1 point per card x Heat; finishing a pile +5.
- Round ends when someone uncovers every hidden card (+10), after 2 minutes, or when both are stuck. First to 2 rounds.
- Weapons fire once a round; reload by finishing a pile, clearing a column, or getting hit (Vendetta).
  Revolver jams the rival's deck (no full freezes).
- Controls: tap a card, its legal spots light up, tap one to move. Drag also works.

## Files
- `engine.js` rules engine (Node and browser), `page.html` UI shell with an `/*ENGINE*/` placeholder.
- `python3 build.py` writes `out/index.html`; `skyline.html` is a built copy of the current version.
- `node sim.js` bot-vs-bot balance runs (env: `N`, `SET=k=v`, `BAL=1`).
- `smoke.js`, `tap.js`, `sel.js` Playwright checks (expect `out/` to have `arms`, `portraits`, `sfx` linked from `public/`).
