/** Empreinte SHA-256 écrite en TypeScript : toujours le résultat du hachage de Node, aux bornes de bloc et au-delà. */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { encoderUtf8, sha256Hex } from "./empreinte.js";

const node = (x: string | Uint8Array): string => createHash("sha256").update(typeof x === "string" ? Buffer.from(encoderUtf8(x)) : x).digest("hex");

/** Générateur déterministe (pas de hasard entre deux passages). */
function suite(graine: number): () => number {
  let s = graine >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 0x100000000);
}

function texte(n: number, r: () => number): string {
  let t = "";
  for (let i = 0; i < n; i++) {
    const x = r();
    // ASCII, deux et trois octets, substituts (appariés ou isolés), plan astral.
    t += x < 0.6 ? String.fromCharCode(32 + Math.floor(r() * 95)) : x < 0.75 ? String.fromCharCode(0x80 + Math.floor(r() * 0x780)) : x < 0.85 ? String.fromCharCode(0xd800 + Math.floor(r() * 0x800)) : x < 0.95 ? String.fromCharCode(0x800 + Math.floor(r() * 0xd000)) : String.fromCodePoint(0x10000 + Math.floor(r() * 0xfffff));
  }
  return t;
}

describe("empreinte SHA-256", () => {
  it("vecteurs connus (FIPS 180-4)", () => {
    expect(sha256Hex("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
    expect(sha256Hex("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    expect(sha256Hex("abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq")).toBe("248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1");
  });

  it("octets aux bornes de bloc (0 à 130 octets, dont 55, 56, 63, 64) : comme Node", () => {
    const r = suite(7);
    for (let n = 0; n <= 130; n++) {
      const o = new Uint8Array(n).map(() => Math.floor(r() * 256));
      expect(sha256Hex(o), `${n} octets`).toBe(node(o));
    }
    for (const n of [55, 56, 63, 64, 119, 120, 127, 128]) expect(sha256Hex(new Uint8Array(n).fill(0xff)), `${n} × 0xff`).toBe(node(new Uint8Array(n).fill(0xff)));
  });

  it("textes UTF-8 (substituts isolés → U+FFFD) : mêmes octets que Node, même empreinte", () => {
    const r = suite(11);
    for (let k = 0; k < 400; k++) {
      const t = texte(k % 90, r);
      expect(Buffer.from(encoderUtf8(t)).equals(Buffer.from(t, "utf8")), `texte ${k}`).toBe(true);
      expect(sha256Hex(t), `texte ${k}`).toBe(node(t));
    }
  });

  it("gros texte (≈ 3 Mo, la taille d'un dessin comme P.118 bis) : comme Node", () => {
    const t = texte(1_500_000, suite(13));
    expect(sha256Hex(t)).toBe(node(t));
  });
});
