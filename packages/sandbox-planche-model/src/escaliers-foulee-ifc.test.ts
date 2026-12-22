import { describe, expect, it } from "vitest";
import { mesurerFouleesIfc, valeurCommune, type PartieAMesurer } from "./escaliers-foulee-ifc.js";
import {
  SCHEMAS_IFC, ajouterNiveau, controlerAvantEmissionIfc, enumDe, exporterEscalierIfcDecompose, exporterIfcStructure, importerIfcStructure, lireIfcStructure, lireStep, modeleVide,
  modifierSolFini, nombreDe, poserEscalier, poserObjetEscalierV2, relireIfcStructure, texteDe, v3,
  type DeclarationEscalier, type Maillage, type Modele, type ParametresTypologieEscalierV2, type SchemaIfc,
} from "./index.js";
import { TOL } from "./vecteur.js";

function ok<T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> {
  if (!r.ok) throw Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
}
function jeu() {
  const a = ok(ajouterNiveau(modeleVide(), { nom: "Bas", altitude: 1, hauteur: 3 }));
  const b = ok(ajouterNiveau(a.modele, { nom: "Haut", altitude: 4, hauteur: 3 }));
  return { m: ok(modifierSolFini(ok(modifierSolFini(b.modele, a.id, .1)).modele, b.id, .1)).modele, depart: a.id, arrivee: b.id };
}
const commun = { hauteurM: 3, contremarches: 10, gironM: .3, largeurM: 1, epaisseurM: .1, materiau: "bois", contexte: "interieur", sens: "gauche" } as const;
const appui = { id: "appui", role: "appui", profilM: [v3(1.2, 0, 0), v3(1.4, 0, 0), v3(1.4, .2, 0), v3(1.2, .2, 0)], extrusionM: v3(0, 0, 1.4) } as const;
const declaration = (volees: readonly [string, number, number[]][], cible: DeclarationEscalier["supports"][number]["cible"]): DeclarationEscalier => ({
  repere: "local-escalier-m", source: { document: "essai", version: "v1", groupe: "A", depart: "B", arrivee: "H",
    volees: volees.map(([id, contremarches]) => ({ id, revision: "r1", contremarches })) },
  volees: volees.map(([source, , rangs]) => ({ id: "v" + source, source, rangs })), supports: [{ ...appui, cible }] });
const deux = declaration([["X", 4, [1, 2, 3, 4]], ["Y", 6, [5, 6, 7, 8, 9]]], { palier: 4 });
const une = declaration([["V", 10, [1, 2, 3, 4, 5, 6, 7, 8, 9]]], { volee: "vV" });
const poser = (p: ParametresTypologieEscalierV2, d: DeclarationEscalier) => {
  const { m, depart, arrivee } = jeu();
  return ok(poserObjetEscalierV2(m, p, { depart, arrivee, xM: 7, yM: -4, angleRad: .4 }, 2, undefined, d));
};
const options = (schema: SchemaIfc) => ({ schema, georef: false, reference: null, nom: "Essai", maintenant: new Date("2026-01-01T00:00:00Z") });

/** Valeurs écrites, relues dans le fichier. */
function volees(contenu: string) {
  return new Map([...lireStep(contenu).entites.values()].filter((e) => e.type === "IFCSTAIRFLIGHT")
    .map((e) => [texteDe(e.args[2])!, e.args.slice(8, 12).map((a) => nombreDe(a))] as const));
}
/** Calcul indépendant du module, sur les triangles relus dans le fichier : cotes des dessus de chaque volée. */
function cotesRelues(contenu: string) {
  return new Map(lireIfcStructure(contenu).objets.map((o) => {
    const z = new Set<number>(), p = o.positions;
    for (let k = 0; k < o.triangles.length; k += 3) {
      const [a, b, c] = [0, 1, 2].map((i) => o.triangles[k + i]! * 3) as [number, number, number];
      const aire = (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!);
      if (p[a + 2] === p[b + 2] && p[b + 2] === p[c + 2] && aire > 0) z.add(p[a + 2]!);
    }
    return [o.nom, [...z].sort((x, y) => x - y)] as const;
  }));
}

describe.each(SCHEMAS_IFC)("Valeurs de foulée écrites, %s", (schema) => {
  it.each(["l", "u", "palier"] as const)("%s : la contremarche qui monte au palier compte, le dessus du palier n'est pas une marche", (type) => {
    const x = exporterIfcStructure(poser({ ...commun, type, contremarchesAvantPalier: 4 }, deux).modele, options(schema));
    // Première volée : 3 marches et 4 contremarches jusqu'au palier ; seconde : 5 marches et 6 contremarches jusqu'au sol.
    expect(volees(x.contenu)).toEqual(new Map([["X", [4, 3, .3, .3]], ["Y", [6, 5, .3, .3]]]));
    expect(x.fouleesIncompletes).toBeUndefined();
    const cotes = cotesRelues(x.contenu);
    expect(cotes.get("X")).toHaveLength(3);
    expect(cotes.get("Y")).toHaveLength(5);
    const montee = [1.1, ...cotes.get("X")!, ...cotes.get("Palier 4")!.slice(-1), ...cotes.get("Y")!, 4.1];
    expect(montee).toHaveLength(11);
    for (let i = 1; i < montee.length; i++) expect(montee[i]! - montee[i - 1]!).toBeCloseTo(.3, 5);
    expect(relireIfcStructure(x, schema, x.contenu).ecarts).toEqual([]);
  });

  it("courbe : giron mesuré le long de la foulée, distinct du giron déclaré", () => {
    // Tracé intérieur de 3 m puis 2 m, foulée à 0,5 m : 3,5 + 2,5 = 6 m pour 9 marches.
    const x = exporterIfcStructure(poser({ ...commun, type: "courbe", trajetM: [[0, 0], [3, 0], [3, 2]], fouleeM: .5 }, une).modele, options(schema));
    expect(volees(x.contenu)).toEqual(new Map([["V", [10, 9, .3, .666667]]]));
  });

  it("balancé : girons inégaux sur la foulée, giron vide sans moyenne", () => {
    const x = exporterIfcStructure(poser({ ...commun, type: "balance", contremarchesAvantPalier: 4 }, une).modele, options(schema));
    expect(volees(x.contenu)).toEqual(new Map([["V", [10, 9, .3, null]]]));
    expect(x.fouleesIncompletes).toMatchObject([{ nom: "V", motifs: ["giron-irregulier"] }]);
    const constat = (m: Modele) => controlerAvantEmissionIfc(m, options(schema)).find((c) => c.cle === "foulees-vides");
    expect(constat(poser({ ...commun, type: "balance", contremarchesAvantPalier: 4 }, une).modele))
      .toEqual({ cle: "foulees-vides", niveau: "information", nombre: 1, volees: [{ motif: "giron-irregulier", nom: "V" }] });
    expect(constat(poser({ ...commun, type: "l", contremarchesAvantPalier: 4 }, deux).modele)).toBeUndefined();
  });

  it("hélicoïdal : giron vide sans foulée déclarée, mesuré sinon, au-delà d'un tour", () => {
    const p = { ...commun, type: "helicoidal", rayonInterieurM: .15, degagementEntreToursM: 1.5 } as const;
    const sans = exporterIfcStructure(poser(p, une).modele, options(schema));
    expect(volees(sans.contenu)).toEqual(new Map([["V", [10, 9, .3, null]]]));
    expect(sans.fouleesIncompletes).toMatchObject([{ motifs: ["giron-non-evalue"] }]);
    const avec = volees(exporterIfcStructure(poser({ ...p, fouleeM: .2 }, une).modele, options(schema)).contenu).get("V")!;
    expect(avec.slice(0, 3)).toEqual([10, 9, .3]);
    // Le corps est à facettes : la corde est un peu plus courte que l'arc.
    expect(avec[3]!).toBeLessThanOrEqual(.3);
    expect(avec[3]!).toBeGreaterThan(.295);
  });

  it("aller et retour : les valeurs reviennent telles quelles", () => {
    const x = exporterIfcStructure(poser({ ...commun, type: "l", contremarchesAvantPalier: 4 }, deux).modele, options(schema));
    const lu = importerIfcStructure(modeleVide(), lireIfcStructure(x.contenu), { niveaux: true, trame: false, georef: false }, "e.ifc").modele;
    expect(volees(exporterIfcStructure(lu, options(schema)).contenu)).toEqual(volees(x.contenu));
  });

  it("fichier en millimètres : la hauteur et le giron sont relus en mètres, les nombres inchangés", () => {
    const x = exporterIfcStructure(poser({ ...commun, type: "l", contremarchesAvantPalier: 4 }, deux).modele, options(schema)).contenu;
    const mm = x.replace("IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)", "IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.)")
      .replace(/(=IFCSTAIRFLIGHT\(.*,\d+,\d+),0\.3,0\.3/g, "$1,300.,300.");
    expect(mm).not.toBe(x);
    const lus = lireIfcStructure(mm).objets.flatMap((o) => (o.escalier?.foulee ? [o.escalier.foulee] : []));
    expect(lus).toHaveLength(2);
    for (const f of lus) { expect(f.hauteur).toBeCloseTo(.3, 9); expect(f.giron).toBeCloseTo(.3, 9); }
    expect(lus.map((f) => f.contremarches).sort()).toEqual([4, 6]);
  });
});

describe("Escalier droit et export dédié", () => {
  it.each(["IFC2X3", "IFC4"] as const)("%s : la volée droite, d'un seul corps, porte ses valeurs", (schema) => {
    const { m, depart, arrivee } = jeu();
    const a = ok(poserEscalier(m, v3(0, 0, 0), v3(4.5, 0, 0), { depart, arrivee, largeur: 1, contremarches: 16, paillasse: .18 }));
    const x = ok(exporterEscalierIfcDecompose(a.modele, a.modele.annotations!.escaliers![a.id]!.occurrence, { schema, nom: "Droit", maintenant: options(schema).maintenant })).export;
    expect([...volees(x.contenu).values()]).toEqual([[16, 15, .1875, .3]]);
    const e = [...lireStep(x.contenu).entites.values()].find((v) => v.type === "IFCSTAIRFLIGHT")!;
    expect([e.args.length, enumDe(e.args[12])]).toEqual(schema === "IFC2X3" ? [12, null] : [13, "NOTDEFINED"]);
  });
  it("un escalier modifié à la main n'est plus décomposé : aucune valeur", () => {
    const a = poser({ ...commun, type: "l", contremarchesAvantPalier: 4 }, deux);
    const faux = JSON.parse(JSON.stringify(a.modele)) as Modele;
    const d = faux.definitions[faux.racine.occurrences[a.occurrence]!.definition]!;
    (Object.values(d.contenu.occurrences)[0]!.transformation as unknown as number[])[11]! += .05;
    expect(volees(exporterIfcStructure(faux, options("IFC4")).contenu).size).toBe(0);
  });
});

describe("Mesure : une même valeur, à la tolérance du modèle", () => {
  /** Marche horizontale de `g` m de profondeur, dessus à `z`, posée à l'abscisse `x`. */
  const marche = (x: number, z: number, g = .3): Maillage => ({ positions: [x, 0, z, x + g, 0, z, x + g, 1, z, x, 1, z], triangles: [0, 1, 2, 0, 2, 3] } as unknown as Maillage);
  const foulee = { ligneM: [v3(0, .5, 0), v3(5, .5, 0)] };
  const volee = (maillages: Maillage[], contremarches = maillages.length + 1, marches = maillages.length): PartieAMesurer => ({ palier: false, maillages, declare: { contremarches, marches } });
  const trois = (dz = 0, dx = 0) => volee([marche(0, .2), marche(.3 + dx, .4 + dz), marche(.6 + 2 * dx, .6 + 2 * dz)]);

  it("la constante est la tolérance de fusion des sommets, un micromètre", () => {
    expect(TOL).toBe(1e-6);
    expect(valeurCommune([.2, .2 + .9 * TOL])).toBe(.2);
    expect(valeurCommune([.2, .2 + 1.1 * TOL])).toBeNull();
    expect(valeurCommune([])).toBeNull();
    expect(valeurCommune([.2, NaN])).toBeNull();
  });
  it.each([[.9, []], [1.1, ["hauteur-irreguliere"]]] as const)("hauteur : écart de %s fois la tolérance", (k, motifs) => {
    // Cotes 0, h, 2h + e, 3h + 2e, arrivée 4h + 2e : hauteurs h, h + e, h + e, h.
    const [r] = mesurerFouleesIfc([trois(k * TOL)], 0, .8 + 2 * k * TOL, foulee);
    expect(r!.motifs).toEqual(motifs);
    expect(r!.foulee).toMatchObject({ contremarches: 4, marches: 3, hauteur: motifs.length ? null : expect.closeTo(.2, 9) as number });
  });
  it.each([[.9, []], [1.1, ["giron-irregulier"]]] as const)("giron : écart de %s fois la tolérance", (k, motifs) => {
    const [r] = mesurerFouleesIfc([trois(0, k * TOL)], 0, .8, foulee);
    expect(r!.motifs).toEqual(motifs);
    if (motifs.length) expect(r!.foulee!.giron).toBeNull();
    else expect(r!.foulee!.giron).toBeCloseTo(.3, 5);
  });
  it.each([["une contremarche de trop", 5, 3], ["une marche de moins", 4, 2]])("nombre déclaré contredit par le corps (%s) : quatre champs vides", (_n, contremarches, marches) => {
    expect(mesurerFouleesIfc([{ ...trois(), declare: { contremarches, marches } }], 0, .8, foulee)).toEqual([{ foulee: null, motifs: ["nombre-contradictoire"] }]);
  });
  it("niveau sans sol fini : rien n'est mesuré ; foulée absente : giron vide seulement", () => {
    expect(mesurerFouleesIfc([trois()], null, .8, foulee)).toEqual([{ foulee: null, motifs: ["niveau-non-evalue"] }]);
    expect(mesurerFouleesIfc([trois()], 0, .8, null)[0]).toMatchObject({ foulee: { contremarches: 4, giron: null }, motifs: ["giron-non-evalue"] });
  });
  it("nez en débord : le giron va d'un nez au suivant, pas la largeur de la marche", () => {
    const r = mesurerFouleesIfc([volee([marche(0, .2, .33), marche(.3, .4, .33), marche(.6, .6, .3)])], 0, .8, foulee);
    expect(r[0]!.foulee!.giron).toBeCloseTo(.3, 9);
  });
  it("foulée posée sur l'arête commune de deux triangles : comptée une fois", () => {
    const coupee = (x: number, z: number): Maillage => ({ positions: [x, 0, z, x + .3, 0, z, x + .3, .5, z, x, .5, z, x + .3, 1, z, x, 1, z],
      triangles: [0, 1, 2, 0, 2, 3, 3, 2, 4, 3, 4, 5] } as unknown as Maillage);
    expect(mesurerFouleesIfc([volee([coupee(0, .2), coupee(.3, .4)])], 0, .6, foulee)[0]!.foulee!.giron).toBeCloseTo(.3, 9);
  });
});
