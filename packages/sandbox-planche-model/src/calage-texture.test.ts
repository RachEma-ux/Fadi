import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ajouterRectangle, ajouterSegment, contexte, copier, modeleVide, positionsFace, pousserTirer, type Modele } from "./geometrie-libre.js";
import { differencePlanche, estDeltaPlanche } from "./delta.js";
import { geometrieVisible } from "./inference.js";
import {
  calageBoite,
  calageCylindre,
  calageDepuisReglages,
  calageFilDuBois,
  calerFaces,
  coordonneesCalees,
  copierCalage,
  estCalageTexture,
  filDuBois,
  lireMesuresCalage,
  projeterGroupe,
  reglagesCalage,
  type CalageMotif,
  type CalageTexture,
} from "./calage-texture.js";
import { coordonneesTexture } from "./textures.js";
import { v3, type Vec3 } from "./vecteur.js";

// Taille de motif d'essai (les tailles réelles viennent du fichier sourcé de la bibliothèque).
const T = { largeur: 1.2, hauteur: 0.2 };
const proche = (a: readonly number[], b: readonly number[], p = 9) => {
  expect(a.length).toBe(b.length);
  a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, p));
};

function plateau(l: number, h: number, premiereCourte = true): { m: Modele; face: string } {
  // Premier côté court : le plaquage par défaut suit l'arête courte, le fil du bois doit suivre la longue.
  const m = premiereCourte ? ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(0, h, 0), v3(l, 0, 0)).modele : ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(l, 0, 0), v3(0, h, 0)).modele;
  return { m, face: Object.keys(m.racine.faces)[0]! };
}
const ext = (m: Modele, f: string, dans?: string) => {
  const c = contexte(m, dans);
  return positionsFace(c, c.faces[f]!).exterieur;
};

describe("F12 lot 5b — calage plan", () => {
  it("réglages relatifs ↔ calage absolu, aller et retour ; sans réglage, le plaquage par défaut", () => {
    const { m, face } = plateau(3, 2, false);
    const e = ext(m, face);
    const n = m.racine.faces[face]!.normale;
    const k = calageDepuisReglages(e, n, T, { decalageU: 0.32, decalageV: 0, angle: -30, largeur: 1.2, hauteur: 0.2 })!;
    expect(estCalageTexture(k)).toBe(true);
    expect(k.largeur).toBeUndefined();
    const r = reglagesCalage(e, n, T, k)!;
    expect(r.decalageU).toBeCloseTo(0.32, 9);
    expect(r.decalageV).toBeCloseTo(0, 9);
    expect(r.angle).toBeCloseTo(-30, 6);
    const zero = calageDepuisReglages(e, n, T, { decalageU: 0, decalageV: 0, angle: 0, largeur: 1.2, hauteur: 0.2 })!;
    proche(coordonneesCalees(e, n, T, zero, e)!, coordonneesTexture(e, n, T, e)!);
    // Taille du motif changée : gardée par le calage.
    const grand = calageDepuisReglages(e, n, T, { decalageU: 0, decalageV: 0, angle: 0, largeur: 2.4, hauteur: 0.2 })!;
    expect(grand.largeur).toBe(2.4);
    expect(coordonneesCalees(e, n, T, grand, [v3(2.4, 0, 0)])![0]).toBeCloseTo(1, 9);
  });

  it("Mesures « décalage u;décalage v;angle » en mm et degrés", () => {
    expect(lireMesuresCalage("320;0;-30")).toEqual({ decalageU: 0.32, decalageV: 0, angle: -30 });
    expect(lireMesuresCalage("12,5 ; -40 ; 45°")).toEqual({ decalageU: 0.0125, decalageV: -0.04, angle: 45 });
    expect(lireMesuresCalage("320;0")).toBeNull();
    expect(lireMesuresCalage("a;0;0")).toBeNull();
  });

  it("Fil du bois sur un plateau rectangulaire : motif le long de l'arête la plus longue, en un pas", () => {
    const { m, face } = plateau(1.8, 0.45);
    const e = ext(m, face);
    const n = m.racine.faces[face]!.normale;
    // Motif posé en travers (90° du plaquage par défaut, quel qu'il soit), puis « Fil du bois ».
    const travers = calerFaces(m, [face], calageDepuisReglages(e, n, T, { decalageU: 0, decalageV: 0, angle: 90, largeur: 1.2, hauteur: 0.2 })!)!;
    const r = filDuBois(travers, [face])!;
    const k = r.racine.faces[face]!.calage! as CalageMotif;
    expect(Math.abs(k.axeU.x)).toBeCloseTo(1, 9);
    expect(differencePlanche(travers, r)).not.toBeNull();
    const uv = coordonneesCalees(e, n, T, k, [v3(1.8, 0, 0)])!;
    expect(Math.abs(uv[0]!)).toBeCloseTo(1.8 / 1.2, 9);
    expect(calageFilDuBois([v3(0, 0, 0), v3(0, 0, 0)], v3(0, 0, 1))).toBeNull();
  });

  it("une face coupée garde son calage ; le delta le transporte, un calage mal formé est refusé", () => {
    const { m, face } = plateau(3, 2, false);
    const k = calageDepuisReglages(ext(m, face), m.racine.faces[face]!.normale, T, { decalageU: 0.1, decalageV: 0.2, angle: 15, largeur: 1.2, hauteur: 0.2 })!;
    const c = calerFaces(m, [face], k)!;
    expect(calerFaces(c, [face], k)).toBeNull();
    const coupe = ajouterSegment(c, v3(1.5, 0, 0), v3(1.5, 2, 0)).modele;
    const faces = Object.values(coupe.racine.faces);
    expect(faces.length).toBe(2);
    expect(faces.every((f) => JSON.stringify(f.calage) === JSON.stringify(k))).toBe(true);
    const d = JSON.parse(JSON.stringify(differencePlanche(m, c)));
    expect(estDeltaPlanche(d)).toBe(true);
    d.racine.faces[face].calage.axeU = { x: 2, y: 0, z: 0 };
    expect(estDeltaPlanche(d)).toBe(false);
    expect(geometrieVisible(c).faces[0]!.calage?.origine).toEqual(k.origine);
  });
});

describe("F12 lot 5b — pipette", () => {
  it("copie le calage d'une face sur d'autres, en un pas ; les joints continuent d'une face à l'autre", () => {
    let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
    m = ajouterRectangle(m, v3(3, 0, 0), v3(0, 2, 0), v3(2, 0, 0)).modele;
    const [a, b] = Object.keys(m.racine.faces) as [string, string];
    const k = calageFilDuBois(ext(m, a), m.racine.faces[a]!.normale)!;
    m = calerFaces(m, [a], k)!;
    const r = copierCalage(m, a, [b])!;
    expect(r.racine.faces[b]!.calage).toEqual(k);
    // Même calage absolu : un point se plaque pareil sur l'une et l'autre face.
    const p = [v3(3.3, 0.7, 0)];
    proche(coordonneesCalees(ext(r, b), r.racine.faces[b]!.normale, T, k, p)!, coordonneesCalees(ext(r, a), r.racine.faces[a]!.normale, T, k, p)!);
    expect(copierCalage(r, a, [b])).toBeNull();
  });
});

describe("F12 lot 5b — projections boîte et cylindrique", () => {
  it("boîte sur un bloc : un repère commun, les joints se suivent sur l'arête commune", () => {
    let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 1, 0)).modele;
    m = pousserTirer(m, Object.keys(m.racine.faces)[0]!, 0.8).modele;
    const ids = Object.keys(m.racine.faces);
    expect(ids.length).toBe(6);
    const r = projeterGroupe(m, ids, "boite")!;
    const k = r.racine.faces[ids[0]!]!.calage!;
    expect(k.projection).toBe("boite");
    expect(ids.every((id) => JSON.stringify(r.racine.faces[id]!.calage) === JSON.stringify(k))).toBe(true);
    // Arête commune du dessus (z = 0,8) et de la face avant (y = 0) : même coordonnée u le long de x.
    const c = contexte(r);
    const dessus = ids.find((id) => Math.abs(c.faces[id]!.normale.z) > 0.9 && ext(r, id)[0]!.z > 0.5)!;
    const avant = ids.find((id) => c.faces[id]!.normale.y < -0.9)!;
    const pt = [v3(1.37, 0, 0.8)];
    const u1 = coordonneesCalees(ext(r, dessus), c.faces[dessus]!.normale, T, k, pt)!;
    const u2 = coordonneesCalees(ext(r, avant), c.faces[avant]!.normale, T, k, pt)!;
    expect(u1[0]).toBeCloseTo(u2[0]!, 9);
    expect(calageBoite([])).toBeNull();
  });

  it("cylindrique autour d'un poteau rond : le motif s'enroule à la taille du motif le long de l'arc", () => {
    const pts: Vec3[] = [];
    for (let i = 0; i < 16; i++) for (const z of [0, 3]) pts.push(v3(0.2 * Math.cos((i * Math.PI) / 8), 0.2 * Math.sin((i * Math.PI) / 8), z));
    const k = calageCylindre(pts)! as CalageTexture;
    expect(k.projection).toBe("cylindrique");
    expect(k.axe).toEqual({ x: 0, y: 0, z: 1 });
    expect(k.rayon).toBeCloseTo(0.2, 9);
    const quart = coordonneesCalees([v3(0.2, 0, 0), v3(0, 0.2, 0), v3(0, 0.2, 3)], v3(1, 1, 0), { largeur: 0.1, hauteur: 0.5 }, k, [v3(0.2, 0, 0), v3(0, 0.2, 1)])!;
    proche(quart, [0, 0, (Math.PI / 2) * 0.2 / 0.1, 2], 6);
    // Une face à cheval sur la couture garde des coordonnées continues.
    const couture = coordonneesCalees([], v3(-1, 0, 0), { largeur: 0.1, hauteur: 0.5 }, k, [v3(-0.2, 0.01, 0), v3(-0.2, -0.01, 0)])!;
    expect(Math.abs(couture[0]! - couture[2]!)).toBeLessThan(1);
  });
});

describe("F12 lot 5b — sans donnée", () => {
  it("aucune taille de motif ni angle de pose dans le code du calage", () => {
    const src = readFileSync(new URL("./calage-texture.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/(largeur|hauteur|angle|rayon):\s*-?(?!0\b)\d/);
  });
});

describe("F12 lot 5b — poignées", () => {
  it("déplacer, tourner et étirer donnent décalage, angle et taille ; les poignées suivent les réglages", async () => {
    const { glisserPoigneeCalage, poigneesCalage } = await import("./calage-texture.js");
    const e = [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0), v3(0, 3, 0)];
    const n = v3(0, 0, 1);
    const r0 = { decalageU: 0, decalageV: 0, angle: 0, largeur: 1.2, hauteur: 0.2 };
    const p0 = poigneesCalage(e, n, r0)!;
    expect(p0.deplacer).toEqual(v3(0, 0, 0));
    expect(p0.tourner.x).toBeCloseTo(1.2, 9);
    expect(p0.etirer.y).toBeCloseTo(0.2, 9);
    const r1 = glisserPoigneeCalage(e, n, r0, "deplacer", v3(0.32, 0.1, 0));
    expect(r1).toMatchObject({ decalageU: 0.32, decalageV: 0.1, angle: 0 });
    const r2 = glisserPoigneeCalage(e, n, r1, "tourner", v3(0.32 + Math.cos(Math.PI / 6), 0.1 - Math.sin(Math.PI / 6), 0));
    expect(r2.angle).toBeCloseTo(-30, 6);
    const p2 = poigneesCalage(e, n, r2)!;
    const r3 = glisserPoigneeCalage(e, n, r2, "etirer", p2.etirer);
    expect(r3.largeur).toBeCloseTo(1.2, 3);
    expect(r3.hauteur).toBeCloseTo(0.2, 3);
    const k = calageDepuisReglages(e, n, T, r2)!;
    const back = reglagesCalage(e, n, T, k)!;
    expect(back.angle).toBeCloseTo(-30, 6);
    expect(back.decalageU).toBeCloseTo(0.32, 9);
  });
});

describe("copie d'une face calée (F12, lot 5b, relecture Codex #715)", () => {
  it("Déplacer + Ctrl : la copie garde son calage, transporté avec elle (mêmes coordonnées de texture)", () => {
    let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 1, 0)).modele;
    const face = Object.keys(m.racine.faces)[0]!;
    const k: CalageTexture = { projection: "plane", origine: v3(0.3, 0.1, 0), axeU: v3(0, 1, 0), largeur: 0.5, hauteur: 0.25 };
    m = calerFaces(m, [face], k)!;
    m = copier(m, [face], v3(5, 0, 0)).modele;
    const copie = Object.values(m.racine.faces).find((f) => f.id !== face)!;
    expect(copie.calage).toBeDefined();
    expect(copie.calage!.origine).toEqual(v3(5.3, 0.1, 0));
    expect(copie.calage!.largeur).toBe(0.5);
    const uv = (id: string, d: Vec3) => {
      const f = m.racine.faces[id]!;
      const p = positionsFace(m.racine, f);
      return coordonneesCalees(p.exterieur, f.normale, T, f.calage, [v3(1 + d.x, 0.5, 0)])!;
    };
    proche(uv(copie.id, v3(5, 0, 0)), uv(face, v3(0, 0, 0)));
  });
});
