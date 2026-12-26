/** Solide exact (G3-001) : une réponse tardive ne vaut que si l'opération, le droit d'écrire et l'outil n'ont pas changé. */
import { describe, expect, it } from "vitest";
import { cleOperation, commandeCreation, raisonPerimee, type OperationPrete } from "./creation";

const operation = { entrees: { type: "revolution", angle: 360 }, sources: ["profil", "axe"], libelle: "Révolution 360°", niveauId: "n1" } as unknown as OperationPrete;
const cle = cleOperation(operation);

describe("réponse tardive du noyau exact", () => {
  it("vaut si rien n'a changé", () => expect(raisonPerimee(cle, { cle, readOnly: false })).toBeNull());
  it("ne vaut plus si l'outil est fermé, le projet en lecture seule ou l'opération changée", () => {
    expect(raisonPerimee(cle, null)).toBe("outil-ferme");
    expect(raisonPerimee(cle, { cle, readOnly: true })).toBe("lecture-seule");
    expect(raisonPerimee(cle, { cle: "", readOnly: false })).toBe("operation-changee");
  });
  it("une même géométrie venue d'autres objets ou d'un autre niveau est une autre demande", () => {
    for (const autre of [{ sources: ["profil-2", "axe"] }, { niveauId: "n2" }]) expect(cleOperation({ ...operation, ...autre } as OperationPrete)).not.toBe(cle);
  });
  it("la commande garde l'opération demandée et les résultats du noyau", () => {
    const c = commandeCreation(operation, { brep: "b", maillage: { positions: [], indices: [] }, volume: 1, aire: 2, faces: 3, moteur: "occt", versionMoteur: "1", empreinte: "e" } as never);
    expect(c).toMatchObject({ type: "solideExact.creer", params: { niveauId: "n1", nom: "Révolution 360°", empreinteBrep: "e", volume: 1, operation: { type: "revolution", sources: ["profil", "axe"] } } });
  });
});
