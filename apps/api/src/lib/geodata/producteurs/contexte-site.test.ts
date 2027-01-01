import { describe, expect, it } from "vitest";
import { ANALYSES, NOMS_METHODES, NOMS_RUBRIQUES } from "@parcours/geodata-model";
import type { Lecture } from "./contrat.js";
import { equipements, MOTIFS_SOURCES } from "./objets-sources.js";
import { parcourir, type Troncon } from "./reseau.js";

const voie = (a: string | null, b: string | null, metres = 100, plus: Partial<Troncon> = {}): Troncon => ({ a, b, metres, duree: null, loinA: 0, loinB: metres, ...plus });
/** 100 m en 100 s. */
const VITESSE = 3.6;

describe("réseau atteint en une durée", () => {
  it("compte la part parcourue d'un tronçon entamé, et seulement les nœuds atteints", () => {
    const p = parcourir([voie("A", "B"), voie("B", "C")], "A", 150, VITESSE);
    expect(p?.metres).toBeCloseTo(150, 6);
    expect([...p!.noeuds].sort()).toEqual(["A", "B"]);
  });

  it("compte une seule fois une voie décrite dans les deux sens, même prise par ses deux bouts", () => {
    expect(parcourir([voie("A", "B"), voie("B", "A")], "A", 1000, VITESSE)?.metres).toBeCloseTo(100, 6);
    // A vers B vers C, et A vers C directement : chaque voie compte entière, jamais plus.
    const boucle = [voie("A", "B"), voie("B", "A"), voie("B", "C"), voie("C", "B"), voie("A", "C", 150), voie("C", "A", 150)];
    expect(parcourir(boucle, "A", 1000, VITESSE)?.metres).toBeCloseTo(350, 6);
  });

  it("ne remonte pas un sens interdit par le réseau", () => {
    expect(parcourir([voie("B", "A"), voie("A", "C")], "A", 1000, VITESSE)?.noeuds.has("B")).toBe(false);
  });

  it("suit les temps du réseau quand aucune vitesse n'est donnée, et refuse tout tronçon incomplet", () => {
    expect(parcourir([voie("A", "B", 100, { duree: 10 })], "A", 5, null)?.metres).toBeCloseTo(50, 6);
    expect(parcourir([voie("A", "B", 100, { duree: 10 }), voie("B", "C")], "A", 5, null)).toBeNull();
    expect(parcourir([voie("A", null)], "A", 100, VITESSE)).toBeNull();
    expect(parcourir([voie("A", "B", 0)], "A", 100, VITESSE)).toBeNull();
  });
});

describe("objets des sources", () => {
  const couche = (couverte: boolean) => ({ touche: true, code: "E04.01", sousFamille: "Santé", id: "c1", couverte, nom: "Source", edition: null, publieeLe: new Date(0), version: "v1", empreinte: "a".repeat(64), periode: null, licence: "Licence", attribution: "Producteur" });
  /** Base simulée : une couche rattachée (ou aucune), aucun objet dans la zone, un objet à 640 m. */
  const lire = (ligne: object) => equipements.lire({
    stockage: null, zone: { id: "z", revision: 1, anneaux: [], geo: "{}" },
    ex: { query: async (sql: string) => ({ rows: sql.includes("geodata_registre_sous_familles") ? [ligne] : sql.includes("count(*)") ? [] : [{ id: "c1", nom: "Musée témoin", distance: 640 }] }) },
  } as unknown as Lecture);

  it("n'écrit zéro que si la source déclare couvrir toute la zone", async () => {
    const dite = await lire(couche(true)), muette = await lire(couche(false));
    expect(dite.rubriques[0]).toMatchObject({ id: "objets-zone", valeur: 0, objet: "Santé" });
    expect(muette.rubriques[0]).toMatchObject({ id: "objets-zone", valeur: null, motif: MOTIFS_SOURCES.couverture });
    for (const r of [dite, muette]) expect(r.rubriques.find((x) => x.id === "plus-proche")).toMatchObject({ valeur: 640, unite: "m" });
  });

  it("compte toutes les couches de la dernière version d'une source, sous une seule preuve", async () => {
    const demandes: unknown[][] = [];
    const r = await equipements.lire({
      stockage: null, zone: { id: "z", revision: 1, anneaux: [], geo: "{}" },
      ex: { query: async (sql: string, p: unknown[]) => { demandes.push(p);
        return { rows: sql.includes("geodata_registre_sous_familles") ? [couche(true), { ...couche(true), id: "c2" }] : [{ id: "v1", n: 5, part: null }] }; } },
    } as unknown as Lecture);
    expect(demandes[1]![1]).toEqual(["c1", "c2"]);
    expect(r.rubriques).toMatchObject([{ id: "objets-zone", valeur: 5, sources: [{ version: "v1" }] }]);
    expect(r.rubriques[0]!.sources).toHaveLength(1);
  });

  it("une sous-famille sans source garde sa ligne et son motif", async () => {
    const r = await lire({ code: "E04.01", sousFamille: "Santé", id: null });
    expect(r.rubriques).toMatchObject([{ id: "objets-zone", valeur: null, motif: MOTIFS_SOURCES.source, objet: "Santé" }]);
  });
});

it("les neuf familles sont connues du modèle, méthodes et rubriques nommées", () => {
  for (const a of ["voirie", "hiérarchie routière", "usages des bâtiments", "équipements", "hydrographie", "activités", "contraintes", "isochrones", "accessibilité"]) expect(ANALYSES).toContain(a);
  for (const m of ["voies-zone", "batiments-zone", "objets-sources-zone", "zonages-sources-zone", "reseau-atteint-duree", "equipements-atteints-duree"]) expect(Object.hasOwn(NOMS_METHODES, m), m).toBe(true);
  for (const r of ["objets-zone", "plus-proche", "reseau-atteint", "noeud-loin", "equipements-atteints", "equipements-rattaches"]) expect(Object.hasOwn(NOMS_RUBRIQUES, r), r).toBe(true);
});
