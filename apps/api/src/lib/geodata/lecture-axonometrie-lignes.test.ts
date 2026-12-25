/** GEO-110 : voies et cours d'eau d'un résultat relu, sans base (couche et styles simulés). */
import { expect, it, vi } from "vitest";
import type { ContexteDiagramme, DefinitionDiagramme } from "@parcours/geodata-model";
import type { Executeur } from "./acces.js";
import { lireGeometriesQualifiees, MOTIFS_GEOMETRIE } from "./lecture-axonometrie.js";

vi.mock("../../db/client.js", () => ({ db: {}, pool: {} }));

const reference = { id: "resultat", version: "1", empreinte: "a".repeat(64), empreinteEntrees: "b".repeat(64), artefacts: [] };
const source = { coucheId: "voies", versionId: "v1", empreinte: "c".repeat(64), spatial: { repereLocal: { id: "laea-zone", transformation: { id: "laea-wgs84-zone", version: "1" } } } };
const definition = { resultats: [reference], presentation: { carte: { couches: [{ coucheId: "voies", versionId: "v1", visible: true, opacite: 1, filtre: null, style: { mode: "simple", couleur: "#1a6b70" } }] } } } as unknown as DefinitionDiagramme;
const contexte = { verdict: { reference: "verdict" }, portee: { espaceId: "e" }, couches: [{ coucheId: "voies", versionId: "v1", source, licence: "Témoin", attribution: "Témoin" }] } as unknown as ContexteDiagramme;
const db = { query: async () => ({ rows: [{ couche_id: "voies", version_id: "v1", source_id: "s", titre: "Voies d'essai", titre_source: "Témoin", producteur: "Banc" }] }) } as unknown as Executeur;
const ligne = "010200000002000000" + "0000000000000000".repeat(3) + "0000000000001440"; // (0, 0) vers (0, 5)
const lire = (objets: object[]) => lireGeometriesQualifiees(db, definition, contexte, { reference, objets }, "Diagramme");
const objet = (o: object = {}) => ({ coucheId: "voies", code: "voie-1", dimension: 1, contact: false, wkbLocal: ligne, ...o });

it("rend une voie en segments, dans le repère local, sans calcul de surface", async () => {
  const v = await lire([objet()]);
  if (v.etat !== "disponible") throw new Error(v.refus[0]!.motif);
  expect(v.geometries.couches[0]).toMatchObject({ elevation: { mode: "planimetrique" },
    objets: [{ id: "voie-1", couleur: "#1a6b70", positions: [0, 0, 0, 5], triangles: [], segments: [0, 1] }] });
});

it("un point, une voie qui touche seulement le bord ou un tracé illisible est refusé avec son motif", async () => {
  for (const [o, motif] of [[{ dimension: 0 }, "surface"], [{ dimension: 0, contact: true }, "surface"], [{ wkbLocal: ligne.slice(2) }, "decoupage"]] as const)
    expect(await lire([objet(o)])).toEqual({ etat: "indisponible", refus: [{ coucheId: "voies", titre: "Voies d'essai", motif: MOTIFS_GEOMETRIE[motif] }] });
});
