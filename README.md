# Spike Season

A 3D browser volleyball game with real rules. Play 2v2 to 6v6 against AI, or with
friends using a room code. No account needed to play.

## Put it online

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Asher-Zito/Spike-Season-Volleyball)

1. Select the button above and sign in to Render. You can use your GitHub account.
2. Check that the plan says **Free**, then approve it. The other settings are filled in from `render.yaml`.
3. When it finishes, your game link is on the service's page, ending in `.onrender.com`.

<details>
<summary>Setting it up by hand instead</summary>

In Render choose **New**, then **Web Service**, then pick this repository.

| Setting | Value |
| --- | --- |
| Language | Node |
| Build command | `npm ci --omit=dev` |
| Start command | `npm start` |
| Plan | **Free** |
| Environment variable | `TRUST_PROXY` = `1` |

</details>

## Play

Open your link, choose **Create a room**, then **Copy invite link** and send it.
Friends can also open the site and type the five-character code.

## Good to know

- **Sleep:** a free service sleeps after 15 quiet minutes. The next visit takes about a minute to wake it.
- **Data:** the free plan includes 5 GB of outgoing traffic a month. Expect very roughly 100 MB for an
  hour of a full 4v4 with eight people. Without a payment method, Render pauses the service when the
  allowance runs out. With one, it may charge for extra traffic.
- **The host matters:** the room creator's computer runs the match. If they leave or lose connection, the room closes.
- **Distance adds lag:** pick the Render region closest to your players.
- **Own web address:** add it in Render under Custom Domains.

## Protections included

- Encrypted connections (HTTPS) through the hosting service
- Five-character codes, with a limit on wrong guesses
- Hosts can lock a room or remove someone, who then cannot rejoin that room from the same internet connection
- Only the room creator can control the match; everything a guest sends is checked and trimmed
- Limits on message size, message speed, connections per visitor, rooms and total players
- Only the game's own page can connect to the server
- No database, cookies, accounts or chat. Names exist only while a room is open. Key settings stay in each player's browser.

Anyone with your link can create a room and choose any display name, so give codes only to people you
want in the game. There is no name filter.

## Optional settings (environment variables)

`MAX_ROOMS` (40), `MAX_CLIENTS` (250), `MAX_PER_IP` (14), `LOBBY_IDLE_MIN` (20),
`ALLOWED_HOSTS` (for example `volley.example.com`; leave empty unless you need it)

Set `TRUST_PROXY` only behind a hosting service like Render.

## Try it on your own computer first

With Node.js 20 or newer: `npm install`, then `npm start`, then open http://localhost:8080

Uses three.js and ws, both under the MIT licence.
