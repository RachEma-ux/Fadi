import { describe, expect, it } from "vitest";
import { imageSansTraces } from "./image-sans-traces.js";
import { modeleVide, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { cleImageTexture, poserTextureDeposee, type TextureMatiere } from "./textures.js";
import { appliquerDeltaPlanche, differencePlanche, estDeltaPlanche } from "./delta.js";

// Images fabriquées pour l'essai (24 × 16 px, moitié bleue, moitié rouge), sans aucune prise de vue réelle : orientation
// Exif 6, date, appareil et position inventés (1° 2′ 3″ N, 4° 5′ 6″ E), commentaire ; le JPEG est suivi d'octets cachés.
const JPEG = "/9j/4AAQSkZJRgABAQAAAQABAAD/4QDORXhpZgAATU0AKgAAAAgABAEPAAIAAAAOAAAAPgESAAMAAAABAAYAAAEyAAIAAAAUAAAATIglAAQAAAABAAAAYAAAAABBcHBhcmVpbEVzc2FpADIwMjA6MDE6MDIgMDM6MDQ6MDUAAAQAAQACAAAAAk4AAAAAAgAFAAAAAwAAAJYAAwACAAAAAkUAAAAABAAFAAAAAwAAAK4AAAAAAAAAAQAAAAEAAAACAAAAAQAAAAMAAAABAAAABAAAAAEAAAAFAAAAAQAAAAYAAAAB//4AE2NvbW1lbnRhaXJlLWVzc2Fp/9sAQwANCQoLCggNCwoLDg4NDxMgFRMSEhMnHB4XIC4pMTAuKS0sMzpKPjM2RjcsLUBXQUZMTlJTUjI+WmFaUGBKUVJP/9sAQwEODg4TERMmFRUmTzUtNU9PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09PT09P/8IAEQgAEAAYAwEiAAIRAQMRAf/EABcAAQEBAQAAAAAAAAAAAAAAAAACAQX/xAAWAQEBAQAAAAAAAAAAAAAAAAAFAAT/2gAMAwEAAhADEAAAAefU1ttBS/8A/8QAFhABAQEAAAAAAAAAAAAAAAAAARAA/9oACAEBAAEFAsUn/8QAFxEAAwEAAAAAAAAAAAAAAAAAAQQQM//aAAgBAwEBPwFbUT//xAAXEQADAQAAAAAAAAAAAAAAAAABBBAz/9oACAECAQE/AWczP//EABQQAQAAAAAAAAAAAAAAAAAAACD/2gAIAQEABj8CX//EABQQAQAAAAAAAAAAAAAAAAAAACD/2gAIAQEAAT8hR//aAAwDAQACAAMAAAAQA+//xAAWEQEBAQAAAAAAAAAAAAAAAACxARD/2gAIAQMBAT8QaXP/xAAWEQEBAQAAAAAAAAAAAAAAAACxARD/2gAIAQIBAT8QEzP/xAAWEAEBAQAAAAAAAAAAAAAAAAAQQQD/2gAIAQEAAT8Q1tn/2XZpZGVvLWNhY2hlZS1lc3NhaQ==";
const PNG = "iVBORw0KGgoAAAANSUhEUgAAABgAAAAQCAIAAACDRijCAAAAGXRFWHRDb21tZW50AGNvbW1lbnRhaXJlLWVzc2Fpz8PtkAAAAB9pVFh0WE1MOmNvbS5hZG9iZS54bXAAAAAAAHhtcC1lc3NhacTpIq8AAADGZVhJZk1NACoAAAAIAAQBDwACAAAADgAAAD4BEgADAAAAAQAGAAABMgACAAAAFAAAAEyIJQAEAAAAAQAAAGAAAAAAQXBwYXJlaWxFc3NhaQAyMDIwOjAxOjAyIDAzOjA0OjA1AAAEAAEAAgAAAAJOAAAAAAIABQAAAAMAAACWAAMAAgAAAAJFAAAAAAQABQAAAAMAAACuAAAAAAAAAAEAAAABAAAAAgAAAAEAAAADAAAAAQAAAAQAAAABAAAABQAAAAEAAAAGAAAAASA3h3gAAAAjSURBVHicY9RwO8FACCx4lEBQDRNBFUSCUYNGDRo1aKQaBAAhigM40sNitwAAAABJRU5ErkJggg==";
const lire = (b64: string) => new Uint8Array(Buffer.from(b64, "base64"));
const contient = (o: Uint8Array, mot: string) => Buffer.from(o).includes(Buffer.from(mot, "latin1"));

describe("imageSansTraces (F12, O71)", () => {
  it("retire d'un JPEG la position, la date, l'appareil, le commentaire et ce qui suit l'image ; rend l'orientation", () => {
    const avant = lire(JPEG);
    for (const mot of ["Exif", "AppareilEssai", "2020:01:02", "commentaire-essai", "video-cachee-essai"]) expect(contient(avant, mot), mot).toBe(true);
    const r = imageSansTraces(avant)!;
    expect(r).toMatchObject({ type: "image/jpeg", largeurPx: 24, hauteurPx: 16, orientation: 6 });
    for (const mot of ["Exif", "AppareilEssai", "2020:01:02", "commentaire-essai", "video-cachee-essai"]) expect(contient(r.octets, mot), mot).toBe(false);
    expect([...r.octets.slice(-2)]).toEqual([0xff, 0xd9]);
    // Une seconde passe ne change plus rien : même empreinte pour la même image.
    expect(imageSansTraces(r.octets)).toEqual({ ...r, orientation: 1 });
  });
  it("retire d'un PNG l'Exif, les textes et le XMP, garde les pixels", () => {
    const avant = lire(PNG);
    const r = imageSansTraces(avant)!;
    expect(r).toMatchObject({ type: "image/png", largeurPx: 24, hauteurPx: 16, orientation: 6 });
    for (const mot of ["eXIf", "tEXt", "iTXt", "AppareilEssai", "2020:01:02", "commentaire-essai", "xmp-essai"]) {
      expect(contient(avant, mot), mot).toBe(true);
      expect(contient(r.octets, mot), mot).toBe(false);
    }
    expect(contient(r.octets, "IDAT") && contient(r.octets, "IEND")).toBe(true);
  });
  it("garde le profil de couleur, retire un bloc inconnu", () => {
    const o = lire(JPEG);
    const seg = (m: number, texte: string) => Uint8Array.of(0xff, m, 0, texte.length + 2, ...Buffer.from(texte, "latin1"));
    const avec = Uint8Array.of(...o.slice(0, 2), ...seg(0xe2, "ICC_PROFILE\0profil"), ...seg(0xe2, "MPF\0autre-image"), ...seg(0xeb, "bloc-inconnu"), ...o.slice(2));
    const r = imageSansTraces(avec)!;
    expect(contient(r.octets, "ICC_PROFILE\0profil")).toBe(true);
    expect(contient(r.octets, "autre-image") || contient(r.octets, "bloc-inconnu")).toBe(false);
  });
  it("refuse une image coupée ou un autre fichier", () => {
    const j = lire(JPEG);
    expect(imageSansTraces(j.slice(0, j.length - 60))).toBeNull();
    expect(imageSansTraces(lire(PNG).slice(0, 60))).toBeNull();
    expect(imageSansTraces(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("poserTextureDeposee (F12, O71)", () => {
  const tx = (c: string): TextureMatiere => ({ empreinte: c.repeat(64), largeur: 1.2, hauteur: 0.6, licence: "Photo personnelle", largeurPx: 24, hauteurPx: 12, type: "image/jpeg" });
  const IMG = "data:image/jpeg;base64,AAAA";
  const depart = (plus: object = {}): Modele =>
    modifierAnnotations(modeleVide(), (a) => {
      a.materiaux["m1"] = { id: "m1", nom: "Mur", couleur: "#aa8866", ...plus };
    }).modele;
  it("pose l'image et sa taille ; remplacer retire l'ancienne image et ce qui ne valait que pour elle", () => {
    const m1 = poserTextureDeposee(depart({ bibliotheque: { id: "brique", version: 1 }, source: "Fiche ancienne" }), "m1", tx("a"), IMG, "Chantier témoin")!;
    expect(m1.annotations!.materiaux["m1"]).toEqual({ id: "m1", nom: "Mur", couleur: "#aa8866", texture: tx("a"), source: "Chantier témoin" });
    const m2 = poserTextureDeposee(m1, "m1", tx("b"), IMG, "")!;
    expect(Object.keys(m2.annotations!.textures!)).toEqual([cleImageTexture("b".repeat(64))]);
    expect(m2.annotations!.materiaux["m1"]!.source).toBeUndefined();
    const d = differencePlanche(m1, m2)!;
    expect(estDeltaPlanche(d)).toBe(true);
    expect(appliquerDeltaPlanche(m1, d)).toEqual(m2);
  });
  it("sans copie, la texture est posée seule ; la source d'une épaisseur déclarée n'est pas perdue", () => {
    const m = poserTextureDeposee(depart({ epaisseur: 0.02, source: "Fiche du fabricant" }), "m1", tx("a"), null, " ")!;
    expect(m.annotations!.textures ?? {}).toEqual({});
    expect(m.annotations!.materiaux["m1"]).toMatchObject({ source: "Fiche du fabricant", epaisseur: 0.02, texture: tx("a") });
  });
  it("refuse une matière absente, une licence vide ou une image mal formée", () => {
    expect(poserTextureDeposee(depart(), "m2", tx("a"), IMG, "")).toBeNull();
    expect(poserTextureDeposee(depart(), "m1", { ...tx("a"), licence: " " }, IMG, "")).toBeNull();
    expect(poserTextureDeposee(depart(), "m1", tx("a"), "data:text/html;base64,AAAA", "")).toBeNull();
  });
});
