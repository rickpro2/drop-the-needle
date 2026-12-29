// Drop the Needle — game server.
// Phones search for songs, add them and buzz. The host computer plays the clips,
// sees who buzzed and keeps score. The big screen shows the game to the room.
// Everything talks only to this server, which owns all game state.

const express = require('express');
const http = require('http');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const { Server } = require('socket.io');

// The host dashboard works without a password on the PC running the game.
// From any other device it needs HOST_PASSWORD, and without one it's refused.
const HOST_PASSWORD = process.env.HOST_PASSWORD || '';
let PORT = Number(process.env.PORT) || 3000;
process.title = 'Drop the Needle';
const isLoopback = a => /^(127\.|::1$|::ffff:127\.)/.test(String(a || ''));

const app = express();
app.disable('x-powered-by');
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));
app.get('/vendor/qrcode.js', (req, res) => res.sendFile(require.resolve('qrcode-generator/qrcode.js')));
app.get('/healthz', (req, res) => res.send('ok'));

// This computer's addresses on the local network, so phones on the same Wi-Fi can reach it
// (used when the game runs on a home PC instead of an online server).
function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (/vethernet|wsl|virtualbox|vmware|docker|hyper-v|loopback|tailscale|zerotier|vpn|bluetooth/i.test(name)) continue;
    for (const a of list || []) {
      if ((a.family === 'IPv4' || a.family === 4) && !a.internal && !a.address.startsWith('169.254.')) out.push(a.address);
    }
  }
  const rank = ip => ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3;
  return out.sort((a, b) => rank(a) - rank(b));
}
app.get('/api/join', (req, res) => res.json({ urls: lanAddresses().map(ip => `http://${ip}:${PORT}`), local: isLoopback(req.socket.remoteAddress), remoteHost: !!HOST_PASSWORD }));

const server = http.createServer(app);
const io = new Server(server, { pingInterval: 10000, pingTimeout: 8000 });

// ---------- helpers ----------
const COLORS = 8;
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L, O: easy to read on a TV
const rid = (n = 8) => crypto.randomBytes(n).toString('base64url').slice(0, n);
const clean = (v, max) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, max);
const intIn = (v, lo, hi, d) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
function safeEqual(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
// Where songs can come from. Clips and cover art must be hosted by that service.
const SOURCES = { apple: ['apple.com', 'mzstatic.com'], deezer: ['dzcdn.net', 'deezer.com'] };
function mediaUrl(u, source) {
  try {
    const x = new URL(String(u));
    const ok = x.protocol === 'https:' && (SOURCES[source] || []).some(h => x.hostname === h || x.hostname.endsWith('.' + h));
    return ok && x.href.length <= 800 ? x.href : '';
  } catch (e) { return ''; }
}
// The same song from Apple and Deezer (or two versions of it) should count as one song.
const norm = v => String(v || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\s*[([].*?[)\]]/g, '').replace(/\s+-\s+.*$/, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ').trim();
const songKey = (title, artist) => norm(title) + '|' + norm(artist).split(/ (?:and|feat|ft|featuring|with|x) /)[0];

const DEFAULT_SETTINGS = {
  explicit: false,  // allow songs marked explicit (chosen before the game code is made)
  sources: 'both',  // where players can search: 'apple', 'deezer' or 'both' (chosen before the game code is made)
  maxSongs: 5,   // songs each player may add
  ptsGuess: 2,   // points for naming the song
  ptsPicker: 1,  // bonus for each player who added it, when someone else gets it
};

// ---------- games ----------
const games = new Map(); // code -> game

function newCode() {
  for (;;) {
    let c = '';
    for (let i = 0; i < 4; i++) c += LETTERS[crypto.randomInt(LETTERS.length)];
    if (!games.has(c)) return c;
  }
}

function createGame(opts = {}) {
  const g = {
    code: newCode(),
    hostToken: rid(24),
    created: Date.now(),
    touched: Date.now(),
    settings: { ...DEFAULT_SETTINGS, explicit: opts.explicit === true, sources: ['apple', 'deezer', 'both'].includes(opts.sources) ? opts.sources : 'both' },
    players: new Map(), // pid -> { pid, name, color, score, songs: [song], sockets:Set }
    kicked: new Set(),
    phase: 'lobby',     // lobby | play | buzz | reveal | end
    round: 0,
    attempt: 0,
    cur: null,          // { track, title, artist, art, preview, owners:[], locked:[], buzzer, out:[], winner }
    played: [],         // track ids in play order
  };
  games.set(g.code, g);
  return g;
}

const online = p => p.sockets.size > 0;
// Unique tracks in the playlist. Two players adding the same song makes one entry with two owners.
function tracks(g) {
  const m = new Map();
  for (const p of g.players.values()) for (const s of p.songs) {
    if (!m.has(s.track)) m.set(s.track, { ...s, owners: [] });
    m.get(s.track).owners.push(p.pid);
  }
  return [...m.values()];
}
const remaining = g => tracks(g).filter(t => !g.played.includes(t.track));
const eligible = g => [...g.players.values()].filter(p => online(p) && !g.cur.locked.includes(p.pid) && !g.cur.out.includes(p.pid));

// ---------- views: what each screen is allowed to see ----------
function publicView(g) {
  const all = tracks(g);
  const revealed = (g.phase === 'reveal' || g.phase === 'end') && g.cur;
  return {
    code: g.code,
    phase: g.phase,
    round: g.round,
    attempt: g.attempt,
    settings: g.settings,
    players: [...g.players.values()].map(p => ({ pid: p.pid, name: p.name, color: p.color, score: p.score, songs: p.songs.length, online: online(p) })),
    total: all.length,
    playedCount: g.played.length,
    left: all.filter(t => !g.played.includes(t.track)).length,
    cur: g.cur ? {
      owners: g.cur.owners, locked: g.cur.locked, buzzer: g.cur.buzzer, out: g.cur.out, winner: g.cur.winner,
      song: revealed ? { title: g.cur.title, artist: g.cur.artist, art: g.cur.art } : null,
    } : null,
  };
}
function playerView(g, pid) {
  const v = publicView(g);
  const p = g.players.get(pid);
  v.me = p ? { pid, name: p.name, color: p.color, score: p.score, songs: p.songs.map(s => ({ id: s.id, track: s.track, source: s.source, title: s.title, artist: s.artist, art: s.art, explicit: s.explicit, played: g.played.includes(s.track) })) } : null;
  return v;
}
function hostView(g) {
  const v = publicView(g);
  v.isHost = true;
  if (g.cur) v.cur.song = { title: g.cur.title, artist: g.cur.artist, art: g.cur.art, preview: g.cur.preview, source: g.cur.source, sid: g.cur.sid };
  v.playlist = tracks(g).map(t => ({ track: t.track, source: t.source, explicit: t.explicit, title: t.title, artist: t.artist, art: t.art, owners: t.owners, played: g.played.includes(t.track), playing: !!g.cur && g.cur.track === t.track }));
  return v;
}

function broadcast(g) {
  g.touched = Date.now();
  io.to(`h:${g.code}`).emit('state', hostView(g));
  io.to(`s:${g.code}`).emit('state', publicView(g));
  for (const pid of g.players.keys()) io.to(`p:${g.code}:${pid}`).emit('state', playerView(g, pid));
}
const fx = (g, kind, extra) => io.to(`g:${g.code}`).emit('fx', { kind, ...extra });

// ---------- game actions ----------
function nextSong(g) {
  const rem = remaining(g);
  if (!rem.length) { g.phase = 'end'; return; }
  // Avoid two songs in a row from the same person when there's a choice.
  let pool = rem.filter(t => !g.cur || !t.owners.some(o => g.cur.owners.includes(o)));
  if (!pool.length) pool = rem;
  const t = pool[crypto.randomInt(pool.length)];
  // Whoever added a song can't buzz on it, unless every player added it: then it's open to all.
  const active = [...g.players.values()].filter(online).map(p => p.pid);
  const everyone = active.length > 0 && active.every(pid => t.owners.includes(pid));
  g.round++; g.attempt = 0;
  g.cur = { track: t.track, source: t.source, sid: t.sid, title: t.title, artist: t.artist, art: t.art, preview: t.preview, owners: t.owners, locked: everyone ? [] : t.owners, buzzer: null, out: [], winner: null };
  g.played.push(t.track);
  g.phase = 'play';
}
function buzzIn(g, pid) {
  if (g.phase !== 'play' || !g.cur) return false;
  if (g.cur.locked.includes(pid) || g.cur.out.includes(pid) || !g.players.has(pid)) return false;
  g.cur.buzzer = pid; g.phase = 'buzz';
  fx(g, 'buzz', { pid });
  return true;
}
function judge(g, ok) {
  if (g.phase !== 'buzz' || !g.cur) return;
  const b = g.players.get(g.cur.buzzer);
  if (ok) {
    if (b) b.score += g.settings.ptsGuess;
    for (const o of g.cur.owners) { const p = g.players.get(o); if (p && o !== g.cur.buzzer) p.score += g.settings.ptsPicker; }
    g.cur.winner = g.cur.buzzer; g.phase = 'reveal';
    fx(g, 'yes', { pid: g.cur.buzzer });
  } else {
    g.cur.out.push(g.cur.buzzer); g.cur.buzzer = null; g.attempt++;
    g.phase = eligible(g).length ? 'play' : 'reveal';
    fx(g, 'no');
  }
}
function reveal(g) { if (g.phase === 'play' || g.phase === 'buzz') { g.cur.buzzer = null; g.phase = 'reveal'; } }

// ---------- sockets ----------
io.on('connection', socket => {
  const reply = (ack, data) => { if (typeof ack === 'function') ack(data); };
  const gameOf = code => games.get(clean(code, 4).toUpperCase());

  // --- host dashboard ---
  socket.on('host:create', ({ password, explicit, sources } = {}, ack) => {
    if (!isLoopback(socket.handshake.address)) {
      if (!HOST_PASSWORD) return reply(ack, { error: 'Open the host dashboard on the PC that runs the game.' });
      if (!safeEqual(password || '', HOST_PASSWORD)) return reply(ack, { error: 'Wrong host password.' });
    }
    const g = createGame({ explicit, sources });
    socket.data = { role: 'host', code: g.code };
    socket.join([`h:${g.code}`, `g:${g.code}`]);
    reply(ack, { code: g.code, token: g.hostToken });
    broadcast(g);
  });

  socket.on('host:resume', ({ code, token } = {}, ack) => {
    const g = gameOf(code);
    if (!g || !safeEqual(token || '', g.hostToken)) return reply(ack, { error: 'That game has ended or the link is out of date.' });
    socket.data = { role: 'host', code: g.code };
    socket.join([`h:${g.code}`, `g:${g.code}`]);
    reply(ack, { code: g.code, token: g.hostToken });
    socket.emit('state', hostView(g));
  });

  socket.on('host:do', (a = {}, ack) => {
    const g = socket.data && socket.data.role === 'host' && games.get(socket.data.code);
    if (!g) return reply(ack, { error: 'Not signed in as host.' });
    const pid = clean(a.pid, 16);
    switch (a.type) {
      case 'start': if (g.phase === 'lobby') nextSong(g); break;
      case 'next': if (g.phase === 'reveal') nextSong(g); break;
      case 'reveal': reveal(g); break;
      case 'judge': judge(g, !!a.ok); break;
      case 'buzzFor': buzzIn(g, pid); break;
      case 'score': { const p = g.players.get(pid); if (p) p.score += intIn(a.delta, -10, 10, 0); break; }
      case 'kick': {
        const p = g.players.get(pid);
        const busy = g.cur && (g.phase === 'play' || g.phase === 'buzz') && (g.cur.buzzer === pid);
        if (p && !busy) {
          g.players.delete(pid); g.kicked.add(pid);
          io.to(`p:${g.code}:${pid}`).emit('kicked');
          io.in(`p:${g.code}:${pid}`).socketsLeave([`p:${g.code}:${pid}`, `g:${g.code}`]);
        }
        break;
      }
      case 'removeTrack': {
        const track = clean(a.track, 200);
        if (!g.played.includes(track)) for (const p of g.players.values()) p.songs = p.songs.filter(s => s.track !== track);
        break;
      }
      case 'settings': {
        const s = a.settings || {};
        g.settings = {
          ...g.settings, // explicit and sources stay as chosen when the game was made
          maxSongs: intIn(s.maxSongs, 1, 10, g.settings.maxSongs),
          ptsGuess: intIn(s.ptsGuess, 0, 10, g.settings.ptsGuess),
          ptsPicker: intIn(s.ptsPicker, 0, 10, g.settings.ptsPicker),
        };
        break;
      }
      case 'end': if (g.phase !== 'lobby') { reveal(g); g.phase = 'end'; } break;
      case 'again':
        for (const p of g.players.values()) p.score = 0;
        g.played = []; g.cur = null; g.phase = 'lobby'; g.round++; g.attempt = 0;
        break;
      case 'close':
        io.to(`g:${g.code}`).emit('closed');
        io.in(`g:${g.code}`).socketsLeave(`g:${g.code}`);
        games.delete(g.code);
        return reply(ack, { ok: true });
      default: return reply(ack, { error: 'Unknown action.' });
    }
    broadcast(g);
    reply(ack, { ok: true });
  });

  // --- big screen ---
  socket.on('screen:join', ({ code } = {}, ack) => {
    const g = gameOf(code);
    if (!g) return reply(ack, { error: 'No game with that code.' });
    socket.data = { role: 'screen', code: g.code };
    socket.join([`s:${g.code}`, `g:${g.code}`]);
    reply(ack, { ok: true });
    socket.emit('state', publicView(g));
  });

  // --- players ---
  socket.on('player:join', ({ code, pid, name } = {}, ack) => {
    const g = gameOf(code);
    if (!g) return reply(ack, { error: 'No game is open with that code. Check the big screen.' });
    pid = clean(pid, 16) || rid(10);
    if (g.kicked.has(pid)) return reply(ack, { error: 'The host removed you from this game.' });
    name = clean(name, 16);
    if (!name) return reply(ack, { error: 'Add your name so people know who buzzed.' });
    let p = g.players.get(pid);
    if (!p) {
      if (g.players.size >= 40) return reply(ack, { error: 'This game is full.' });
      const used = new Set([...g.players.values()].map(x => x.color));
      let color = 0; while (used.has(color) && color < COLORS - 1) color++;
      if (used.has(color)) color = g.players.size % COLORS;
      p = { pid, name, color, score: 0, songs: [], sockets: new Set() };
      g.players.set(pid, p);
    } else p.name = name;
    p.sockets.add(socket.id);
    socket.data = { role: 'player', code: g.code, pid };
    socket.join([`p:${g.code}:${pid}`, `g:${g.code}`]);
    reply(ack, { ok: true, pid, code: g.code });
    broadcast(g);
  });

  const asPlayer = () => {
    const d = socket.data || {};
    const g = d.role === 'player' && games.get(d.code);
    const p = g && g.players.get(d.pid);
    return p ? { g, p } : null;
  };

  // A song picked from Apple Music or Deezer search results on the phone.
  socket.on('player:addSong', (s = {}, ack) => {
    const x = asPlayer(); if (!x) return reply(ack, { error: 'Not in a game.' });
    const { g, p } = x;
    const source = s.source === 'deezer' ? 'deezer' : s.source === 'apple' ? 'apple' : '';
    if (!source || (g.settings.sources !== 'both' && g.settings.sources !== source)) return reply(ack, { error: "This game doesn't use that music service." });
    if (s.explicit === true && !g.settings.explicit) return reply(ack, { error: "The host isn't allowing explicit songs in this game." });
    const sid = clean(s.sid, 20), title = clean(s.title, 100), artist = clean(s.artist, 80);
    const preview = mediaUrl(s.preview, source), art = mediaUrl(s.art, source);
    if (!/^\d{1,15}$/.test(sid) || !title || !preview) return reply(ack, { error: "That song doesn't have a preview clip. Try another version." });
    const track = songKey(title, artist);
    if (p.songs.some(t => t.track === track)) return reply(ack, { error: "You've already added that one." });
    if (g.played.includes(track)) return reply(ack, { error: 'That song was already played this game.' });
    const unplayed = p.songs.filter(t => !g.played.includes(t.track)).length;
    if (unplayed >= g.settings.maxSongs) return reply(ack, { error: `You can add up to ${g.settings.maxSongs} songs.` });
    p.songs.push({ id: rid(8), track, source, sid, title, artist, art, preview, explicit: s.explicit === true });
    broadcast(g); reply(ack, { ok: true });
  });

  socket.on('player:removeSong', ({ id } = {}, ack) => {
    const x = asPlayer(); if (!x) return reply(ack, { error: 'Not in a game.' });
    x.p.songs = x.p.songs.filter(s => s.id !== id || x.g.played.includes(s.track));
    broadcast(x.g); reply(ack, { ok: true });
  });

  socket.on('player:buzz', ({ round, attempt } = {}, ack) => {
    const x = asPlayer(); if (!x) return reply(ack, { ok: false });
    const { g, p } = x;
    // A buzz only counts for the song and attempt the phone was looking at; the first to reach the server wins.
    const ok = round === g.round && attempt === g.attempt && buzzIn(g, p.pid);
    if (ok) broadcast(g);
    reply(ack, { ok });
  });

  socket.on('disconnect', () => {
    const d = socket.data || {};
    if (d.role !== 'player') return;
    const g = games.get(d.code); const p = g && g.players.get(d.pid);
    if (!p) return;
    p.sockets.delete(socket.id);
    broadcast(g);
  });
});

// Forget games nobody has touched for 12 hours.
setInterval(() => {
  const cutoff = Date.now() - 12 * 3600 * 1000;
  for (const [code, g] of games) if (g.touched < cutoff) { io.to(`g:${code}`).emit('closed'); games.delete(code); }
}, 10 * 60 * 1000).unref();

// ---------- start up ----------
// If something else already uses the port, try the next few.
const firstPort = PORT;
server.on('error', err => {
  if (err.code === 'EADDRINUSE' && PORT < firstPort + 10) { PORT++; server.listen(PORT); return; }
  fatal(err.code === 'EADDRINUSE' ? `Ports ${firstPort}-${PORT} are all in use. Close the other program, or Drop the Needle if it's already open, and try again.` : String(err && err.message || err));
});
server.on('listening', () => {
  const host = `http://localhost:${PORT}/host`;
  const lan = lanAddresses();
  console.log('');
  console.log('  ==========================================================');
  console.log('    DROP THE NEEDLE is running');
  console.log('  ==========================================================');
  console.log('');
  console.log('    Host dashboard (on this PC):   ' + host);
  if (lan.length) {
    console.log('    Players join on the Wi-Fi at:  http://' + lan[0] + ':' + PORT);
    if (lan.length > 1) console.log('    Other addresses for this PC:   ' + lan.slice(1).map(ip => 'http://' + ip + ':' + PORT).join('   '));
  } else {
    console.log('    No Wi-Fi or network connection found. Phones need the same Wi-Fi as this PC.');
  }
  console.log('');
  console.log('    Keep this window open while you play. Close it to stop the game.');
  if (process.platform === 'win32') console.log('    If Windows asks about the firewall, tick "Private networks" and click Allow.');
  console.log('');
  // Open the dashboard by itself when started as the Windows program (or with OPEN_BROWSER=1).
  if (process.pkg || process.env.OPEN_BROWSER === '1') openBrowser(host);
});
function openBrowser(url) {
  const { exec } = require('child_process');
  const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
  exec(cmd, () => {});
}
// When double-clicked, a crash would close the window before anyone could read why. Keep it open.
function fatal(msg) {
  console.error('\n  Drop the Needle stopped: ' + msg + '\n');
  if (process.pkg) { console.error('  Press Enter to close this window.'); process.stdin.resume(); process.stdin.once('data', () => process.exit(1)); }
  else process.exit(1);
}
process.on('uncaughtException', e => fatal(e && e.stack || String(e)));
server.listen(PORT);
