// PadLink Go: Back up all boards as one .zip (each board its own .padlink file, in its folder), and opening one again.
// Nothing is sent anywhere: the file is made here and saved where the teacher puts it. The boards are already packed
// (.padlink is gzip), so the zip only holds them; it opens in any computer's file window too.
(() => {
  'use strict';
  const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (bytes) => { let c = 0xffffffff; for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const utf8 = (s) => new TextEncoder().encode(s);

  /** A zip being made: add(name, blob, its date) each file, then done(). One file is read at a time. */
  function make() {
    const parts = [], central = [], names = new Set();
    let offset = 0;
    const head = (v, p, name, size, sum, at) => { // the fields both kinds of record share
      const time = (at.getHours() << 11) | (at.getMinutes() << 5) | (at.getSeconds() >> 1);
      const date = ((Math.max(1980, at.getFullYear()) - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate();
      v.setUint16(p, 20, true); v.setUint16(p + 2, 0x0800, true); v.setUint16(p + 4, 0, true);
      v.setUint16(p + 6, time, true); v.setUint16(p + 8, date, true);
      v.setUint32(p + 10, sum, true); v.setUint32(p + 14, size, true); v.setUint32(p + 18, size, true); v.setUint16(p + 22, name.length, true);
    };
    return {
      async add(name, blob, at = new Date()) {
        let free = name;
        for (let n = 2; names.has(free.toLowerCase()); n++) free = name.replace(/(\.[a-z]+)?$/i, (ext) => ` (${n})${ext}`);
        names.add(free.toLowerCase());
        const bytes = new Uint8Array(await blob.arrayBuffer()), label = utf8(free), sum = crc(bytes);
        if (offset + bytes.length > 3.9e9) throw new Error('Your boards are too big for one backup file. Save some with Share as a file.');
        const local = new DataView(new ArrayBuffer(30));
        local.setUint32(0, 0x04034b50, true); head(local, 4, label, bytes.length, sum, at);
        const entry = new DataView(new ArrayBuffer(46));
        entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); head(entry, 6, label, bytes.length, sum, at); entry.setUint32(42, offset, true);
        parts.push(local.buffer, label, blob);
        central.push(entry.buffer, label);
        offset += 30 + label.length + bytes.length;
      },
      done() {
        const size = central.reduce((n, p) => n + p.byteLength, 0), end = new DataView(new ArrayBuffer(22));
        end.setUint32(0, 0x06054b50, true); end.setUint16(8, names.size, true); end.setUint16(10, names.size, true);
        end.setUint32(12, size, true); end.setUint32(16, offset, true);
        return new Blob([...parts, ...central, end.buffer], { type: 'application/zip' });
      },
    };
  }

  const isZip = async (file) => { const b = new Uint8Array(await file.slice(0, 4).arrayBuffer()); return b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4; };

  /** The files in a zip: [{ name, at (its date), open() → Blob }]. Only the list is read until one is opened. */
  async function read(file) {
    const damaged = () => new Error('That backup file is damaged.');
    const tail = new DataView(await file.slice(Math.max(0, file.size - 65557)).arrayBuffer());
    let p = tail.byteLength - 22;
    while (p >= 0 && tail.getUint32(p, true) !== 0x06054b50) p--;
    if (p < 0) throw damaged();
    const count = tail.getUint16(p + 10, true), size = tail.getUint32(p + 12, true), start = tail.getUint32(p + 16, true);
    if (start + size > file.size) throw damaged();
    const list = new DataView(await file.slice(start, start + size).arrayBuffer()), out = [];
    for (let i = 0, q = 0; i < count; i++) {
      if (q + 46 > list.byteLength || list.getUint32(q, true) !== 0x02014b50) throw damaged();
      const method = list.getUint16(q + 10, true), packed = list.getUint32(q + 20, true), n = list.getUint16(q + 28, true), at = list.getUint32(q + 42, true);
      const t = list.getUint16(q + 12, true), d = list.getUint16(q + 14, true);
      const date = new Date((d >> 9) + 1980, ((d >> 5) & 15) - 1, d & 31, t >> 11, (t >> 5) & 63, (t & 31) * 2).getTime();
      const name = new TextDecoder().decode(new Uint8Array(list.buffer, q + 46, n));
      q += 46 + n + list.getUint16(q + 30, true) + list.getUint16(q + 32, true);
      out.push({ name, at: date, open: async () => {
        const h = new DataView(await file.slice(at, at + 30).arrayBuffer());
        if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw damaged();
        const from = at + 30 + h.getUint16(26, true) + h.getUint16(28, true), blob = file.slice(from, from + packed);
        if (method === 0) return blob;
        if (method !== 8) throw new Error('That backup was packed in a way PadLink Go can’t open.');
        return new Response(blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob(); // (zipped again by another app)
      } });
    }
    return out;
  }

  window.GoBackup = { make, read, isZip };
})();
