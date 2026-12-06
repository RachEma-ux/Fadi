import { describe, expect, it } from "vitest";
import { apercuConge3D, appliquerConge3D } from "./conges-3d.js";
import { ajouterRectangle, baliserEntites, contexte, estSolide, grouper, modeleVide, peindreFaces, pousserTirer, rattacherOccurrencesNiveau, volume } from "./geometrie-libre.js";
import { ajouterNiveau } from "./niveaux.js";
import { v3 as v } from "./vecteur.js";

const conge = { genre: "conge" as const, rayon: 0.15, segments: 8, d1: 0, d2: 0 };
const idsFaces = (m: ReturnType<typeof modeleVide>) => Object.keys(contexte(m).faces);

describe("F02.R/F03.R : contre-épreuves du congé natif", () => {
  it("F02.R : une face trouée conserve son ouverture après traitement d'une arête extérieure", () => {
    let m = ajouterRectangle(modeleVide(), v(0, 0, 0), v(5, 0, 0), v(0, 4, 0)).modele;
    m = ajouterRectangle(m, v(1, 1, 0), v(2, 0, 0), v(0, 2, 0)).modele;
    const anneau = Object.values(contexte(m).faces).find((f) => f.trous.length === 1);
    expect(anneau).toBeDefined();
    m = pousserTirer(m, anneau!.id, 1).modele;
    // La face centrale est une face indépendante issue du deuxième rectangle, pas le capuchon de l'anneau.
    const c = contexte(m);
    const e = Object.values(c.aretes).find((e) => [e.a, e.b].every((id) => {
      const p = c.sommets[id]!.position;
      return p.y === 0 && p.z === 1;
    }));
    expect(e).toBeDefined();
    const avant = JSON.stringify(m);
    const a = apercuConge3D(m, [e!.id], conge);
    expect(a.ok && a.aretes[0]?.faceTrouee).toBe(true);
    const r = appliquerConge3D(m, [e!.id], conge);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(r.erreur);
    expect(JSON.stringify(m)).toBe(avant);
    const t = contexte(r.modele);
    const toit = Object.values(t.faces).find((f) => f.trous.length === 1 && f.exterieur.every((id) => t.sommets[id]?.position.z === 1));
    expect(toit).toBeDefined();
    expect(toit?.trous[0]?.map((id) => t.sommets[id]!.position).map((p) => [p.x, p.y]).sort()).toEqual([[1, 1], [1, 3], [3, 1], [3, 3]]);
  });

  it("F02.R : le congé préserve le niveau et les attributs des faces d’origine", () => {
    const n = ajouterNiveau(modeleVide(), { nom: "RDC témoin", altitude: 0, hauteur: 3 });
    if (!n.ok) throw new Error(JSON.stringify(n));
    let m = ajouterRectangle(n.modele, v(0, 0, 0), v(3, 0, 0), v(0, 2, 0)).modele;
    m = pousserTirer(m, idsFaces(m)[0]!, 1).modele;
    m = peindreFaces(m, idsFaces(m), "bois").modele;
    const c = contexte(m);
    const g = grouper(m, [...idsFaces(m), ...Object.keys(c.aretes)]);
    m = rattacherOccurrencesNiveau(g.modele, [g.occurrence], n.id).modele;
    m = baliserEntites(m, Object.keys(contexte(m, g.occurrence).faces), "temoin", { dans: g.occurrence }).modele;
    const c0 = contexte(m, g.occurrence);
    const e = Object.values(c0.aretes).find((e) => [e.a, e.b].every((id) => {
      const p = c0.sommets[id]!.position;
      return p.y === 0 && p.z === 1;
    }));
    expect(e).toBeDefined();
    expect(Object.values(c0.faces).map((f) => f.balise)).toEqual(Array(6).fill("temoin"));
    const r = appliquerConge3D(m, [e!.id], conge, g.occurrence);
    expect(r.ok).toBe(true);
    if (!r.ok) throw new Error(r.erreur);
    const c1 = contexte(r.modele, g.occurrence);
    expect(estSolide(r.modele, g.occurrence)).toBe(true);
    expect(volume(r.modele, g.occurrence)).toBeLessThan(6);
    expect(Object.values(c1.aretes).filter((a) => a.adoucie)).toHaveLength(9);
    const faces = Object.values(c1.faces);
    expect(faces).toHaveLength(14);
    expect(faces.every((f) => f.materiauRecto === "bois")).toBe(true);
    expect(faces.filter((f) => f.balise === "temoin")).toHaveLength(14);
    expect(r.modele.racine.occurrences[g.occurrence]?.niveau).toBe(n.id);
  });

});
