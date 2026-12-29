# Drop the Needle

A party song-guessing buzzer game that runs on one Windows PC. Everyone adds secret songs from their phone, the PC plays them over the speakers, and the first person to buzz in gets to name the tune.

There's nothing to install and no online server. The PC is the game server, and phones on the **same Wi-Fi** connect straight to it.

## What you need

- A Windows 10 or 11 PC, connected to the speakers and, ideally, the TV
- Internet on that PC (song search and the 30-second clips come from Apple Music and Deezer)
- Phones on the **same Wi-Fi** as the PC

## Start a game

1. Double-click **`Drop the Needle.exe`**.
   - **The first time**, Windows may say "Windows protected your PC". Click **More info → Run anyway**. That's because the program isn't from a registered publisher.
   - **Firewall:** if Windows asks about the firewall, tick **Private networks** and click **Allow**. Without this, phones can't connect.
2. A black window opens and shows the addresses, and the **host dashboard opens in your browser by itself**. Keep the black window open while you play.
3. On the dashboard, choose the game options and click **Start a new game**. No password is needed on this PC.
   - **Allow explicit songs:** off by default.
   - **Where players find songs:** Apple Music and Deezer, Apple only, or Deezer only.
4. Click **Open big screen** and drag that tab onto the TV. It shows a QR code and the address for phones.
5. Players join the same Wi-Fi, scan the QR code (or type the address, like `192.168.1.20:3000`), enter their name, and add up to 5 songs.
6. Click **Start the game**. The PC plays each clip, and phones buzz in.
   - **Correct (Y):** +2 points for the guesser, +1 for whoever added the song.
   - **Wrong (X):** that player is locked out of this song, and the music carries on.
   - **R** reveals the song. **Enter** goes to the next one.

Close the black window to stop the game.

## How it plays

- **Phones** only search for songs, add them and buzz. They never play music or see a title before the reveal.
- **The host dashboard** plays the clips, pauses them when someone buzzes, shows who buzzed and keeps score. You can add or take away points, remove players and edit the playlist.
- **The big screen** shows the join QR code, who buzzed, the song and album cover at the reveal, the scoreboard, and a winner podium at the end.
- **Your own songs:** you can't buzz on a song you added. If two people add the same song, it plays once and neither of them can buzz on it. If everyone added it, anyone can buzz.

## If phones can't connect

| Problem | Fix |
|---|---|
| The page won't load on phones | Check the phones are on the same Wi-Fi as the PC, not cellular data or a guest network. |
| It still won't load | In Windows, go to Settings → Network & internet → Wi-Fi → your network, and set it to **Private network**. Then allow Drop the Needle in Windows Security → Firewall & network protection → **Allow an app through firewall**, with Private ticked. |
| It works on one Wi-Fi but not another | Guest networks, and some mesh or office routers, stop devices from talking to each other ("client isolation" or "AP isolation"). Use your main network, or turn that setting off in the router. |
| The QR code shows the wrong address | The PC may have more than one network connection, such as a VPN. The black window lists every address. |
| The black window says ports are in use | Drop the Needle may already be open. Close the other copy. |

Keep the PC awake during the game: set Windows sleep to **Never** while plugged in.

## For developers

The game is a small Node.js server (Express + Socket.IO) plus three web pages.

- `server.js`: game state, buzz timing, scoring, and what each screen may see
- `public/index.html`: phone (song search and buzzer)
- `public/host.html`: host dashboard (plays the clips)
- `public/screen.html`: big screen
- `public/common.js`, `public/style.css`: shared code and styles

Run it from source with Node.js 18 or newer:

```bash
npm ci
npm start
```

Rebuild the Windows program:

```bash
npm ci
npm run build:exe   # writes "dist/Drop the Needle.exe"
```

Use `npm ci`, not `npm install`, so you get the exact library versions in `package-lock.json`. Some newer versions of the small helper libraries can't be bundled into the exe.

Optional settings (environment variables):

- `PORT`: starting port. The default is 3000; if it's busy, the next free one up to 3010 is used.
- `HOST_PASSWORD`: lets the host dashboard be opened from another device with this password. Without it, the dashboard only works on the PC running the game.
- `OPEN_BROWSER=1`: opens the dashboard on start when running from source. The exe always does this.

### About the music

Players search Apple Music (the free iTunes Search API) and Deezer (Deezer's free public API). Neither needs an account or key, and both give a 30-second preview clip, album art and an explicit-lyrics flag. Deezer's clip links expire after about 15 minutes, so the dashboard fetches a fresh one right before each Deezer song plays. For a home party this is fine. If you ever make the game public or charge for it, read Apple's and Deezer's terms first.
