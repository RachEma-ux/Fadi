/**
 * Cas 4, lot C1, étape 4a (D4-F5-053) : dalle reprise de l'Atelier. Contour, trémies, épaisseur vers le bas depuis le
 * niveau brut, surface, rattachement au niveau, lecture par la hauteur libre, modification, document.
 */
import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche, estDeltaPlanche } from "./delta.js";
import { aireSignee, dalleIntacte, estDalle, modifierDalle, nettoyerContour, oublierDalle, poserDalle, surfaceDalle } from "./dalles.js";
import { boiteOccurrence, modeleVide, pousserTirer, contexte, type Modele } from "./geometrie-libre.js";
import { epaisseurDalle } from "./locaux.js";
import { ajouterNiveau } from "./niveaux.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const rect = (x: number, y: number, l: number, p: number, z = 0) => [v3(x, y, z), v3(x + l, y, z), v3(x + l, y + p, z), v3(x, y + p, z)];
const P = { epaisseur: 0.22, usage: "plancher" as const, decalage: 0 };

function deuxNiveaux(): { m: Modele; rdc: string; r1: string } {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "RDC", altitude: 0, hauteur: 2.9 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "R+1", altitude: 2.9, hauteur: 2.9 }));
  return { m: b.modele, rdc: a.id, r1: b.id };
}

describe("dalles", () => {
  it("pose une dalle rattachée au niveau : dessus au niveau brut, épaisseur vers le bas, trémie, surface", () => {
    const { m, r1 } = deuxNiveaux();
    const n = m.annotations!.niveaux![r1]!;
    const r = ok(poserDalle(m, rect(0, 0, 8, 6), [rect(2, 2, 1.8, 1.2)], P, n));
    const d = r.modele.annotations!.dalles![r.id]!;
    expect(r.id.startsWith("s")).toBe(true);
    expect(surfaceDalle(d)).toBeCloseTo(48 - 2.16, 9);
    expect(d.contour.every((p) => p.z === 2.9)).toBe(true);
    expect(r.modele.racine.occurrences[d.occurrence]!.niveau).toBe(r1);
    const b = boiteOccurrence(r.modele, d.occurrence)!;
    expect(b.max.z).toBeCloseTo(2.9, 9);
    expect(b.min.z).toBeCloseTo(2.68, 9);
    // La hauteur libre lit la dalle : au droit de la plaque, épaisseur ; dans la trémie, rien.
    expect(epaisseurDalle(r.modele, n, { x: 1, y: 1 })).toBeCloseTo(0.22, 9);
    expect(epaisseurDalle(r.modele, n, { x: 2.9, y: 2.6 })).toBeNull();
    expect(dalleIntacte(r.modele, d)).toBe(true);
  });

  it("décalage du dessus, dalle sans niveau, usage non renseigné", () => {
    const r = ok(poserDalle(modeleVide(), rect(0, 0, 4, 3, 1.5), [], { epaisseur: 0.3, usage: null, decalage: -0.05 }, null));
    const d = r.modele.annotations!.dalles![r.id]!;
    expect(d.usage).toBeNull();
    const b = boiteOccurrence(r.modele, d.occurrence)!;
    expect(b.max.z).toBeCloseTo(1.45, 9);
    expect(b.min.z).toBeCloseTo(1.15, 9);
  });

  it("refus nommés : contour ouvert ou croisé, trémie hors du contour ou croisée, épaisseur nulle", () => {
    const m = modeleVide();
    expect(poserDalle(m, [v3(0, 0, 0), v3(1, 0, 0)], [], P, null)).toEqual({ ok: false, erreur: "contour" });
    expect(poserDalle(m, [v3(0, 0, 0), v3(2, 2, 0), v3(2, 0, 0), v3(0, 2, 0)], [], P, null)).toEqual({ ok: false, erreur: "contour" });
    expect(poserDalle(m, rect(0, 0, 4, 4), [rect(3, 3, 2, 2)], P, null)).toEqual({ ok: false, erreur: "tremie" });
    expect(poserDalle(m, rect(0, 0, 4, 4), [rect(1, 1, 1, 1), rect(1.5, 1.5, 1, 1)], P, null)).toEqual({ ok: false, erreur: "tremie" });
    expect(poserDalle(m, rect(0, 0, 4, 4), [], { ...P, epaisseur: 0 }, null)).toEqual({ ok: false, erreur: "epaisseur" });
  });

  it("modifie l'épaisseur et les trémies sous le même identifiant ; une dalle modifiée à la main est refusée", () => {
    const { m, r1 } = deuxNiveaux();
    const r = ok(poserDalle(m, rect(0, 0, 6, 5), [], P, m.annotations!.niveaux![r1]!));
    const e = ok(modifierDalle(r.modele, r.id, { epaisseur: 0.25, tremies: [rect(1, 1, 1, 1)] }));
    const d = e.modele.annotations!.dalles![r.id]!;
    expect(Object.keys(e.modele.annotations!.dalles!)).toEqual([r.id]);
    expect(d.epaisseur).toBe(0.25);
    expect(surfaceDalle(d)).toBeCloseTo(29, 9);
    expect(e.modele.racine.occurrences[d.occurrence]!.niveau).toBe(r1);
    expect(boiteOccurrence(e.modele, d.occurrence)!.min.z).toBeCloseTo(2.65, 9);
    // Modifiée à la main : face du dessous poussée.
    const dessous = Object.values(contexte(e.modele, d.occurrence).faces).find((f) => f.normale.z < -0.9)!;
    const main = pousserTirer(e.modele, dessous.id, 0.1, { dans: d.occurrence }).modele;
    expect(modifierDalle(main, r.id, { epaisseur: 0.3 })).toEqual({ ok: false, erreur: "construction" });
    expect(oublierDalle(main, r.id).annotations?.dalles).toBeUndefined();
  });

  it("une modification garde le nom et les attributs du groupe de la dalle", () => {
    const r = ok(poserDalle(modeleVide(), rect(0, 0, 4, 3), [], P, null));
    const occ = r.modele.annotations!.dalles![r.id]!.occurrence;
    const nomme: Modele = { ...r.modele, racine: { ...r.modele.racine, occurrences: { ...r.modele.racine.occurrences, [occ]: { ...r.modele.racine.occurrences[occ]!, nom: "Plancher R+1" } } } };
    const e = ok(modifierDalle(nomme, r.id, { epaisseur: 0.3 }));
    const d = e.modele.annotations!.dalles![r.id]!;
    expect(e.modele.racine.occurrences[d.occurrence]!.nom).toBe("Plancher R+1");
    expect(dalleIntacte(e.modele, d)).toBe(true);
  });

  it("document : la dalle passe par un delta, une dalle forgée est refusée", () => {
    const r = ok(poserDalle(modeleVide(), rect(0, 0, 3, 3), [], P, null));
    const delta = differencePlanche(modeleVide(), r.modele)!;
    expect(estDeltaPlanche(delta)).toBe(true);
    expect(appliquerDeltaPlanche(modeleVide(), delta)?.annotations?.dalles?.[r.id]).toEqual(r.modele.annotations!.dalles![r.id]);
    const d = r.modele.annotations!.dalles![r.id]!;
    expect(estDalle(r.id, d)).toBe(true);
    expect(estDalle(r.id, { ...d, epaisseur: -1 })).toBe(false);
    expect(estDalle(r.id, { ...d, usage: "toit" })).toBe(false);
    expect(estDalle("autre", d)).toBe(false);
  });

  it("géométrie pure : aire signée et contour nettoyé (point répété, fermeture)", () => {
    expect(aireSignee(rect(0, 0, 2, 3))).toBe(6);
    expect(nettoyerContour([...rect(0, 0, 2, 3), v3(0, 0, 0)])).toHaveLength(4);
    expect(nettoyerContour([v3(0, 0, 0), v3(0, 0, 0), v3(1, 0, 0), v3(1, 1, 0)])).toHaveLength(3);
  });
});
