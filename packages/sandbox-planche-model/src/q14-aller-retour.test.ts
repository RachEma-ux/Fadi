/**
 * Q14b · aller-retour d'une toiture native. Témoin synthétique Q14 (pas P.118) : un niveau « Combles » et une toiture
 * posée dans la Planche ; les valeurs de pente et d'épaisseur sont celles saisies ici, jamais lues dans un corps importé.
 */
import { describe, expect, it } from "vitest";
import { ajouterNiveau } from "./niveaux.js";
import { modeleVide, type Modele } from "./geometrie-libre.js";
import { modifierToiture, poserToiture, type ParametresToiture } from "./toitures.js";
import { allerRetourToitQ14 } from "./q14-aller-retour.js";
import { admettreToitsQ14 } from "./q14-toit.js";
import { SCHEMAS_IFC } from "./ifc-structure.js";
import { modifierAnnotations } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const rect = (l: number, p: number) => [v3(0, 0, 0), v3(l, 0, 0), v3(l, p, 0), v3(0, p, 0)];
const maintenant = new Date("2026-12-20T00:00:00Z");

function temoin(p: ParametresToiture): { m: Modele; id: string } {
  const n = ok(ajouterNiveau(modeleVide(), { nom: "Combles (témoin synthétique Q14)", altitude: 8.79, hauteur: 3 }));
  const t = ok(poserToiture(n.modele, rect(10, 8), p, n.modele.annotations!.niveaux![n.id]!));
  return { m: t.modele, id: t.id };
}

describe("Q14b · aller-retour d'une toiture native", () => {
  it.each(SCHEMAS_IFC)("monopente : identité, niveau, type, pente et épaisseur identiques jusqu'à la relecture IFC (%s)", (schema) => {
    const { m, id } = temoin({ type: "monopente", pente: 30, epaisseur: 0.22, decalage: 0 });
    const r = allerRetourToitQ14(m, id, { schema, maintenant });
    expect(r.ecarts).toEqual([]);
    expect(r.ok).toBe(true);
    expect(r.relu).toMatchObject({ idMetier: id, occurrence: m.annotations!.toitures![id]!.occurrence, type: "monopente", pente: 30, epaisseur: 0.22, niveau: { nom: "Combles (témoin synthétique Q14)", altitude: 8.79 }, composition: { forme: "directe", anneau: false }, promotion: { etat: "possible" } });
  });

  it("plate puis deux pans modifiés sous le même identifiant : le même GlobalId est relu", () => {
    const { m, id } = temoin({ type: "plate", pente: null, epaisseur: 0.3, decalage: 0 });
    const avant = allerRetourToitQ14(m, id, { schema: "IFC4", maintenant });
    expect(avant.ecarts).toEqual([]);
    expect(avant.relu?.pente).toBeNull();
    const modifie = ok(modifierToiture(m, id, { type: "deux-pans", pente: 35 }));
    expect(modifie.id).toBe(id);
    const apres = allerRetourToitQ14(modifie.modele, id, { schema: "IFC4", maintenant });
    expect(apres.ecarts).toEqual([]);
    expect(apres.relu).toMatchObject({ idMetier: id, type: "deux-pans", pente: 35, epaisseur: 0.3 });
  });

  it("une toiture retouchée à la main ne déclare plus ses paramètres : non évalués à la relecture, écarts rendus", () => {
    const { m, id } = temoin({ type: "monopente", pente: 20, epaisseur: 0.2, decalage: 0 });
    const retouchee = modifierAnnotations(m, (a) => { a.toitures[id] = { ...a.toitures[id]!, signature: "retouchée" }; }).modele;
    const r = allerRetourToitQ14(retouchee, id, { schema: "IFC4", maintenant });
    expect(r.ok).toBe(false);
    expect(r.ecarts).toEqual(expect.arrayContaining([expect.objectContaining({ pas: "relecture", cle: "toiture", lu: "absent" })]));
    // L'IfcRoof reste écrit, sans identifiant métier : l'admission le refuse au lieu de deviner.
    const lus = admettreToitsQ14(r.ifc!);
    expect(lus.ok && lus.toits).toEqual([expect.objectContaining({ etat: "refuse", motif: "identifiant-absent" })]);
  });

  it("toiture inconnue : rien n'est suivi", () => {
    expect(allerRetourToitQ14(modeleVide(), "t404", { schema: "IFC4", maintenant })).toMatchObject({ ok: false, ecarts: [{ cle: "toiture", lu: "absent" }] });
  });
});
