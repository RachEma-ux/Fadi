/** Surface des murs de P. 118 : hors du dossier de la Planche, car la Planche n'importe rien du modèle de l'Atelier. */
import { readFileSync } from "node:fs";
import { exporterIfc, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import {
  bilanMurs, definirSeuilBaies, exporterIfcStructure, importerIfcStructure, inventorierOccurrencesMetrees, lireIfcStructure, modeleVide, surfaceClassee, type Modele,
} from "@parcours/sandbox-planche-model";
import { beforeAll, expect, it } from "vitest";
import { chargerBooleens } from "./modules/sandbox/planche/booleens-manifold";

let booleens: Awaited<ReturnType<typeof chargerBooleens>>;
beforeAll(async () => { booleens = await chargerBooleens(); });
const importer = (texte: string): Modele => importerIfcStructure(modeleVide(), lireIfcStructure(texte, { booleens }), { niveaux: true, trame: false, georef: false }, "x.ifc").modele;
const exporter = (m: Modele, schema: "IFC4" | "IFC2X3" = "IFC4") => exporterIfcStructure(m, { schema, georef: false, nom: "x", maintenant: new Date(0), reference: null }).contenu;
/** Murs du modèle, par GlobalId ou par rang. */
const murs = (m: Modele) => {
  // P. 118 entière dépasse le budget d'un seul inventaire : les murs se lisent par lots.
  const ids = Object.values(m.racine.occurrences).filter((o) => o.ifc?.classe.startsWith("IfcWall") || Object.values(m.annotations?.murs ?? {}).some((w) => w.occurrence === o.id)).map((o) => o.id);
  const lots = Array.from({ length: Math.ceil(ids.length / 50) }, (_, i) => ids.slice(50 * i, 50 * i + 50));
  return lots.flatMap((lot) => {
    const inv = inventorierOccurrencesMetrees(m, { portee: "selection", ids: lot });
    if (!inv.ok) throw Error(inv.motif);
    return inv.objets.filter((o) => o.mur).map((o) => ({ guid: m.racine.occurrences[o.chemin[0]!]!.ifc?.globalId ?? o.chemin[0]!, ...surfaceClassee(o) }));
  });
};

it("P. 118 : les 220 murs, leurs 211 baies, le seuil, puis export et réimport mur par mur", () => {
  const jeu = JSON.parse(readFileSync(new URL("../../api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
  const ifc = exporterIfc(importerModeleNatif(jeu).modele, { projet: { id: "surfaces", nom: "P118", code: "P118" }, revision: 1, horodatage: "2026-12-22T00:00:00.000Z" });
  const m = importer(ifc.contenu), lus = murs(m);
  const total = (xs: readonly { quantite: number | null }[]) => xs.reduce((s, x) => s + x.quantite!, 0);
  expect(lus).toHaveLength(220);
  expect(lus.filter((x) => x.quantite === null)).toEqual([]);
  expect(total(lus)).toBeCloseTo(3569.297, 2);
  expect(lus.reduce((s, x) => s + x.mur!.deduites.n, 0)).toBe(211);
  expect(lus.reduce((s, x) => s + x.mur!.deduites.surface, 0)).toBeCloseTo(1353.51, 1);
  // 15 cloisons entrent d'une demi-épaisseur dans leur voisine : gardées, avec les 1,99 m² comptés deux fois.
  expect(lus.filter((x) => x.mur!.recouvert)).toHaveLength(15);
  expect(bilanMurs(lus)!.recouverts.surface).toBeCloseTo(1.992, 3);
  expect(lus.some((x) => x.mur!.sansTrace)).toBe(false);
  const deux = murs(definirSeuilBaies(m, 2)!);
  expect(deux.reduce((s, x) => s + x.mur!.nonDeduites.n, 0)).toBe(12);
  expect(total(deux) - total(lus)).toBeCloseTo(21.42, 2);
  const retour = new Map(murs(importer(exporter(m))).map((x) => [x.guid, x.quantite!]));
  for (const x of lus) expect(retour.get(x.guid), x.guid).toBeCloseTo(x.quantite!, 5);
}, 300_000);
