/* App Angel's lock, and its road to Angel's Pi with no door into the house.
   Nothing here talks to the Pi directly. The phone and the Pi each write one locked file in a private GitHub
   repository and read the other's:
     phone.bin  this phone writes it: today's view for the TV, what he did, and a backup of this phone's state
     pi.bin     the Pi writes it: his plan and calendar, and which of this phone's things it has picked up
   Both are AES-256-GCM, with keys only this phone and his Pi have, so GitHub and anyone reading that repository
   see random bytes. Each file is bound to its own name and direction, can't be swapped for the other, and
   carries a sequence number, so an old copy can't be played back. Anything changed without the key fails its
   check and is thrown away. The spec, the same on the Pi, is in pi/angel-sync/README.md.
   The keys are made on the Pi and reach this phone once, by the code on his TV. Here they're kept as
   non-extractable WebCrypto keys in IndexedDB: the app can use them, and no script can read them out. */
(function () {
'use strict';

const API = 'https://api.github.com';
const NAMES = { phone: 'phone.bin', pi: 'pi.bin' };
const MAX_FILE = 4 * 1024 * 1024;
const PAIR_RE = /pair=1~([A-Za-z0-9_-]{43})~([A-Za-z0-9_]{20,255})~([A-Za-z0-9-]{1,39})~([A-Za-z0-9_-][A-Za-z0-9._-]{0,99})(?![A-Za-z0-9._-])/;
const te = new TextEncoder();
const td = new TextDecoder();
let V = null;           // { repo, token, kPhone, kPi, phoneSha, piEtag, piSeq, sentSeq, pairedAt }
let stored = true;      // false when IndexedDB isn't there (private mode): then it lasts until the app closes
let chain = Promise.resolve();
const serial = (fn) => (chain = chain.then(fn, fn));

/* ---------- IndexedDB ---------- */
function db() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('app-angel-vault', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('v');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
function tx(mode, fn) {
  return db().then((d) => new Promise((res, rej) => {
    const t = d.transaction('v', mode); const q = fn(t.objectStore('v'));
    t.oncomplete = () => { d.close(); res(q && q.result); };
    t.onerror = t.onabort = () => { d.close(); rej(t.error); };
  }));
}
const dbGet = () => tx('readonly', (s) => s.get('pairing'));
const dbPut = () => (stored ? tx('readwrite', (s) => s.put(V, 'pairing')).catch(() => { stored = false; }) : Promise.resolve());
const dbDel = () => tx('readwrite', (s) => s.delete('pairing')).catch(() => {});

/* ---------- bytes ---------- */
function b64(u8) { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); }
function unb64(s) { const b = atob(String(s).replace(/\s+/g, '')); const u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
function unb64u(s) { s = String(s); return unb64(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)); }
function gzip(u8, out) {
  const st = new Blob([u8]).stream().pipeThrough(out ? new CompressionStream('gzip') : new DecompressionStream('gzip'));
  return new Response(st).arrayBuffer().then((b) => new Uint8Array(b));
}

/* ---------- the lock ---------- */
function subkeys(raw) {
  return crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveKey']).then((base) => {
    const d = (info) => crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: te.encode('app-angel'), info: te.encode(info) },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    return Promise.all([d('app-angel v1 phone'), d('app-angel v1 pi')]).then((k) => ({ phone: k[0], pi: k[1] }));
  });
}
const aad = (name) => te.encode('app-angel v1 ' + name);
function seal(key, name, obj) {
  return gzip(te.encode(JSON.stringify(obj)), true).then((packed) => {
    const n = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: n, additionalData: aad(name) }, key, packed).then((c) => {
      c = new Uint8Array(c); const out = new Uint8Array(15 + c.length);
      out.set([0x41, 0x41, 0x01]); out.set(n, 3); out.set(c, 15); return out;
    });
  });
}
function unseal(key, name, blob) {
  if (blob.length > MAX_FILE || blob.length < 31 || blob[0] !== 0x41 || blob[1] !== 0x41 || blob[2] !== 0x01) return Promise.reject(lockErr());
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: blob.subarray(3, 15), additionalData: aad(name) }, key, blob.subarray(15))
    .then((p) => gzip(new Uint8Array(p), false)).then((raw) => {
      const o = JSON.parse(td.decode(raw)); if (!o || typeof o !== 'object' || Array.isArray(o)) throw lockErr(); return o;
    }, () => { throw lockErr(); });
}
function err(code, msg) { const e = new Error(msg); e.code = code; return e; }
const lockErr = () => err('lock', 'This phone’s key doesn’t match your Pi’s. Pair again from your TV.');
const keyErr = () => err('key', 'Your Pi’s GitHub key stopped working. Luma makes a new one.');

/* ---------- GitHub ---------- */
function gh(method, path, body, etag) {
  const h = { Authorization: 'Bearer ' + V.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  if (body) h['Content-Type'] = 'application/json';
  if (etag) h['If-None-Match'] = etag;
  return fetch(API + path, { method, headers: h, body: body ? JSON.stringify(body) : undefined, cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', mode: 'cors' })
    .catch(() => { throw err('net', 'No connection right now. It goes to your Pi as soon as you’re online.'); })
    .then((r) => (r.status === 304 ? null : r.json().catch(() => null)).then((j) => ({ status: r.status, etag: r.headers.get('ETag'), json: j })));
}
const filePath = (name) => '/repos/' + V.repo + '/contents/' + name;
function getFile(name, etag) {
  return gh('GET', filePath(name), null, etag).then((r) => {
    if (r.status === 401) throw keyErr();
    if (r.status !== 200 || !r.json || r.json.type !== 'file') return { status: r.status };
    return { status: 200, blob: unb64(r.json.content || ''), sha: r.json.sha, etag: r.etag };
  });
}
function putFile(name, blob, sha) {
  const body = { message: 'sync', content: b64(blob) }; if (sha) body.sha = sha;
  return gh('PUT', filePath(name), body).then((r) => {
    if (r.status === 401) throw keyErr();
    return { status: r.status, sha: (r.status === 200 || r.status === 201) && r.json && r.json.content ? r.json.content.sha : null };
  });
}

/* ---------- what the app uses ---------- */
const save = () => dbPut();
function parse(text) {
  const m = PAIR_RE.exec(String(text || '').trim());
  return m ? { k: m[1], token: m[2], repo: m[3] + '/' + m[4] } : null;
}
window.Vault = {
  ok: () => !!(window.crypto && crypto.subtle && window.indexedDB !== undefined && window.CompressionStream && window.TextEncoder),
  paired: () => !!V,
  stored: () => stored,
  sentSeq: () => (V ? V.sentSeq : 0),
  looksLikeKey: (text) => !!parse(text),
  init() {
    return dbGet().then((v) => { V = v && v.kPhone && v.kPi && v.token ? v : null; return !!V; }, () => { stored = false; return false; });
  },
  pair(text) {
    const p = parse(text); if (!p) return Promise.resolve(false);
    const raw = unb64u(p.k); if (raw.length !== 32) return Promise.resolve(false);
    return subkeys(raw).then((k) => {
      raw.fill(0);
      V = { repo: p.repo, token: p.token, kPhone: k.phone, kPi: k.pi, phoneSha: null, piEtag: null, piSeq: 0, sentSeq: 0, pairedAt: Date.now() };
      return save().then(() => true);
    });
  },
  unpair() { V = null; return dbDel(); },
  /* His plan and calendar from the Pi. null when nothing changed since the last time. fresh: read it even if it hasn't. */
  readPi(fresh) {
    return serial(() => {
      if (!V) return null;
      return getFile(NAMES.pi, fresh ? null : V.piEtag).then((r) => {
        if (r.status === 304 || r.status === 404) return null;
        if (r.status !== 200) throw err('gh', 'GitHub didn’t answer right just now (' + r.status + ').');
        return unseal(V.kPi, NAMES.pi, r.blob).then((m) => {
          V.piEtag = r.etag;
          if (m.from !== 'pi' || !Number.isInteger(m.seq) || m.seq < V.piSeq || (m.seq === V.piSeq && !fresh)) return save().then(() => null);   // nothing new, or an old copy played back
          V.piSeq = m.seq; return save().then(() => m);
        });
      });
    });
  },
  /* This phone's file. Returns its sequence number once it's on GitHub. */
  writePhone(body) {
    return serial(() => {
      if (!V) throw err('unpaired', 'Not paired');
      const seq = Math.max(Date.now(), V.sentSeq + 1);
      const msg = Object.assign({}, body, { v: 1, from: 'phone', seq, at: new Date().toISOString() });
      return seal(V.kPhone, NAMES.phone, msg).then((blob) => {
        let tries = 0;
        const attempt = () => putFile(NAMES.phone, blob, V.phoneSha).then((r) => {
          if (r.sha) { V.phoneSha = r.sha; V.sentSeq = seq; return save().then(() => seq); }
          if ((r.status === 409 || r.status === 422) && ++tries < 3) {   // GitHub has a newer copy than this phone knew of
            return getFile(NAMES.phone).then((g) => { V.phoneSha = g.status === 200 ? g.sha : null; return attempt(); });
          }
          throw err('gh', 'GitHub didn’t take it just now (' + r.status + ').');
        });
        return attempt();
      });
    });
  },
  /* What this phone sent last, if it's still there and opens with this key: to bring a new phone back. */
  readPhone() {
    return serial(() => {
      if (!V) return null;
      return getFile(NAMES.phone).then((g) => {
        if (g.status !== 200) return null;
        V.phoneSha = g.sha;
        return unseal(V.kPhone, NAMES.phone, g.blob).then((m) => {
          if (Number.isInteger(m.seq)) V.sentSeq = Math.max(V.sentSeq, m.seq);
          return save().then(() => m);
        }, () => save().then(() => null));
      });
    });
  }
};
})();
