// Shared bits for the phone, host and big-screen pages.
window.DTN = (() => {
  const COLORS = ['#ffe24a', '#ff7ac0', '#3ee08f', '#62d6ff', '#ff9a3d', '#c9a6ff', '#ffffff', '#ff5e5e'];
  const $ = s => document.querySelector(s);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem('dtn.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('dtn.' + k, JSON.stringify(v)); } catch (e) {} },
  };
  let ac = null;
  function tone(f, d, type, v) {
    try {
      ac = ac || new (window.AudioContext || window.webkitAudioContext)();
      if (ac.state === 'suspended') ac.resume();
      const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
      o.type = type || 'square'; o.frequency.value = f;
      g.gain.setValueAtTime(v || 0.15, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + d);
    } catch (e) {}
  }
  const sfx = {
    unlock() { tone(1, 0.01, 'sine', 0.0001); },
    buzz() { tone(240, 0.45, 'sawtooth', 0.22); },
    yes() { tone(660, 0.12, 'sine', 0.25); setTimeout(() => tone(990, 0.3, 'sine', 0.25), 120); },
    no() { tone(130, 0.45, 'square', 0.15); },
    tap() { tone(500, 0.08, 'square', 0.1); },
  };
  const vibrate = ms => { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} };
  const record = (cls = '') => `<svg class="rec ${cls}" viewBox="0 0 400 400" aria-hidden="true"><g class="disc"><circle cx="200" cy="200" r="196" fill="#0a0a1a"/><circle cx="200" cy="200" r="170" fill="none" stroke="#24244a" stroke-width="3"/><circle cx="200" cy="200" r="140" fill="none" stroke="#1b1b38" stroke-width="3"/><circle cx="200" cy="200" r="112" fill="none" stroke="#24244a" stroke-width="3"/><path d="M70 120 A150 150 0 0 1 150 60" stroke="#ffffff30" stroke-width="10" fill="none" stroke-linecap="round"/><circle cx="200" cy="200" r="78" fill="#ff7ac0"/><circle cx="200" cy="200" r="78" fill="none" stroke="#ffe24a" stroke-width="6" stroke-dasharray="14 10"/><text x="200" y="192" text-anchor="middle" font-family="Bungee,sans-serif" font-size="20" fill="#2a0a1d">DROP THE</text><text x="200" y="218" text-anchor="middle" font-family="Bungee,sans-serif" font-size="20" fill="#2a0a1d">NEEDLE</text><circle cx="200" cy="200" r="6" fill="#0a0a1a"/></g></svg>`;
  const nameOf = (st, pid) => { const p = st && st.players.find(x => x.pid === pid); return p ? p.name : 'Someone'; };
  const colorOf = (st, pid) => { const p = st && st.players.find(x => x.pid === pid); return COLORS[p ? p.color % COLORS.length : 0]; };
  const ranked = st => [...st.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const qrSvg = text => { try { const q = qrcode(0, 'M'); q.addData(text); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); } catch (e) { return ''; } };
  let bannerT;
  function banner(text) {
    let b = $('#dtnBanner');
    if (!b) { b = document.createElement('div'); b.id = 'dtnBanner'; b.className = 'banner'; b.setAttribute('role', 'status'); document.body.appendChild(b); }
    b.textContent = text; b.classList.toggle('hide', !text);
    clearTimeout(bannerT);
  }
  function watchConnection(socket) {
    let t;
    socket.on('disconnect', () => { t = setTimeout(() => banner('Reconnecting…'), 1500); });
    socket.on('connect', () => { clearTimeout(t); banner(''); });
  }
  // The address phones should use. When the host opened the game as "localhost" on the PC
  // running it, phones can't use that, so ask the server for the PC's Wi-Fi address instead.
  async function joinBase() {
    const h = location.hostname;
    if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]') {
      try { const j = await (await fetch('/api/join')).json(); if (j.urls && j.urls[0]) return j.urls[0]; } catch (e) {}
    }
    return location.origin;
  }
  return { joinBase, COLORS, $, esc, store, sfx, vibrate, record, nameOf, colorOf, ranked, qrSvg, banner, watchConnection };
})();
