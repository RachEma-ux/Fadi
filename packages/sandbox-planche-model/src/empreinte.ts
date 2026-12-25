/**
 * Empreinte SHA-256 (FIPS 180-4) écrite en TypeScript, synchrone et identique au serveur et au navigateur (cas 2 du
 * catalogue, lot 6 : fichier natif de la Planche contrôlé par son empreinte). Reprise du hachage pur de GeoData : un
 * paquet n'importe jamais l'autre (indépendance des modules).
 */

const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

/** Encodage UTF-8 d'une chaîne JavaScript (paires de substitution comprises ; substitut isolé → U+FFFD). */
export function encoderUtf8(texte: string): Uint8Array {
  // Au plus 3 octets par unité UTF-16 (une paire de substitution, 2 unités, donne 4 octets) : écrit sur place, sans liste.
  const octets = new Uint8Array(texte.length * 3);
  let n = 0;
  for (let i = 0; i < texte.length; i++) {
    let c = texte.charCodeAt(i);
    if (c < 0x80) { octets[n++] = c; continue; }
    if (c >= 0xd800 && c <= 0xdbff && i + 1 < texte.length) {
      const d = texte.charCodeAt(i + 1);
      if (d >= 0xdc00 && d <= 0xdfff) { c = 0x10000 + ((c - 0xd800) << 10) + (d - 0xdc00); i++; }
      else c = 0xfffd;
    } else if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
    if (c < 0x800) { octets[n++] = 0xc0 | (c >> 6); octets[n++] = 0x80 | (c & 63); }
    else if (c < 0x10000) { octets[n++] = 0xe0 | (c >> 12); octets[n++] = 0x80 | ((c >> 6) & 63); octets[n++] = 0x80 | (c & 63); }
    else { octets[n++] = 0xf0 | (c >> 18); octets[n++] = 0x80 | ((c >> 12) & 63); octets[n++] = 0x80 | ((c >> 6) & 63); octets[n++] = 0x80 | (c & 63); }
  }
  return octets.slice(0, n);
}

const KK = Int32Array.from(K);

/** Empreinte SHA-256 en hexadécimal minuscule d'une chaîne (encodée en UTF-8) ou d'octets. */
export function sha256Hex(entree: string | Uint8Array): string {
  const donnees = typeof entree === "string" ? encoderUtf8(entree) : entree;
  const longueurBits = donnees.length * 8;
  const total = Math.ceil((donnees.length + 9) / 64) * 64;
  const m = new Uint8Array(total);
  m.set(donnees);
  m[donnees.length] = 0x80;
  // Longueur en bits sur 64 bits gros-boutiste (les 32 bits hauts couvrent les messages > 512 Mo).
  const haut = Math.floor(longueurBits / 0x100000000), bas = longueurBits >>> 0;
  for (let i = 0; i < 4; i++) {
    m[total - 8 + i] = (haut >>> (24 - 8 * i)) & 0xff;
    m[total - 4 + i] = (bas >>> (24 - 8 * i)) & 0xff;
  }
  // Mêmes opérations que FIPS 180-4, sur des entiers 32 bits (`| 0`) : les additions modulo 2^32 donnent les mêmes bits.
  let h0 = 0x6a09e667 | 0, h1 = 0xbb67ae85 | 0, h2 = 0x3c6ef372 | 0, h3 = 0xa54ff53a | 0;
  let h4 = 0x510e527f | 0, h5 = 0x9b05688c | 0, h6 = 0x1f83d9ab | 0, h7 = 0x5be0cd19 | 0;
  const w = new Int32Array(64);
  for (let bloc = 0; bloc < total; bloc += 64) {
    for (let t = 0; t < 16; t++) {
      const j = bloc + 4 * t;
      w[t] = (m[j]! << 24) | (m[j + 1]! << 16) | (m[j + 2]! << 8) | m[j + 3]!;
    }
    for (let t = 16; t < 64; t++) {
      const x = w[t - 15]!, y = w[t - 2]!;
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[t] = (w[t - 16]! + s0 + w[t - 7]! + s1) | 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, hh = h7;
    for (let t = 0; t < 64; t++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (hh + S1 + ch + KK[t]! + w[t]!) | 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) | 0;
      hh = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0;
    h4 = (h4 + e) | 0; h5 = (h5 + f) | 0; h6 = (h6 + g) | 0; h7 = (h7 + hh) | 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((x) => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

