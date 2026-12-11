# Empire Run: design notes for online PvP and card ownership

Working notes, kept short. They record decisions so new features fit together.

## Principles

- **One purchase, everything earned.** No loot boxes, no random chests, nothing
  bought that affects winning. Gilt and card progress come only from playing.
- **Progress gives choices, not power.** Levelling a card unlocks a choice of
  perks of equal strength. A veteran has more options, not stronger cards.
- **Ranked is level-capped.** In ranked games every card plays at the same level;
  your loadout and perk choices carry over, your raw levels do not.
- **The server is the dealer.** For online play the server shuffles, deals,
  resolves every move and keeps secrets. Phones send moves, not game state.

## Roadmap

1. **Shared rules engine** (done). The server runs the same rules as the phones,
   read from the sections of `public/index.html` marked `/*E{*/ ... /*}E*/`.
   See `engine.js`. Anything inside those markers must not touch the screen,
   sound or storage: use `snd`, `fx` and `log`, which the server turns off.
2. **Server as dealer** (done, see `dealer.js`). Online games created on the
   website carry `dealer: true`. Phones send moves (`start`, `draft`, `draw`,
   `stand`, `wtake`, `play`, `pick`, `next`, `again`); the server checks the
   sender may make that move, applies it, plays computer seats, and sends
   phones a copy with the deck hidden. Phones may only edit the lobby and send
   reactions. Games in the Claude artifact, and older games, keep the old sync.
   Tests: `npm test` (rules) and `node test/dealer.e2e.js` (two browsers).
3. **Accounts on the server** (done, see `accounts.js`). Each device holds a
   private key and the server keeps only its hash, so nobody can act as another
   player by copying their player id. "Play on another phone or computer" shows a
   6-character code (10 minutes, works once); typing it on a second device gives
   that device the same account with its own key. Progress (level, Gilt, unlocks,
   Salon Tour, icon) is saved to the account and the newest copy wins.
   Gilt and levels are still earned on the device: the game's rule that progress
   gives choices, not power, is what keeps that fair. Ratings (step 4) will be
   worked out by the dealer, so they can't be edited.
   Test: `node test/accounts.e2e.js`.
4. **Ranked play**: skill rating with a trophy ladder, matchmaking, turn timer
   (a visible fuse), a computer takes over a disconnected seat after ~20 s.
5. **Your Hand**: personal action-card collection, loadouts and perk choices,
   built on 2 and 3 so it works in PvP from the start.

## Your Hand (planned)

- Beat a character in the Salon Tour to win their signature action card.
- Choose a loadout of 3 cards; they join the draft offer for you.
- Cards gain experience when used well; each level offers a choice of two perks.
- Mastery frames (bronze, silver, gold) are cosmetic.
- Table switch: **Your Hands** (levels count) or **House Cards** (everyone at
  level 1). The Daily Deal always uses House Cards.

Signature cards, first ideas (to balance before building):

| Character | Card | Effect |
|---|---|---|
| Dizzy | Gossip | Peek at an opponent's next card |
| Lucky Lou | Encore Solo | Draw one card; if it's safe, take another free |
| Rex | House Edge | Swap one of your cards with a Window card |
| Madame Opaline | Foresight | See the top three cards and reorder them |
| Bellhop Benny | Room Service | Take from the Window even after using it this round |
| The Concierge | Audit | An opponent discards their highest number |
| Captain Sterling | Anchor | Lock your round score against actions |
| Vera Valentine | Spotlight | Everyone's next draw is shown face up |
| The Count | Old Money | Bank, then draw once more without risking the bank |
| Duchess Ivy | Cold Shoulder | Block the next action aimed at you |
| The Proprietor | House Rules | Choose this round's boss rule |

Cards with secret information (Gossip, Foresight) need step 2: only the server
may know the deck, so only it can tell the one player what they saw.

## Known limits today

- Players from before accounts are claimed by the first device that connects
  with their id after the update. That is normally their own phone.
- Losing every device loses the account: there is no email recovery yet.
- Online games in the Claude artifact still keep the whole game in a shared
  document every phone can read and write (the dealer needs our own server).
