/* Rooms by code. Two transports with the same shape:
   - the hosted page's live room (players signed in and invited to the page)
   - the local server's WebSocket (anyone on the same Wi-Fi)
   Every player publishes one small state object; the host's object carries the whole match. */
(function () {
  'use strict';
  const PUB = !!(window.SPIKE_LAN && window.SPIKE_LAN.public), LEN = PUB ? 5 : 4;   // the internet version uses longer codes
  const LAN = location.protocol.startsWith('http') && !!window.SPIKE_LAN;

  async function roomTransport(code, cb) {
    const use = window.claude && window.claude.use;
    const room = use ? await window.claude.use('room') : null;
    if (!room) throw new Error('offline');
    const r = await room.join('spike-' + code.toLowerCase());
    let dead = false;
    const err = () => { if (!dead) { dead = true; cb.down(); } };
    const off = r.onPeers(c => {
      cb.peers(c.peers.filter(p => p.kind === 'viewer').map(p => ({ id: p.peer, me: p.sameTab, d: p.presence && p.presence.d })));
    }, err);
    return { send: d => r.presence({ d }).catch(() => {}), leave() { dead = true; off(); r.leave().catch(() => {}); } };
  }

  function wsTransport(code, cb, host) {
    return new Promise((ok, no) => {
      const ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws?room=' + encodeURIComponent(code) + '&as=' + (host ? 'host' : 'join'));
      let me = null, left = false; const peers = new Map(); let opened = false;
      const push = () => cb.peers([...peers].map(([id, d]) => ({ id, me: id === me, d })));
      ws.onmessage = e => {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'hi') { me = m.id; peers.set(me, null); for (const [i, d] of m.peers) peers.set(i, d); opened = true; ok({ send(d) { peers.set(me, d); if (ws.readyState === 1 && ws.bufferedAmount < 60000) ws.send(JSON.stringify(d)); }, ctl(m) { if (ws.readyState === 1) ws.send(JSON.stringify(m)); }, leave() { left = true; ws.close(); } }); push(); }
        else if (m.t === 'p') { peers.set(m.id, m.d); push(); }
        else if (m.t === 'bye') { peers.delete(m.id); push(); }
        else if (m.t === 'no' || m.t === 'full') { const why = m.why || 'full'; if (opened) { left = true; cb.down(why); } else { left = true; no(new Error(why)); } }
      };
      ws.onerror = () => { if (!opened) no(new Error('offline')); };
      ws.onclose = () => { if (!left && opened) cb.down(); };
    });
  }
  const A = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  window.Net = {
    LAN, PUB, LEN,
    code: () => Array.from({ length: LEN }, () => A[Math.floor(Math.random() * A.length)]).join(''),
    clean: s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, LEN),
    join: (code, cb, host) => LAN ? wsTransport(code, cb, host) : roomTransport(code, cb)
  };
})();
