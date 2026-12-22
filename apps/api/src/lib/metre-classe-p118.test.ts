import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { exporterIfc, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import { BUDGET_METRE_AGENT, calculerMetreClasse, importerIfcStructure, inventorierOccurrencesMetrees, lireIfcStructure, metre, modeleVide, preparerMesuresClassees, type Modele } from "@parcours/sandbox-planche-model";

it("P.118 complet : le métré classé s'évalue, et chaque objet garde ses longueurs, surfaces de faces et nombre du métré historique", () => {
  const jeu = JSON.parse(readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif & { nativeId: string; registry: { name: string }; exampleId: string };
  const ifc = exporterIfc(importerModeleNatif(jeu).modele, { projet: { id: jeu.nativeId, nom: jeu.registry.name, code: jeu.exampleId }, revision: 1, horodatage: "2026-12-20T00:00:00Z" }).contenu;
  const m = importerIfcStructure(modeleVide(), lireIfcStructure(ifc), { niveaux: true, trame: false, georef: false }, "P118.ifc").modele;
  const neuf = JSON.parse(JSON.stringify(m)) as Modele;
  const tout = { portee: "tout" } as const;
  // Raison du lot : la garde de l'agent refuse ce modèle.
  expect(inventorierOccurrencesMetrees(m, tout, BUDGET_METRE_AGENT)).toEqual({ ok: false, motif: "budget_metres_depasse" });
  const paquets = [...preparerMesuresClassees(m)].length;
  expect(paquets).toBeGreaterThan(50);
  const inventaire = inventorierOccurrencesMetrees(m, tout);
  if (!inventaire.ok) throw Error(inventaire.motif);
  expect(inventaire).toEqual(inventorierOccurrencesMetrees(neuf, tout));
  expect(calculerMetreClasse(m, tout)).toEqual(calculerMetreClasse(neuf, tout));
  const historique = new Map(metre(m, tout).lignes.map((l) => [l.occurrences[0], l]));
  expect(inventaire.objets).toHaveLength(historique.size);
  for (const o of inventaire.objets) {
    const l = historique.get(o.chemin[0]!)!;
    expect([o.aretes, o.faces, o.nombreFaces]).toEqual([l.aretes, l.faces, l.nombreFaces]);
  }
  // Surface définie : la mesure gardée ne survit ni à une baie agrandie, ni à une forme retouchée.
  const surface = (x: Modele, id: string) => { const r = inventorierOccurrencesMetrees(x, tout); return r.ok ? r.objets.find((o) => o.chemin.length === 1 && o.chemin[0] === id)?.surfaceDefinie : undefined; };
  const porte = Object.values(m.racine.occurrences).find((o) => o.ifc?.classe === "IfcDoor" && surface(m, o.id)?.surface)!;
  const { largeur, hauteur } = porte.ifc!.baie!;
  expect(surface(m, porte.id)).toEqual({ surface: expect.closeTo(largeur! * hauteur!, 9), definition: "baie" });
  const agrandie: Modele = { ...m, racine: { ...m.racine, occurrences: { ...m.racine.occurrences, [porte.id]: { ...porte, transformation: porte.transformation.map((v, i) => i === 0 ? v * 2 : v) as unknown as typeof porte.transformation } } } };
  const d = m.definitions[porte.definition]!;
  const [sommet] = Object.values(d.contenu.sommets);
  const retouchee: Modele = { ...m, definitions: { ...m.definitions, [d.id]: { ...d, contenu: { ...d.contenu, sommets: { ...d.contenu.sommets, [sommet!.id]: { ...sommet!, position: { ...sommet!.position, z: sommet!.position.z + 0.1 } } } } } } };
  for (const x of [agrandie, retouchee]) {
    expect(surface(x, porte.id)).toEqual({ surface: null, motif: "geometrie-modifiee" });
    expect(inventorierOccurrencesMetrees(x, tout)).toEqual(inventorierOccurrencesMetrees(JSON.parse(JSON.stringify(x)) as Modele, tout));
  }
  expect(surface(m, porte.id)).toMatchObject({ definition: "baie" });
}, 120_000);
