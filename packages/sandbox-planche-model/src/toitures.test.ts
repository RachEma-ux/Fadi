/**
 * Cas 4, lot C1, étape 4b (D4-F5-053) : toiture reprise de l'Atelier. Plate, monopente, deux pans ; base au niveau brut,
 * épaisseur verticale ; faîtage et surface rampante calculés ; côté d'égout ; modification ; document.
 */
import { describe, expect, it } from "vitest";
import { appliquerDeltaPlanche, differencePlanche } from "./delta.js";
import { boiteOccurrence, contexte, estSolide, modeleVide, pousserTirer, volume, type Modele } from "./geometrie-libre.js";
import { exporterIfcStructure, relireIfcStructure } from "./ifc-structure.js";
import { ajouterNiveau } from "./niveaux.js";
import { altitudeFaitage, coteLePlusLong, estToiture, modifierToiture, oublierToiture, poserToiture, surfaceRampante, toitureDeOccurrence, toitureIntacte } from "./toitures.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const rect = (l: number, p: number, z = 0) => [v3(0, 0, z), v3(l, 0, z), v3(l, p, z), v3(0, p, z)];
const tan35 = Math.tan((35 * Math.PI) / 180);

function combles(): { m: Modele; n: string } {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Combles", altitude: 8.79, hauteur: 3 }));
  return { m: a.modele, n: a.id };
}

describe("toitures", () => {
  it("toiture plate : prisme de l'épaisseur au-dessus du niveau brut, rattachée au niveau", () => {
    const { m, n } = combles();
    const r = ok(poserToiture(m, rect(10, 8), { type: "plate", pente: null, epaisseur: 0.3, decalage: 0 }, m.annotations!.niveaux![n]!));
    const t = r.modele.annotations!.toitures![r.id]!;
    expect(r.id.startsWith("t")).toBe(true);
    const b = boiteOccurrence(r.modele, t.occurrence)!;
    expect(b.min.z).toBeCloseTo(8.79, 9);
    expect(b.max.z).toBeCloseTo(9.09, 9);
    expect(r.modele.racine.occurrences[t.occurrence]!.niveau).toBe(n);
    expect(surfaceRampante(t)).toBeCloseTo(80, 9);
    expect(altitudeFaitage(t)).toBeCloseTo(9.09, 9);
    expect(toitureIntacte(r.modele, t)).toBe(true);
  });

  it("export IFC (Q14) : une toiture intacte écrit ses paramètres dans Fadi_Toiture ; retouchée à la main, aucun jeu", () => {
    const { m, n } = combles();
    const niveau = m.annotations!.niveaux![n]!;
    const options = { schema: "IFC4", georef: false, nom: "Toits", maintenant: new Date("2026-12-22T00:00:00Z"), reference: null } as const;
    const exporter = (x: Modele) => exporterIfcStructure(x, options);
    const r = ok(poserToiture(m, rect(10, 8), { type: "deux-pans", pente: 35, epaisseur: 0.3, decalage: 0 }, niveau));
    const t = r.modele.annotations!.toitures![r.id]!;
    const e = exporter(r.modele);
    expect(e.contenu).toContain(`IFCPROPERTYSINGLEVALUE('Identifiant',$,IFCIDENTIFIER('${t.id}'),$)`);
    expect(e.contenu).toContain("IFCPROPERTYSINGLEVALUE('Type',$,IFCLABEL('deux-pans'),$)");
    expect(e.contenu).toContain("IFCPROPERTYSINGLEVALUE('PenteDegres',$,IFCREAL(35.),$)");
    expect(e.contenu).toContain("IFCPROPERTYSINGLEVALUE('Epaisseur',$,IFCPOSITIVELENGTHMEASURE(0.3),$)");
    expect(e.jeuxProprietes).toBe(1);
    expect(relireIfcStructure(e, "IFC4", e.contenu).ecarts).toEqual([]);
    // Toiture plate : aucune pente écrite (jamais zéro à la place d'une valeur absente).
    const plate = ok(poserToiture(m, rect(10, 8), { type: "plate", pente: null, epaisseur: 0.3, decalage: 0 }, niveau));
    expect(exporter(plate.modele).contenu).toContain("'Fadi_Toiture'");
    expect(exporter(plate.modele).contenu).not.toContain("PenteDegres");
    const signe = { ...t, signature: "autre" };
    const retouche = { ...r.modele, annotations: { ...r.modele.annotations!, toitures: { [t.id]: signe } } };
    expect(toitureIntacte(retouche, signe)).toBe(false);
    expect(exporter(retouche).contenu).not.toContain("Fadi_Toiture");
  });

  it("deux pans sur le côté le plus long : faîtage parallèle, à mi-profondeur ; solide de volume aire × épaisseur", () => {
    const { m, n } = combles();
    const r = ok(poserToiture(m, rect(10, 8), { type: "deux-pans", pente: 35, epaisseur: 0.3, decalage: 0 }, m.annotations!.niveaux![n]!));
    const t = r.modele.annotations!.toitures![r.id]!;
    expect(t.egout).toBe(0);
    expect(estSolide(r.modele, t.occurrence)).toBe(true);
    expect(volume(r.modele, t.occurrence)!).toBeCloseTo(80 * 0.3, 6);
    // Faîtage : 8,79 + 0,30 + 4 × tan 35°.
    expect(altitudeFaitage(t)).toBeCloseTo(8.79 + 0.3 + 4 * tan35, 9);
    expect(boiteOccurrence(r.modele, t.occurrence)!.max.z).toBeCloseTo(8.79 + 0.3 + 4 * tan35, 9);
    expect(surfaceRampante(t)).toBeCloseTo(80 / Math.cos((35 * Math.PI) / 180), 9);
  });

  it("deux pans : un faîtage qui tombe sur de vrais sommets du contour (pentagone convexe) donne un solide", () => {
    const pentagone = [v3(0, 0, 0), v3(8, 0, 0), v3(8, 4, 0), v3(4, 8, 0), v3(0, 4, 0)];
    const r = ok(poserToiture(modeleVide(), pentagone, { type: "deux-pans", pente: 35, epaisseur: 0.3, decalage: 0 }, null, 0));
    const t = r.modele.annotations!.toitures![r.id]!;
    expect(estSolide(r.modele, t.occurrence)).toBe(true);
    expect(volume(r.modele, t.occurrence)).toBeCloseTo(48 * 0.3, 6);
    expect(altitudeFaitage(t)).toBeCloseTo(0.3 + 4 * tan35, 9);
  });

  it("monopente : côté d'égout choisi, monte jusqu'au côté opposé", () => {
    const r = ok(poserToiture(modeleVide(), rect(6, 4, 3), { type: "monopente", pente: 20, epaisseur: 0.25, decalage: 0.1 }, null, 1));
    const t = r.modele.annotations!.toitures![r.id]!;
    expect(t.egout).toBe(1);
    const b = boiteOccurrence(r.modele, t.occurrence)!;
    expect(b.min.z).toBeCloseTo(3.1, 9);
    expect(b.max.z).toBeCloseTo(3.1 + 0.25 + 6 * Math.tan((20 * Math.PI) / 180), 9);
    expect(estSolide(r.modele, t.occurrence)).toBe(true);
  });

  it("refus nommés : contour, pente absente ou hors bornes, épaisseur, contour non convexe en pente, côté d'égout", () => {
    const m = modeleVide();
    const P = { type: "deux-pans" as const, pente: 30, epaisseur: 0.3, decalage: 0 };
    expect(poserToiture(m, [v3(0, 0, 0), v3(1, 0, 0)], P, null)).toEqual({ ok: false, erreur: "contour" });
    expect(poserToiture(m, rect(4, 4), { ...P, pente: null }, null)).toEqual({ ok: false, erreur: "pente" });
    expect(poserToiture(m, rect(4, 4), { ...P, pente: 89 }, null)).toEqual({ ok: false, erreur: "pente" });
    expect(poserToiture(m, rect(4, 4), { ...P, epaisseur: 0 }, null)).toEqual({ ok: false, erreur: "epaisseur" });
    const enL = [v3(0, 0, 0), v3(4, 0, 0), v3(4, 2, 0), v3(2, 2, 0), v3(2, 4, 0), v3(0, 4, 0)];
    expect(poserToiture(m, enL, P, null)).toEqual({ ok: false, erreur: "convexe" });
    expect(poserToiture(m, enL, { ...P, type: "plate", pente: null }, null).ok).toBe(true);
    expect(poserToiture(m, rect(4, 4), P, null, 7)).toEqual({ ok: false, erreur: "egout" });
  });

  it("modifie type, pente et épaisseur sous le même identifiant ; modifiée à la main : refusée", () => {
    const { m, n } = combles();
    const r = ok(poserToiture(m, rect(10, 8), { type: "plate", pente: null, epaisseur: 0.3, decalage: 0 }, m.annotations!.niveaux![n]!));
    expect(modifierToiture(r.modele, r.id, { type: "deux-pans" })).toEqual({ ok: false, erreur: "pente" });
    const e = ok(modifierToiture(r.modele, r.id, { type: "deux-pans", pente: 35, epaisseur: 0.28 }));
    const t = e.modele.annotations!.toitures![r.id]!;
    expect(Object.keys(e.modele.annotations!.toitures!)).toEqual([r.id]);
    expect(t.type).toBe("deux-pans");
    expect(altitudeFaitage(t)).toBeCloseTo(8.79 + 0.28 + 4 * tan35, 9);
    expect(e.modele.racine.occurrences[t.occurrence]!.niveau).toBe(n);
    expect(toitureDeOccurrence(e.modele, t.occurrence)?.id).toBe(r.id);
    const p = ok(modifierToiture(e.modele, r.id, { type: "plate", pente: null }));
    expect(p.modele.annotations!.toitures![r.id]!.pente).toBeNull();
    const t2 = p.modele.annotations!.toitures![r.id]!;
    const dessus = Object.values(contexte(p.modele, t2.occurrence).faces).find((f) => f.normale.z > 0.9)!;
    const main = pousserTirer(p.modele, dessus.id, 0.1, { dans: t2.occurrence }).modele;
    expect(modifierToiture(main, r.id, { epaisseur: 0.2 })).toEqual({ ok: false, erreur: "construction" });
    expect(oublierToiture(main, r.id).annotations?.toitures).toBeUndefined();
  });

  it("une modification garde le nom du groupe de la toiture", () => {
    const r = ok(poserToiture(modeleVide(), rect(6, 4), { type: "plate", pente: null, epaisseur: 0.3, decalage: 0 }, null));
    const occ = r.modele.annotations!.toitures![r.id]!.occurrence;
    const nomme: Modele = { ...r.modele, racine: { ...r.modele.racine, occurrences: { ...r.modele.racine.occurrences, [occ]: { ...r.modele.racine.occurrences[occ]!, nom: "Toit garage" } } } };
    const e = ok(modifierToiture(nomme, r.id, { type: "monopente", pente: 10 }));
    const t = e.modele.annotations!.toitures![r.id]!;
    expect(e.modele.racine.occurrences[t.occurrence]!.nom).toBe("Toit garage");
    expect(toitureIntacte(e.modele, t)).toBe(true);
  });

  it("document : la toiture passe par un delta, une toiture forgée est refusée ; côté le plus long", () => {
    const r = ok(poserToiture(modeleVide(), rect(3, 5), { type: "monopente", pente: 15, epaisseur: 0.2, decalage: 0 }, null));
    const t = r.modele.annotations!.toitures![r.id]!;
    expect(t.egout).toBe(1);
    expect(coteLePlusLong(rect(3, 5))).toBe(1);
    const delta = differencePlanche(modeleVide(), r.modele)!;
    expect(appliquerDeltaPlanche(modeleVide(), delta)?.annotations?.toitures?.[r.id]).toEqual(t);
    expect(estToiture(r.id, t)).toBe(true);
    expect(estToiture(r.id, { ...t, pente: null })).toBe(false);
    expect(estToiture(r.id, { ...t, type: "mansarde" })).toBe(false);
    expect(estToiture(r.id, { ...t, egout: 9 })).toBe(false);
  });
});
