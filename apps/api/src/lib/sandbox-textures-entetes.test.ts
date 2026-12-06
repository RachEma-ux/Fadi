/** Lecture des en-têtes d'image et de dérivé (F12, lot 5c, repris de #699) : pur, sans base. */
import { describe, expect, it } from "vitest";
import { lireEnteteDerive, lireEnteteImage, nomValide } from "./sandbox-textures-entetes.js";

function png(largeur: number, hauteur: number): Buffer {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "latin1");
  b.writeUInt32BE(largeur, 16);
  b.writeUInt32BE(hauteur, 20);
  return b;
}

function jpeg(largeur: number, hauteur: number): Buffer {
  // SOI, APP0 (longueur 16), SOF0 (longueur 17).
  const app0 = Buffer.concat([Buffer.from([0xff, 0xe0, 0x00, 0x10]), Buffer.alloc(14)]);
  const sof = Buffer.alloc(19);
  sof[0] = 0xff;
  sof[1] = 0xc0;
  sof.writeUInt16BE(17, 2);
  sof[4] = 8;
  sof.writeUInt16BE(hauteur, 5);
  sof.writeUInt16BE(largeur, 7);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof]);
}

function webpVp8x(largeur: number, hauteur: number): Buffer {
  const b = Buffer.alloc(30);
  b.write("RIFF", 0, "latin1");
  b.writeUInt32LE(22, 4);
  b.write("WEBP", 8, "latin1");
  b.write("VP8X", 12, "latin1");
  b.writeUInt32LE(10, 16);
  b.writeUIntLE(largeur - 1, 24, 3);
  b.writeUIntLE(hauteur - 1, 27, 3);
  return b;
}

function webpVp8l(largeur: number, hauteur: number): Buffer {
  const b = Buffer.alloc(30);
  b.write("RIFF", 0, "latin1");
  b.write("WEBP", 8, "latin1");
  b.write("VP8L", 12, "latin1");
  b[20] = 0x2f;
  const w = largeur - 1;
  const h = hauteur - 1;
  const bits = w | (h << 14);
  b.writeUInt32LE(bits >>> 0, 21);
  return b;
}

function ktx2(largeur: number, hauteur: number): Buffer {
  const b = Buffer.alloc(80);
  Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32LE(largeur, 20);
  b.writeUInt32LE(hauteur, 24);
  return b;
}

describe("lireEnteteImage : type et pixels d'après les octets", () => {
  it("PNG", () => expect(lireEnteteImage(png(4096, 2048))).toEqual({ mime: "image/png", largeur: 4096, hauteur: 2048 }));
  it("JPEG (premier début de trame après les segments APP)", () => expect(lireEnteteImage(jpeg(6000, 4000))).toEqual({ mime: "image/jpeg", largeur: 6000, hauteur: 4000 }));
  it("WebP étendu", () => expect(lireEnteteImage(webpVp8x(2048, 1365))).toEqual({ mime: "image/webp", largeur: 2048, hauteur: 1365 }));
  it("WebP sans perte", () => expect(lireEnteteImage(webpVp8l(1000, 3000))).toEqual({ mime: "image/webp", largeur: 1000, hauteur: 3000 }));
  it("refuse ce qui n'est pas une image reconnue", () => {
    expect(lireEnteteImage(Buffer.from("GIF89a……"))).toBeNull();
    expect(lireEnteteImage(Buffer.from([0xff, 0xd8, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]))).toBeNull();
    expect(lireEnteteImage(Buffer.alloc(0))).toBeNull();
  });
});

describe("lireEnteteDerive : WebP ou KTX2", () => {
  it("KTX2", () => expect(lireEnteteDerive(ktx2(1024, 512))).toEqual({ format: "ktx2", largeur: 1024, hauteur: 512 }));
  it("WebP", () => expect(lireEnteteDerive(webpVp8x(256, 128))).toEqual({ format: "webp", largeur: 256, hauteur: 128 }));
  it("un PNG n'est pas un dérivé", () => expect(lireEnteteDerive(png(256, 128))).toBeNull());
});

describe("nomValide", () => {
  it("sans chemin, 1 à 120 caractères", () => {
    expect(nomValide("brique-rouge.jpg")).toBe(true);
    expect(nomValide("../x.jpg")).toBe(false);
    expect(nomValide("")).toBe(false);
    expect(nomValide("a".repeat(121))).toBe(false);
  });
});
