/**
 * Q14a · témoin P.118 : les deux parties de toiture du R+3 (corpus versionné p118-demo-v819), exportées par l'Atelier
 * puis admises par la Planche. Pur : aucune base, aucun réseau.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { exporterIfc, importerModeleNatif, type JeuNatif } from "@parcours/atelier-model";
import { admettreToitsQ14, NON_EVALUE_Q14, type ToitAdmisQ14 } from "@parcours/sandbox-planche-model";

const jeu = JSON.parse(readFileSync(new URL("../data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;

describe("Q14a · toits P.118 (corpus versionné p118-demo-v819)", () => {
  const { modele } = importerModeleNatif(jeu);
  const { contenu } = exporterIfc(modele, { projet: { id: "corpus-P118", nom: "Corpus P118", code: "P118" }, revision: 1, horodatage: "2026-10-04T00:00:00" });
  const r = admettreToitsQ14(contenu);

  it("deux objets distincts, admis par leurs relations IFC, au R+3", () => {
    expect(jeu.nativeId).toBe("p118-demo-v819");
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const toits = r.toits.filter((t): t is ToitAdmisQ14 => t.etat === "admis");
    expect(r.toits).toHaveLength(2);
    expect(toits.map((t) => t.idMetier).sort()).toEqual(["EX118-parapet", "EX118-roof"]);
    for (const t of toits) {
      expect(t.typeIfc).toBe("FLAT_ROOF");
      expect(t.composition.forme).toBe("decomposee");
      if (t.composition.forme !== "decomposee") continue;
      expect(t.composition.pans).toHaveLength(1);
      expect(t.composition.relation).toMatch(/^[0-9A-Za-z_$]{22}$/);
      expect(t.niveau.altitude).toBe(13.2);
      expect(t.niveau.nom).toMatch(/^R\+3/);
    }
    // Deux toits, deux relations, deux pans : rien n'est fusionné.
    const gids = toits.flatMap((t) => (t.composition.forme === "decomposee" ? [t.globalId, t.composition.relation, ...t.composition.pans.map((p) => p.globalId)] : []));
    expect(new Set(gids).size).toBe(6);
  });

  it("promotion native refusée avec motif ; pente et épaisseur restent non évaluées", () => {
    if (!r.ok) throw new Error(r.erreur);
    const par = new Map(r.toits.map((t) => [t.idMetier, t]));
    expect(par.get("EX118-roof")).toMatchObject({ etat: "admis", type: NON_EVALUE_Q14, pente: NON_EVALUE_Q14, epaisseur: NON_EVALUE_Q14, promotion: { etat: "refusee", motif: "epaisseur-non-prouvee" } });
    expect(par.get("EX118-parapet")).toMatchObject({ etat: "admis", type: NON_EVALUE_Q14, pente: NON_EVALUE_Q14, epaisseur: NON_EVALUE_Q14, promotion: { etat: "refusee", motif: "anneau-non-representable" } });
  });
});
