# Empire Run: design notes for online PvP and card ownership

Working notes, kept short. They record decisions so new features fit together.

## Principles

- **One purchase, everything earned.** No loot boxes, no random chests, nothing
  bought that affects winning. Gilt and card progress come only from playing.
- **Progress gives choices, not power.** Levelling a card unlocks a choice of
  perks of equal strength. A veteran has more options, not stronger cards.
- **The path: Casino, then Ranked.** Play the Casino campaign to win all
  eight weapons; that unlocks Ranked. Ranked is one against one with your own
  weapons, and it is the only place weapons earn experience, so it is where
  they level up and unlock perks (Gilt pays for each level). Matchmaking pairs
  similar trophies and similarly upgraded weapons. Gilt is only ever earned.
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
4. **Ranked play** (done, see `ranked.js` and the ranked parts of `dealer.js`).
   Locked until you own all eight weapons. "Play ranked" puts you in line;
   the server pairs you with someone close in trophies and in weapon levels
   (the total level of the weapons brought, 0 to 9). Trophies start within
   150 and widen 30 a second; weapons start within 1 level and widen by 1
   every 20 s (`RANKED_GEAR_MS`). Ranked games are one-on-one quick games.
   **Computer rival:** if no one is found in 20 s (`RANKED_BOT_MS`), or the
   player taps "Play a computer now", they play a hard computer with three
   random weapons at the same total level (random perks). It is rated as if it
   had the player's trophies, at half the swing (+/-15, no winner's bonus),
   and the player's weapons earn experience as in any ranked game.
   Test: `node test/rival.e2e.js`.
   Each move has 20 s, shown as a fuse at the top of the screen that turns red
   and ticks in the last 5 s. When time runs out the house makes that seat's
   move as a normal computer would; after 2 in a row the seat counts as away and
   is played quickly until the person moves again. Rounds advance by themselves
   after 9 s. Trophies are worked out by the server when the game ends: everyone
   is compared with everyone else by final score (Elo, K = 60, +5 for the
   winner, never below 0). Tiers are the hotel floors: Cellar 0, Lobby 300,
   Ballroom 700, Penthouse 1200. Ranked games can't be rematched or deleted.
   Tests: `node test/ranked.test.js` (server) and `node test/ranked.e2e.js`.
5. **Your Hand** (built, stand-in art). Eight 1930s weapons, each carried by a
   Casino character; beat them to win it. Bring up to 3 to a table. Each works
   once a game, at most one a round, on top of the drafted action card. The
   Derringer is a reaction: it fires by itself on someone else's turn. Weapons
   gain experience in Ranked only (1 for bringing, 3 for using, 2 more for a
   win) and Gilt
   raises them a level: Street, Engraved (6 XP, 60 Gilt), Gilded (16, 150),
   Masterwork (32, 300). Ranked uses weapons as upgraded. Computers
   at a local table bring as many weapons as the person; Casino characters
   carry their own weapon (Engraved on floor 1, Gilded on 2 and 3, Masterwork
   on 4). Rules live in the shared engine, so the dealer runs them online.
   **Perks:** each upgrade is a choice of two perks (usually points against
   an effect: Heat, a lost Window, can't be blocked, extra draws, a Charm).
   The choice is paid for once; picks on unlocked levels can be switched for
   free between games. Old saves without picks count as the first option.
   Casino characters carry fixed picks; computers at a local table pick at
   random.

## Balance (computer games on the shared rules, quick games, 25% is fair at 4 seats)

- Each weapon at Street level, everyone armed: 24–26% for whoever holds it.
- One weapon raised to Masterwork: 25–33% depending on the weapon and picks.
- Each perk pair, tested level by level: the two options land within about
  2 points of each other (noise is about 1 point).
- Three upgraded weapons against three Street loadouts: about 29% at
  Engraved, 33% at Gilded, 36% at Masterwork (34% before perks).
- One on one (fair 50%), three upgraded weapons against three Street ones:
  54% at Engraved, 58% at Gilded, 62% at Masterwork. Masterwork against
  Gilded is 55%. That is why Ranked pairs by weapon levels as well as trophies.
- Hard against normal computers: 31% without weapons and 31% with them, so
  skill still matters.
- Casino tables, the player's win rate: weapons add about 5–8 points on the
  early floors and 1–4 on the top floor.
- Re-run: the scripts in `test/` and the balance notes in this file.

## Turn order and playing on other turns

Turns stay in order. Playing cards at any moment sounds lively, but it breaks
three things: games where people take their turns hours apart (turn alerts),
fairness on slow connections (whoever's phone is faster wins the race), and
clarity on a small screen. Instead, cards that act on other players' turns are
reactions that fire by themselves when their moment comes, like the Derringer.
Players choose them in advance, so nobody has to watch the table constantly and
nobody can stall it. More reactions can follow the same pattern.

## Your Hand (first ideas, now built as weapons)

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

- The Ranked lock and the weapon levels sent to matchmaking come from the
  player's own save, so a modified client could skip the lock or misreport
  its levels. Checking them on the server against the cloud save is a later step.

- Players from before accounts are claimed by the first device that connects
  with their id after the update. That is normally their own phone.
- Losing every device loses the account: there is no email recovery yet.
- The ranked line lives in server memory: a server restart empties it (games
  in progress carry on). No seasons or trophy resets yet.
- Online games in the Claude artifact still keep the whole game in a shared
  document every phone can read and write (the dealer needs our own server).
