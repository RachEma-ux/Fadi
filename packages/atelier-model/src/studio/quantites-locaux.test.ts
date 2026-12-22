import { describe, expect, it } from "vitest";
import { bilanQuantitesStudio } from "./bilan-quantites.js";
import { newStudioDocument, type StudioDocument } from "./document-2d.js";
import { studioLocalImporte, studioNomLocalImporte } from "./locaux-importes.js";
import { appliquerAjustementsEnregistres, etatCibleQuantite, evaluerAjustementsQuantites } from "./quantites-ajustements.js";
import { quantitesStudio, type TotalQuantite } from "./quantites.js";
import { resultatsQuantitatifs } from "./resultats-quantitatifs.js";

const M = "pl-7af4cdf3";
const carre = (id: string, layerId: string | undefined, c: number, extra: object = {}) =>
  ({ id, type: "polyline" as const, ...(layerId ? { layerId } : {}), closed: true, points: [{ x: 0, y: 0 }, { x: c, y: 0 }, { x: c, y: c }, { x: 0, y: c }], ...extra });
const etude = (objects: object[]): StudioDocument => ({
  ...newStudioDocument("d"),
  layers: [{ id: `calque-n1-${M}`, name: "RDC", visible: true, locked: false }, { id: `locaux-n1-${M}`, name: "Locaux RDC", visible: false, locked: false }],
  objects,
  annotations: [{ id: `l12-nom-${M}`, type: "text", layerId: `locaux-n1-${M}`, position: { x: 1, y: 1 }, height: 0.25, rotation: 0, content: " 01 Séjour ", justification: "center" }],
}) as unknown as StudioDocument;
const surface = (t: readonly TotalQuantite[]) => t.find((x) => x.grandeur === "surface");

describe("locaux venus de la Planche : comptés à part", () => {
  const d = etude([carre("dalle", undefined, 10), carre(`l12-${M}`, `locaux-n1-${M}`, 3), carre(`l13-${M}`, `locaux-n1-${M}`, 2)]);
  const q = quantitesStudio(d);

  it("le total général ne contient que le bâti, calque masqué compris ; les locaux ont le leur", () => {
    expect(surface(q.totaux)).toMatchObject({ valeur: 100, evalues: 1, nonEvalues: 0 });
    expect(q.totaux.find((t) => t.grandeur === "volume")).toMatchObject({ nonEvalues: 1 });
    expect(q.locaux).toMatchObject({ nombre: 2, surface: { valeur: 13, evalues: 2, nonEvalues: 0 } });
    expect(surface(q.calques.find((c) => c.calqueId === `locaux-n1-${M}`)!.totaux)!.valeur).toBe(13);
    expect(bilanQuantitesStudio(d).lignes.map((l) => l.objetId)).toEqual(["dalle"]);
  });

  it("déplacé ou copié, un local reste un local ; avec une hauteur, il est un volume ; un tracé de Studio n'en est jamais un", () => {
    const x = quantitesStudio(etude([carre(`l12-${M}`, undefined, 3), carre("copie", `locaux-n1-${M}`, 2), carre("dalle", undefined, 10)]));
    expect(x.locaux).toMatchObject({ nombre: 2, surface: { valeur: 13 } });
    expect(surface(x.totaux)!.valeur).toBe(100);
    // Le calque qui porte aussi du bâti n'additionne que le bâti.
    expect(surface(x.calques[0]!.totaux)!.valeur).toBe(100);
    expect(studioLocalImporte(carre(`l12-${M}`, undefined, 3, { extrusion: { base: 0, height: 2 } }))).toBe(false);
    expect(studioLocalImporte(carre("a", "locaux-du-client", 3))).toBe(false);
    expect(studioLocalImporte({ ...carre(`l12-${M}`, undefined, 3), closed: false })).toBe(false);
    expect(quantitesStudio(etude([carre("a", undefined, 3)])).locaux).toBeUndefined();
  });

  it("un ajustement de local, ou du total de leur calque, ne touche jamais le total du bâti", () => {
    const a = (cible: object, valeur: number) => ({ id: `a${valeur}`, sequence: 1, cible, grandeur: "surface", unite: "m2", valeur, derivee: 9, motif: "Relevé", auteur: "u", auteurEmail: "", date: "2026-12-22T10:00:00.000Z", revisionId: "r", empreinteCible: "" });
    const e = (objets: object[], calques: object[]) => ({ journal: [], objets, calques, aRevoir: [] }) as unknown as ReturnType<typeof evaluerAjustementsQuantites>;
    const objet = appliquerAjustementsEnregistres(q, e([a({ type: "objet", id: `l12-${M}` }, 8)], []));
    expect([surface(objet.totaux), objet.locaux!.surface].map((t) => (t as unknown as { retenue: number }).retenue)).toEqual([100, 12]);
    const calque = appliquerAjustementsEnregistres(q, e([], [a({ type: "calque", id: `locaux-n1-${M}` }, 20)]));
    expect([surface(calque.totaux), calque.locaux!.surface].map((t) => (t as unknown as { retenue: number }).retenue)).toEqual([100, 20]);
  });

  it("total ajusté avant ce comptage, sur un calque mêlant bâti et locaux : à revoir, jamais compté en silence", () => {
    const mixte = etude([carre("dalle", undefined, 10), carre(`l12-${M}`, undefined, 3)]), m = quantitesStudio(mixte), id = m.calques[0]!.calqueId;
    const cible = { type: "calque" as const, id }, lu = etatCibleQuantite(mixte, m, cible, "surface") as { etat: Record<string, unknown>; derivee: number };
    const { locauxExclus, ...ancien } = lu.etat;
    expect([lu.derivee, locauxExclus]).toEqual([100, [`l12-${M}`]]);
    const juger = (etatCible: unknown, derivee: number) => {
      const e = evaluerAjustementsQuantites(mixte, m, [{ id: "a", sequence: 1, cible, grandeur: "surface", unite: "m2", valeur: 110, derivee, etatCible, motif: "Relevé", auteur: "u", date: "2026-12-22T10:00:00.000Z", revisionId: "r" }] as never);
      return [e.journal[0]!.statut, (surface(appliquerAjustementsEnregistres(m, e).totaux) as unknown as { retenue: number }).retenue];
    };
    expect(juger(ancien, 109)).toEqual(["a-revoir", 100]);
    expect(juger(lu.etat, 100)).toEqual(["en-vigueur", 110]);
    // Un calque de locaux seuls, ou de bâti seul, garde l'état qu'il avait.
    for (const [c, g] of [[`locaux-n1-${M}`, "surface"], [id, "volume"]] as const) expect((etatCibleQuantite(d, q, { type: "calque", id: c }, g) as { etat: object }).etat).not.toHaveProperty("locauxExclus");
  });

  it("résultat traçable : un local est exclu du total, et l'exclusion est dite", () => {
    const r = resultatsQuantitatifs(d, { projectId: "p", studyId: "s", variantId: "v", revisionId: "r" } as never, { calculeLe: "2026-12-22T10:00:00.000Z" }).find((x) => x.portee === "total" && x.grandeur === "surface")!;
    expect(r.rawValue).toBe(100);
    expect(r.sourceObjectIds).toEqual(["dalle"]);
    expect(r.exclusions.filter((x) => x.motif === "local-compte-a-part").map((x) => x.ref)).toEqual([`l12-${M}`, `l13-${M}`]);
  });

  it("nom d'un local : celui posé avec lui", () => {
    expect(studioNomLocalImporte(d, `l12-${M}`)).toBe("01 Séjour");
    expect(studioNomLocalImporte(d, `l13-${M}`)).toBeNull();
    expect(studioNomLocalImporte(d, "dalle")).toBeNull();
  });
});
