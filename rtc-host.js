// PadLink in the browser (on a Chromebook, Mac or PC), standing in for the classroom PC: PadLink Go on the iPad
// connects to this page the way it connects to PadLink on a Windows PC over Remote mode (go/rtc.js). This page keeps
// its own room on PadLink's signaling server and its own key, signs every answer with it (so Go knows it's really this
// computer), and answers Go's requests and live connections itself, in the format of Server/RtcBridge.cs:
//   [flags: 1 end of message, 2 text, 4 open, 8 close][stream id, uint32 little-endian][up to 16 KB]
// A stream opens with a JSON head: {"kind":"http","method","path","headers","size"} then the body, or
// {"kind":"ws","path"}. A request is answered with {"status","headers"} and the body, then the stream closes; a live
// connection with {"open":true} and then its messages.
//
// The key and the room's secret stay in this browser (IndexedDB; the private key can't be read out, even by this page).
// Only connection setup goes through the signaling server; everything else is encrypted end to end (DTLS).
window.PadLinkRtcHost = (() => {
  'use strict';
  const FIN = 1, TEXT = 2, OPEN = 4, CLOSE = 8;
  const CHUNK = 16 * 1024;
  const HIGH = 1 << 20;
  const MAX_PEERS = 4;          // one teacher's iPads and phones; the oldest make way
  const MAX_BODY = 80 << 20;
  const SIGNAL = 'wss://padlink-signal.getpadlink.workers.dev';
  const enc = new TextEncoder();
  const dec = new TextDecoder();

  const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const hex = (bytes) => [...new Uint8Array(bytes)].map((x) => x.toString(16).padStart(2, '0')).join('');
  const sha256 = (data) => crypto.subtle.digest('SHA-256', typeof data === 'string' ? enc.encode(data) : data);

  /** The one DTLS certificate fingerprint an SDP announces (lowercase hex, no colons), or null (as go/rtc.js). */
  function fingerprint(sdp) {
    const all = [...new Set([...String(sdp).matchAll(/^a=fingerprint:sha-256 ([0-9A-Fa-f:]+)\s*$/gim)].map((m) => m[1].replace(/:/g, '').toLowerCase()))];
    return all.length === 1 && /^[0-9a-f]{64}$/.test(all[0]) ? all[0] : null;
  }

  // ---------- this computer's identity: a key pair and the room's secret, kept in this browser ----------

  function idb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open('padlink-host', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('kv');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function kv(key, value) {
    const db = await idb();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction('kv', value === undefined ? 'readonly' : 'readwrite');
        const req = value === undefined ? tx.objectStore('kv').get(key) : tx.objectStore('kv').put(value, key);
        tx.oncomplete = () => resolve(value === undefined ? req.result : value);
        tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  }

  /** {secret, room, privateKey, key (base64url SPKI), f (its SHA-256, hex)}: made once, then the same every time. */
  async function identity() {
    let id = await kv('identity');
    if (!id || !id.privateKey || !id.secret) {
      const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
      const spki = await crypto.subtle.exportKey('spki', pair.publicKey);
      id = { secret: b64url(crypto.getRandomValues(new Uint8Array(32))), privateKey: pair.privateKey, key: b64url(spki), f: hex(await sha256(spki)) };
      await kv('identity', id);
    }
    return { ...id, room: b64url(await sha256(id.secret)) };
  }

  async function sign(id, offerFp, answerFp) {
    const statement = enc.encode(`PadLink WebRTC 1\n${id.room}\n${offerFp}\n${answerFp}`);
    return b64url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, id.privateKey, statement));
  }

  // ---------- one data channel, as go/rtc.js's Lane (the other way round) ----------

  const lanes = new Set(); // every open data channel, for flushed()
  /** Resolves when everything queued on every connection has gone out (or after `ms`): before this page leaves. */
  async function flushed(ms = 5000) {
    const end = Date.now() + ms;
    const open = () => [...lanes].filter((l) => l.dc.readyState === 'open');
    await Promise.race([Promise.all(open().map((l) => l.queue)), new Promise((r) => setTimeout(r, ms))]);
    while (Date.now() < end && open().some((l) => l.dc.bufferedAmount > 0)) await new Promise((r) => setTimeout(r, 50));
  }

  class Lane {
    constructor(dc) {
      lanes.add(this);
      dc.addEventListener('close', () => lanes.delete(this));
      this.dc = dc;
      this.queue = Promise.resolve();
      dc.binaryType = 'arraybuffer';
      dc.bufferedAmountLowThreshold = HIGH / 4;
    }
    send(id, flags, bytes = new Uint8Array(0)) {
      const run = async () => {
        let offset = 0;
        do {
          const n = Math.min(CHUNK, bytes.length - offset);
          const part = new Uint8Array(5 + n);
          part[0] = offset + n >= bytes.length ? flags : flags & ~FIN;
          new DataView(part.buffer).setUint32(1, id, true);
          part.set(bytes.subarray(offset, offset + n), 5);
          if (this.dc.readyState !== 'open') throw new Error('closed');
          if (this.dc.bufferedAmount > HIGH) await new Promise((resolve) => this.dc.addEventListener('bufferedamountlow', resolve, { once: true }));
          this.dc.send(part);
          offset += n;
        } while (offset < bytes.length);
      };
      const p = this.queue.then(run);
      this.queue = p.catch(() => { /* the next message still goes */ });
      return p;
    }
  }

  /** A live connection from Go, for this page's code: send(), close(), onmessage(text or ArrayBuffer), onclose(). */
  class HostSocket {
    constructor(lane, id, path) { this.lane = lane; this.id = id; this.path = path; this.open = true; this.onmessage = null; this.onclose = null; }
    send(data) {
      if (!this.open) return;
      const text = typeof data === 'string';
      const bytes = text ? enc.encode(data) : data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      this.lane.send(this.id, (text ? TEXT : 0) | FIN, bytes).catch(() => this.end());
    }
    close() { if (!this.open) return; this.lane.send(this.id, CLOSE).catch(() => {}); this.end(); }
    end() { if (!this.open) return; this.open = false; if (this.onclose) this.onclose(); }
  }

  /** One device connected over WebRTC: its streams, answered by handlers.http(req) and handlers.socket(sock). */
  function bridge(pc, who, handlers) {
    const streams = new Map(); // id → {lane, head, parts, size, body?, sock?}
    function part(lane, flags, id, bytes) {
      let s = streams.get(id);
      if (flags & CLOSE) { if (s && s.sock) s.sock.end(); streams.delete(id); return; }
      if (!s) {
        if (!(flags & OPEN)) return;
        s = { lane, head: null, parts: [], size: 0 };
        streams.set(id, s);
      }
      s.parts.push(bytes.slice());
      s.size += bytes.length;
      if (s.size > MAX_BODY) { lane.send(id, CLOSE).catch(() => {}); streams.delete(id); return; }
      if (!(flags & FIN)) return;
      const whole = s.parts.length === 1 ? s.parts[0] : (() => { const w = new Uint8Array(s.size); let o = 0; for (const p of s.parts) { w.set(p, o); o += p.length; } return w; })();
      s.parts = []; s.size = 0;
      message(id, s, !!(flags & TEXT), whole);
    }
    function message(id, s, text, bytes) {
      if (!s.head) {
        try { s.head = JSON.parse(dec.decode(bytes)); } catch { s.lane.send(id, CLOSE).catch(() => {}); streams.delete(id); return; }
        if (s.head.kind === 'ws') {
          s.sock = new HostSocket(s.lane, id, String(s.head.path || '/'));
          s.sock.who = who;
          s.sock.onclose = () => streams.delete(id);
          s.lane.send(id, OPEN | TEXT | FIN, enc.encode(JSON.stringify({ open: true }))).then(() => handlers.socket(s.sock), () => streams.delete(id));
          return;
        }
        if (!(s.head.size > 0)) answer(id, s, new Uint8Array(0));
        return;
      }
      if (s.sock) { if (s.sock.onmessage) s.sock.onmessage(text ? dec.decode(bytes) : bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)); return; }
      answer(id, s, bytes);
    }
    async function answer(id, s, body) {
      streams.delete(id);
      let res;
      try { res = await handlers.http({ method: String(s.head.method || 'GET'), path: String(s.head.path || '/'), headers: s.head.headers || {}, body, who }); }
      catch (e) { console.warn('PadLink host: a request failed', e); res = { status: 500 }; }
      res = res || { status: 404 };
      const out = res.body == null ? new Uint8Array(0) : typeof res.body === 'string' ? enc.encode(res.body) : res.body instanceof Uint8Array ? res.body : new Uint8Array(res.body);
      const headers = { ...(res.headers || {}) };
      if (typeof res.body === 'string' && !headers['content-type']) headers['content-type'] = 'text/plain; charset=utf-8';
      try {
        await s.lane.send(id, TEXT | FIN, enc.encode(JSON.stringify({ status: res.status || 200, headers })));
        await s.lane.send(id, FIN, out);
        await s.lane.send(id, CLOSE);
      } catch { /* the device went away */ }
    }
    pc.addEventListener('datachannel', (e) => {
      const lane = new Lane(e.channel);
      // The channel closed (the device left, or its page changed): its connections end too, so nothing is left
      // looking connected (a student still listed with a dead connection, that "closed" never reached).
      e.channel.addEventListener('close', () => {
        for (const [id, st] of streams) if (st.lane === lane) { streams.delete(id); if (st.sock) st.sock.end(); }
      });
      e.channel.addEventListener('message', (m) => {
        const bytes = new Uint8Array(m.data);
        if (bytes.length < 5) return;
        part(lane, bytes[0], new DataView(m.data).getUint32(1, true), bytes.subarray(5));
      });
    });
    return { closeAll() { for (const s of streams.values()) if (s.sock) s.sock.end(); streams.clear(); } };
  }

  // ---------- hosting: the room on the signaling server, and each device's connection ----------

  /**
   * The students' room: the same computer and key, a room of its own (as Server/RtcIdentity.cs), so Chromebooks never
   * reach the iPad's room or crowd it.
   */
  async function studentIdentity() {
    const id = await identity();
    const secret = b64url(await sha256('PadLink WebRTC student 1\n' + id.secret));
    return { ...id, secret, room: b64url(await sha256(secret)) };
  }

  /**
   * Start answering. handlers: http(req) → {status, headers, body}, socket(sock), status(text) (optional).
   * opts: signal (a test server), students (the students' room, up to 72 at once).
   * Returns {info: {u, s, f} (what the pairing QR code carries), stop(), peers(), listCode(code), unlistCode(code)}.
   */
  async function start(handlers, opts = {}) {
    const id = opts.students ? await studentIdentity() : await identity();
    const maxPeers = opts.students ? 72 : MAX_PEERS;
    const signal = (opts.signal || SIGNAL).replace(/\/+$/, '');
    const peers = new Map(); // device id → {pc, bridge, since}
    let ws = null, stopped = false, iceServers = [], retry = 1000, pingTimer = 0;
    const say = (t) => { if (handlers.status) handlers.status(t); };
    const send = (obj) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(obj)); };

    function drop(from) {
      const p = peers.get(from);
      if (!p) return;
      peers.delete(from);
      p.bridge.closeAll();
      try { p.pc.close(); } catch { /* closed */ }
    }

    async function offer(from, sdp) {
      drop(from);
      const offerFp = fingerprint(sdp);
      if (!offerFp) { send({ t: 'close', to: from }); return; }
      // A full room: connections that died without saying so (an iPad whose screen went off) make way, oldest first.
      while (peers.size >= maxPeers) drop([...peers.entries()].sort((a, b) => a[1].since - b[1].since)[0][0]);
      const pc = new RTCPeerConnection({ iceServers });
      const p = { pc, since: Date.now(), bridge: bridge(pc, from, handlers) };
      peers.set(from, p);
      pc.addEventListener('connectionstatechange', () => {
        const st = pc.connectionState;
        if (st === 'failed' || st === 'closed') { if (peers.get(from) === p) drop(from); }
        else if (st === 'disconnected') setTimeout(() => { if (peers.get(from) === p && pc.connectionState === 'disconnected') drop(from); }, 20000);
        if (handlers.peers) handlers.peers(peers.size);
      });
      try {
        await pc.setRemoteDescription({ type: 'offer', sdp });
        await pc.setLocalDescription(await pc.createAnswer());
        // This computer's addresses go in the answer (one message: signaling can be cut on school networks).
        await new Promise((ok) => {
          if (pc.iceGatheringState === 'complete') { ok(); return; }
          const t = setTimeout(ok, 1500);
          pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } });
        });
        const answerSdp = pc.localDescription.sdp;
        const answerFp = fingerprint(answerSdp);
        if (!answerFp || peers.get(from) !== p) return;
        send({ t: 'signal', to: from, data: { sdp: { type: 'answer', sdp: answerSdp }, id: { key: id.key, sig: await sign(id, offerFp, answerFp) } } });
        pc.addEventListener('icecandidate', (e) => { if (e.candidate && e.candidate.candidate) send({ t: 'signal', to: from, data: { candidate: e.candidate.toJSON() } }); });
      } catch (e) {
        console.warn('PadLink host: could not answer', e);
        drop(from);
        send({ t: 'close', to: from });
      }
      setTimeout(() => { if (peers.get(from) === p && pc.connectionState !== 'connected') drop(from); }, 45000);
    }

    function connect() {
      if (stopped) return;
      say('connecting');
      try { ws = new WebSocket(signal + '/host/' + id.room); } catch { setTimeout(connect, retry); return; }
      ws.addEventListener('open', () => send({ t: 'host', secret: id.secret }));
      ws.addEventListener('message', async (e) => {
        let m;
        try { m = JSON.parse(e.data); } catch { return; }
        if (m.t === 'hosting') {
          iceServers = Array.isArray(m.iceServers) ? m.iceServers : [];
          retry = 1000;
          say('ready');
        } else if (m.t === 'ice') iceServers = Array.isArray(m.iceServers) ? m.iceServers : iceServers;
        else if (m.t === 'leave' && typeof m.from === 'string') { const p = peers.get(m.from); if (p && p.pc.connectionState !== 'connected') drop(m.from); }
        else if (m.t === 'signal' && typeof m.from === 'string' && m.data) {
          if (m.data.sdp && m.data.sdp.type === 'offer' && typeof m.data.sdp.sdp === 'string') offer(m.from, m.data.sdp.sdp);
          else if (m.data.candidate) { const p = peers.get(m.from); if (p) p.pc.addIceCandidate(m.data.candidate).catch(() => { /* unusable here */ }); }
        }
      });
      ws.addEventListener('close', () => {
        ws = null;
        if (stopped) return;
        say('reconnecting');
        setTimeout(connect, retry); // signaling comes and goes (school networks cut it every minute or two)
        retry = Math.min(retry * 2, 30000);
      });
    }
    connect();
    pingTimer = setInterval(() => send({ t: 'ping' }), 25000);

    return {
      info: { u: 'rtc://' + id.room, s: signal, f: id.f },
      peers: () => peers.size,
      /**
       * A class code on the signaling server, so students can type it at the short address instead of following a long
       * link. Resolves 'ok', 'taken' (another class has it right now) or 'offline'.
       */
      async listCode(code) {
        try {
          const res = await fetch(`${signal.replace(/^ws/, 'http')}/code/${encodeURIComponent(code)}`, {
            method: 'PUT', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', cache: 'no-store',
            body: JSON.stringify({ room: id.room, secret: id.secret, f: id.f }),
          });
          return res.ok ? 'ok' : res.status === 409 ? 'taken' : 'offline';
        } catch { return 'offline'; }
      },
      async unlistCode(code) {
        try {
          await fetch(`${signal.replace(/^ws/, 'http')}/code/${encodeURIComponent(code)}`, {
            method: 'DELETE', headers: { 'Content-Type': 'application/json' }, credentials: 'omit', keepalive: true,
            body: JSON.stringify({ secret: id.secret }),
          });
        } catch { /* it expires by itself */ }
      },
      stop() {
        stopped = true;
        clearInterval(pingTimer);
        for (const from of [...peers.keys()]) drop(from);
        try { if (ws) ws.close(); } catch { /* closed */ }
      },
    };
  }

  return { start, identity, studentIdentity, fingerprint, flushed };
})();
