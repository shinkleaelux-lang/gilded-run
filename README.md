# Empire Run

An Art Deco push-your-luck card game for 2 to 8 players. Play on one phone or tablet, against Easy, Normal or Hard computers, or online with friends on their own phones, with notifications when it's your turn.

## Deploy on Render

1. Push this repository to GitHub.
2. In Render, choose **New → Blueprint**, pick this repository, and approve the two resources in `render.yaml`:
   - `gilded-run`: the web service that serves the game and keeps online games in sync.
   - `gilded-run-db`: a Postgres database that stores online games, player names and notification sign-ups.
3. When the deploy finishes, open the `onrender.com` address Render gives you and share it with your players.

Every push to the main branch redeploys automatically.

### Free plan limits

- A free web service goes to sleep after about 15 minutes with no visitors. The next visit takes up to a minute while it wakes up.
- Render's free Postgres databases expire after a set period (check Render's current terms). When that happens, upgrade the database or create a new one; only online games are lost, since games on one device are saved on that device.
- Without a database the server saves to `data/db.json`, which a free Render service loses whenever it restarts. To use a file instead of Postgres, give the service a persistent disk (paid) and set `DATA_DIR` to the disk's mount path.

## Turn notifications

Players turn them on in the **Online** tab with **Turn on turn alerts**.

- **Android, Windows, Mac, Linux:** works in Chrome, Edge and Firefox. Safari on Mac works too.
- **iPhone and iPad (iOS 16.4 or later):** open the site in Safari, tap **Share → Add to Home Screen**, then open Empire Run from the Home Screen and turn alerts on there.

The server makes its own notification keys on first start and saves them in the database. To pin them yourself, set `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` (make a pair with `npx web-push generate-vapid-keys`). Changing the keys means everyone has to turn alerts on again.

## Run it on your computer

```bash
npm install
npm start
```

Then open http://localhost:3000. Set `DATABASE_URL` to use Postgres; otherwise games are saved in `data/db.json`.

## How it fits together

- `public/index.html` is the whole game. It's the same page as the Claude artifact version.
- `public/hosted.js` connects that page to this server: online games over a WebSocket, a player name stored on each device, and push sign-up.
- `public/sw.js` lets the game install as an app, work offline for pass-and-play, and show notifications.
- `server.js` serves the files, stores games, relays moves to everyone in a game, and sends a notification to whoever's turn it is when they don't have the game open.

## Good to know

- Anyone with the link can create and join games; there are no passwords. Players are recognised by a random id saved in their browser, so clearing site data, or switching browsers, makes them a new player.
- Games untouched for 30 days are deleted.
