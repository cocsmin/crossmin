// Copyright (c) 2026 Cosmin Secrier. All rights reserved. See LICENSE.
// A software passkey for tests: signs exactly like a phone's authenticator (ES256, "none" attestation).
// ---- a software passkey (ES256, "none" attestation) ----
const b64u = (b) => Buffer.from(b).toString('base64url');
const sha = async (b) => new Uint8Array(await crypto.subtle.digest('SHA-256', b));
const u32 = (n) => new Uint8Array([n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);
const cat = (...parts) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };

// Minimal CBOR encoder: unsigned/negative ints, byte strings, text, maps.
function cbor(v) {
  const head = (major, n) => n < 24 ? [major << 5 | n] : n < 256 ? [major << 5 | 24, n] : [major << 5 | 25, n >> 8, n & 255];
  if (typeof v === 'number') return new Uint8Array(v >= 0 ? head(0, v) : head(1, -1 - v));
  if (v instanceof Uint8Array) return cat(new Uint8Array(head(2, v.length)), v);
  if (typeof v === 'string') { const t = new TextEncoder().encode(v); return cat(new Uint8Array(head(3, t.length)), t); }
  const entries = v instanceof Map ? [...v] : Object.entries(v);
  return cat(new Uint8Array(head(5, entries.length)), ...entries.flatMap(([k, x]) => [cbor(k), cbor(x)]));
}
// WebCrypto gives r||s; WebAuthn wants DER.
function der(sig) {
  const int = (b) => { let i = 0; while (i < b.length - 1 && b[i] === 0) i++; b = b.slice(i); return b[0] & 0x80 ? cat(new Uint8Array([0]), b) : b; };
  const r = int(sig.slice(0, 32)), s = int(sig.slice(32));
  return cat(new Uint8Array([0x30, r.length + s.length + 4, 2, r.length]), r, new Uint8Array([2, s.length]), s);
}

export async function makeDevice({ origin: ORIGIN = 'https://crossmin.app', rpId: RP_ID = 'crossmin.app' } = {}) {
  const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign']);
  const raw = new Uint8Array(await crypto.subtle.exportKey('raw', keys.publicKey));
  const credId = crypto.getRandomValues(new Uint8Array(16));
  const rpHash = await sha(new TextEncoder().encode(RP_ID));
  let count = 0, userHandle = null;
  return {
    credId: b64u(credId),
    async create(options, { origin = ORIGIN, uv = true } = {}) {
      userHandle = options.user.id;
      const cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, raw.slice(1, 33)], [-3, raw.slice(33)]]));
      const authData = cat(rpHash, new Uint8Array([0x01 | (uv ? 0x04 : 0) | 0x40]), u32(count), new Uint8Array(16), new Uint8Array([0, credId.length]), credId, cose);
      const clientData = new TextEncoder().encode(JSON.stringify({ type: 'webauthn.create', challenge: options.challenge, origin, crossOrigin: false }));
      return {
        id: b64u(credId), rawId: b64u(credId), type: 'public-key', clientExtensionResults: {}, authenticatorAttachment: 'platform',
        response: { clientDataJSON: b64u(clientData), attestationObject: b64u(cbor({ fmt: 'none', attStmt: {}, authData })), transports: ['internal'] },
      };
    },
    async get(options, { origin = ORIGIN, tamper = false } = {}) {
      count++;
      const authData = cat(rpHash, new Uint8Array([0x01 | 0x04]), u32(count));
      const clientData = new TextEncoder().encode(JSON.stringify({ type: 'webauthn.get', challenge: options.challenge, origin, crossOrigin: false }));
      const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.privateKey, cat(authData, await sha(clientData))));
      if (tamper) sig[10] ^= 1;
      return {
        id: b64u(credId), rawId: b64u(credId), type: 'public-key', clientExtensionResults: {}, authenticatorAttachment: 'platform',
        response: { clientDataJSON: b64u(clientData), authenticatorData: b64u(authData), signature: b64u(der(sig)), userHandle },
      };
    },
  };
}

