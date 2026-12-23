# Drop the Needle

A party song-guessing buzzer game. Everyone adds secret songs from their phone, the host plays them, and the first person to buzz in gets to name the tune.

There are three screens, and every one of them talks only to this server:

| Screen | Address | Who uses it |
|---|---|---|
| **Phone** | `/` (or `/?code=ABCD`) | Every player. No account, just a name and the game code. |
| **Host dashboard** | `/host` | The game host. Needs the host password. Runs the game, sees song titles, judges answers, edits scores, removes players, changes settings. |
| **Big screen** | `/screen?code=ABCD` | The TV. Shows the join QR code, who buzzed, the reveal and the scoreboard. Never shows a song before it's revealed. |

## How a game runs

1. The host opens `/host` **on the computer connected to the speakers** and enters the password. Before starting, the host picks two game options:
   - **Allow explicit songs** (off by default). When it's off, phones only show clean songs, and the server refuses any explicit song.
   - **Where players find songs:** Apple Music and Deezer (default), Apple Music only, or Deezer only.

   Tap **Start a new game** and a 4-letter code appears. These two options are locked for the rest of that game. Start a new game to change them. The dashboard remembers your last choices.
2. The host taps **Open big screen** and puts that tab on the TV (press F11 for full screen). It can be the same computer.
3. Players scan the QR code on the TV (or go to the site and type the code), enter their name, search for songs and tap **Add**. Each player can add up to 5. Search results from both services are mixed together, and the same song only shows once. The 30-second clips come straight from Apple Music and Deezer, so there's no account or key to set up.
4. The host presses **Start the game**. The server draws a random song, and the host computer plays its clip over the speakers.
5. Players hit the big red **BUZZ** button on their phones. The server decides who was first, the music pauses, and the host sees that player's name.
6. The player shouts the answer, and the host presses **Correct** (Y) or **Wrong** (X).
   - **Correct:** the guesser gets 2 points, and whoever added the song gets 1.
   - **Wrong:** that player is locked out of this song, the music picks up where it stopped, and everyone else can buzz again.
7. If nobody gets it, press **R** to reveal. **Next song** (Enter) moves on until the playlist runs out. The big screen shows a podium at the end.

Players can't buzz on a song they added. If two players add the same song, it plays once and both are locked out of buzzing on it. If every player added it, anyone can buzz.

Phones only add songs and buzz. They never play music, and nobody's phone shows the title until the reveal.

### Host dashboard

- **Now playing:** the song and its cover, play/pause, start the clip over, volume, and buttons to buzz someone in by hand.
- **Scoreboard:** add or take away points, and remove a player.
- **Playlist:** every song and who added it (only the host sees this). Remove a song that hasn't played yet.
- **Settings:** songs per player, points for guessing, and the bonus for whoever added the song.
- **Keyboard:** Enter starts the game or goes to the next song, Space pauses the music, R reveals, Y marks correct, X marks wrong.

If the browser blocks the music the first time, press **Play** once on the dashboard. Browsers only allow sound after you've clicked something on the page.

## Run it on your computer

You need [Node.js](https://nodejs.org) 18 or newer.

```bash
npm install
HOST_PASSWORD=pick-a-password npm start
```

Open http://localhost:3000/host. For phones on the same Wi-Fi, use your computer's local IP address, such as `http://192.168.1.20:3000`.

## Put it online: DigitalOcean (recommended)

Follow **[DEPLOY-DIGITALOCEAN.md](DEPLOY-DIGITALOCEAN.md)**. It runs the game on its own droplet with Docker, plus Caddy for HTTPS, at an address like `https://game.rickieproctor.com`. The droplet never sleeps, and updating is one command: `./update.sh`.

### Other places it can run

- **Render:** connect the GitHub repository with **New → Blueprint** (it reads `render.yaml`) and set `HOST_PASSWORD`. The free plan sleeps after 15 idle minutes. Starter doesn't.
- **Any Docker host** (a homelab with Portainer, for example): deploy `docker-compose.yml` with `DOMAIN` and `HOST_PASSWORD` set.

## Files

- `server.js`: the game server (Express + Socket.IO). It holds all game state, decides who buzzed first, keeps scores and controls what each screen may see.
- `public/index.html`: the phone page (song search and buzzer)
- `public/host.html`: the host dashboard (plays the clips)
- `public/screen.html`: the big screen
- `public/common.js`, `public/style.css`: shared code and styling
- `Dockerfile`, `docker-compose.yml`, `Caddyfile`, `.env.example`, `update.sh`: the DigitalOcean / Docker setup
- `render.yaml`: one-click Render setup

## About the music

Players search Apple Music (the free iTunes Search API) and Deezer (Deezer's free public API). Both need no account or key, and both return a 30-second preview clip, album art and an explicit-lyrics flag for each song.

- **Same song from two places:** if two players add the same song, even from different services or different versions, it counts as one song with two owners. Neither of them can buzz on it.
- **Deezer links expire:** Deezer's clip links stop working after about 15 minutes. The host dashboard asks Deezer for a fresh link right before each Deezer song plays, so songs added early in the night still play.
- **Credit:** the phones and the big screen credit whichever service the game uses.

For a home party this is fine. If you ever make the game public or charge for it, read Apple's and Deezer's terms first.

### Services that don't work for this

- **Spotify:** stopped giving new apps its 30-second preview clips in November 2024.
- **YouTube:** its rules don't allow hiding the video player to play audio only, and it needs an API key.
- **SoundCloud:** isn't accepting new developer apps.
- **Audius:** free and has full tracks, but it's mostly independent artists, so most hit songs people would guess won't be there.
