import { describe, expect, it } from "vitest";
import {
  ajouterRectangle, appliquer, grouper, IDENTITE, modeleVide, pousserTirer, translation,
  type Modele,
} from "./geometrie-libre.js";
import { diagnostiquerSolide } from "./reparation-solide.js";
import { calculerRecalculVolume, type SourceVolume } from "./volume-compose.js";

const v = (x: number, y: number, z: number) => ({ x, y, z });
function groupe(solide: boolean) {
  const face = ajouterRectangle(modeleVide(), v(0, 0, 0), v(4, 0, 0), v(0, 3, 0)).modele;
  const m = solide ? pousserTirer(face, Object.keys(face.racine.faces)[0]!, 2).modele : face;
  return grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)], { nom: solide ? "Boîte" : "Coque" });
}
const jamais = () => { throw new Error("Le moteur ne doit pas être appelé pour un refus préalable"); };
const moteur = { union: jamais, difference: jamais, intersection: jamais };
const s = (id: string, definition: string, active = true, transformation = IDENTITE): SourceVolume =>
  ({ id, definition, active, transformation, operation: "union" });

describe("F04.3 — incidences qualifiées avant le recalcul", () => {
  it("rend les quatre bords de la bonne source dans son repère, même si une instance sœur est désactivée", () => {
    const ouvert = groupe(false), boite = groupe(true);
    const defBoite = { ...boite.modele.definitions[boite.definition]!, id: "boite-temoin" };
    const m: Modele = { ...ouvert.modele, definitions: { ...ouvert.modele.definitions, [defBoite.id]: defBoite } };
    const original = JSON.stringify(m);
    const pose = translation(v(70, -15, 6));
    const sources = [s("base", defBoite.id), s("soeur", ouvert.definition, false, translation(v(-100, 0, 0))), s("fautive", ouvert.definition, true, pose)];
    const r = calculerRecalculVolume({ modele: m, sources, nom: "Volume" }, moteur);
    expect(r.ok).toBe(false);
    if (r.ok) throw Error("Le recalcul a été accepté");
    const d = r.diagnosticAretes!;
    expect(d).toMatchObject({ source: "fautive", rang: 3, nom: "Coque" });
    expect(d.aretes).toHaveLength(4);
    const c = m.definitions[ouvert.definition]!.contenu;
    expect(d.aretes.map(a => a.id)).toEqual(diagnostiquerSolide(m, ouvert.occurrence).bords);
    for (const a of d.aretes) {
      const native = c.aretes[a.id]!;
      expect(a.motif).toBe("bords");
      expect(a.segment).toEqual([appliquer(pose, c.sommets[native.a]!.position), appliquer(pose, c.sommets[native.b]!.position)]);
    }
    expect(structuredClone(r)).toEqual(r);
    expect(JSON.stringify(m)).toBe(original);
  });

  it("distingue une arête à plus de deux faces et une isolée, selon les mêmes incidences que F06", () => {
    // Contre-épreuve de topologie : tripler le contour de la face sans faire la réparation.
    const ouvert = groupe(false), d = ouvert.modele.definitions[ouvert.definition]!;
    const c = d.contenu, face = Object.values(c.faces)[0]!;
    const isolee = { ...Object.values(c.aretes)[0]!, id: "diag-isolee", a: face.exterieur[0]!, b: face.exterieur[2]! };
    const m: Modele = { ...ouvert.modele, definitions: { ...ouvert.modele.definitions, [d.id]: { ...d, contenu: {
      ...c, aretes: { ...c.aretes, [isolee.id]: isolee },
      faces: { ...c.faces, fB: { ...face, id: "fB" }, fC: { ...face, id: "fC" } },
    } } } };
    const r = calculerRecalculVolume({ modele: m, sources: [s("base", d.id)], nom: "Volume" }, moteur);
    if (r.ok) throw Error("Le recalcul a été accepté");
    const ar = r.diagnosticAretes!.aretes;
    const diag = diagnostiquerSolide(m, ouvert.occurrence);
    expect(ar.filter(x => x.motif === "multiples").map(x => x.id)).toEqual(diag.multiples);
    expect(diag.multiples).toHaveLength(4);
    expect(ar.filter(x => x.motif === "isolees").map(x => x.id)).toEqual(["diag-isolee"]);
  });

  it("ne fabrique pas d'arête sur une source absente ou imbriquée", () => {
    const ouvert = groupe(false), d = ouvert.modele.definitions[ouvert.definition]!;
    const enfant = { ...ouvert.modele.racine.occurrences[ouvert.occurrence]!, id: "contenu" };
    const m: Modele = { ...ouvert.modele, definitions: { ...ouvert.modele.definitions, [d.id]: { ...d, contenu: {
      ...d.contenu, occurrences: { [enfant.id]: enfant },
    } } } };
    for (const id of ["absente", d.id]) {
      const r = calculerRecalculVolume({ modele: m, sources: [s("base", id)], nom: "Volume" }, moteur);
      expect(r).toMatchObject({ ok: false });
      expect(r).not.toHaveProperty("diagnosticAretes");
    }
  });
});
