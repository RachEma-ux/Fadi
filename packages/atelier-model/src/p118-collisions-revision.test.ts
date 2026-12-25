/**
 * PL2-034 (LOD-2, P118-09) : bilan des collisions de P.118 rejoué sur la révision visée, celle de la façade du projet
 * retenu (révision 1, commit eec681430 : portes 11 et 12 hors de la rampe), et pas seulement sur des objets ajoutés.
 *
 * Le bilan vaut pour l'exemple du dépôt (apps/api/src/data/examples/p118-native-model.json), jamais pour la copie privée
 * de P.118 bis. Si l'exemple change, ce test tombe : rejouer le bilan, puis mettre à jour la révision attendue.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, type Commande } from "./commandes/index.js";
import { collisionsOntologies, controlesSpecification } from "./coordination.js";
import { importerModeleNatif, type JeuNatif } from "./import/natif.js";
import { collisions } from "./versions.js";

const P118 = importerModeleNatif(JSON.parse(readFileSync(new URL("../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif).modele;
const objets = Object.values(P118.objets);
const compte = (classe: string) => objets.filter((o) => o.classe === classe).length;
const lot = (commands: Commande[]) => ({ requestId: "pl2-034", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "pl2-034", commands });

describe("PL2-034 : collisions de P.118 sur la révision de façade", () => {
  it("le modèle lu est bien la révision 1 de la façade (fenêtre 22 du RDC, 1 754 objets)", () => {
    expect(objets.some((o) => o.id.includes("EX118-rdc-windows-22"))).toBe(true);
    expect(objets.length).toBe(1754);
    expect({ mur: compte("mur"), porte: compte("porte"), fenetre: compte("fenetre"), escalier: compte("escalier"), dalle: compte("dalle") })
      .toEqual({ mur: 220, porte: 84, fenetre: 127, escalier: 32, dalle: 6 });
  });

  it("bilan : aucune collision d'architecture sur 211 baies, 220 murs, 32 escaliers et 6 dalles", () => {
    expect(collisions(P118)).toEqual([]);
    // Coordination entre ontologies et spécifications : aucune ontologie active sur l'exemple, donc rien à comparer.
    // Ce n'est pas un « zéro collision » : la coordination architecture–structure reste non évaluée (backlog LOD-2).
    expect(collisionsOntologies(P118)).toEqual([]);
    expect(controlesSpecification(P118)).toEqual([]);
  });

  it("contre-épreuve : le même contrôle, sur la même révision, voit une trémie retirée", () => {
    const dalle = objets.find((o) => o.classe === "dalle" && Array.isArray((o.params as { trous?: unknown[] }).trous) && (o.params as { trous: unknown[] }).trous.length > 0);
    expect(dalle).toBeDefined();
    const e = appliquerLot(P118, lot([{ type: "objet.modifier", params: { id: dalle!.id, params: { trous: [] } } }])).etat;
    const vues = collisions(e);
    expect(vues.length).toBeGreaterThan(0);
    expect(vues.every((c) => c.type === "escalier-contre-dalle" && c.objets.includes(dalle!.id))).toBe(true);
  });
});
