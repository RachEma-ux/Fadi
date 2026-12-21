/**
 * Compute Engine, lot B8.2c (CE-08, publication) : caractérisation de la génération des documents de l'Atelier, figée
 * avant le passage du Worker sur le protocole commun. Vues (plan, coupe, façade) et feuille du P.118 natif du dépôt :
 * empreinte SHA-256 du résultat sérialisé à clés triées et de son SVG. Toute génération hors du fil principal doit
 * rendre ces mêmes octets (`generation-hors-fil.test.ts`). Aucune donnée inventée : seulement le jeu du dépôt.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
  appliquerLot, composerFeuille, CONTRAT_COMMANDES, genererVue, importerModeleNatif, paramsDeDefinition, pt, serialisationStable, svgFeuille, svgVue,
  type Commande, type JeuNatif, type ModeleAtelier, type ParamsFeuille,
} from "@parcours/atelier-model";
import { describe, expect, it, vi } from "vitest";

// Compositions complètes du P.118 : quelques secondes quand toute la suite tourne en parallèle.
vi.setConfig({ testTimeout: 60_000 });

const JEU = JSON.parse(readFileSync(new URL("../../../../../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
const COMMANDES: Commande[] = [
  { type: "vue.creer", params: { id: "v-plan", type: "plan", titre: "Plan du RDC", echelle: 200, niveauId: "rdc" } },
  { type: "vue.creer", params: { id: "v-facade", type: "facade", titre: "Façade sud", echelle: 200, orientation: "sud" } },
  { type: "vue.creer", params: { id: "v-coupe", type: "coupe", titre: "Coupe AA", echelle: 200, ligneA: pt(-30, 5), ligneB: pt(30, 5) } },
  { type: "feuille.creer", params: { id: "f-a3", titre: "Plan et façade", numero: "A-101", format: "A3", orientation: "paysage", vues: [{ vueId: "v-plan", x: 120, y: 170 }, { vueId: "v-facade", x: 300, y: 200 }] } },
];

/** Modèle d'essai : P.118 natif et les documents ci-dessus, créés par les commandes du modèle. */
function modeleEssai(): ModeleAtelier {
  const base = importerModeleNatif(JEU).modele;
  return appliquerLot(base, { requestId: "b82c", baseRevision: 0, contract: CONTRAT_COMMANDES, label: "B8.2c", commands: COMMANDES }).etat;
}
const PROJET_ESSAI = { nom: "Escalier B et mezzanine", code: "P.118" };
const REVISION_ESSAI = 12;
const VUES_ESSAI = ["v-plan", "v-facade", "v-coupe"] as const;

const sha = (t: string) => createHash("sha256").update(t).digest("hex");
const empreinteResultat = (v: unknown) => sha(serialisationStable(v));

/** Empreintes figées sur la base `e33154be`, avant le lot. */
const FIGEES: Record<string, { resultat: string; svg: string }> = {
  "v-plan": { resultat: "1dd95104782f2fc19cbddd79d11c3268a2d5813b8553085dd724cd12920dbfe8", svg: "9be3e58da2e4f4b27203adf9f245f21429d8d54148d12ba929557bb4dd268aee" },
  "v-facade": { resultat: "fe637f9cb3fb7cc2e6967738878ef7e73a350e357a45cb2bc32a7692832bf88d", svg: "543226c4c54b1b48eba07a12a71ab156dffd3f3eed6eef08bd5c2d324491e76e" },
  "v-coupe": { resultat: "fd321b14c6a0a82fd258f0cef50dd0277703eba21e27db3462b4657ea13b07e0", svg: "16f188bea14617bcf8233b329b0118ee55891a9825ad9cb2a6b4e0da4045405b" },
  "f-a3": { resultat: "a4e99adb6b8a63b56605d1bbe5c5b717f5adf00d746b7d5f34d03f17dd975b6d", svg: "f21f328465c7cf4ae2ae2a20fb7f3446e7a5b256c8360da49ec22e3a8f6a7d09" },
};

describe("B8.2c : caractérisation de la génération des documents (P.118)", () => {
  const etat = modeleEssai();
  for (const id of VUES_ESSAI) {
    it(`vue ${id} : mêmes octets qu'avant le lot`, () => {
      const v = genererVue(etat, paramsDeDefinition(etat.definitions[id]!), id);
      expect(v.primitives.length).toBeGreaterThan(0);
      expect({ resultat: empreinteResultat(v), svg: sha(svgVue(v, REVISION_ESSAI)) }).toEqual(FIGEES[id]);
    });
  }
  it("feuille f-a3 : mêmes octets qu'avant le lot", () => {
    const p = etat.definitions["f-a3"]!.params as unknown as ParamsFeuille;
    const f = composerFeuille(etat, p, REVISION_ESSAI, PROJET_ESSAI, "f-a3");
    expect(f.vues.map((v) => v.vueId)).toEqual(["v-plan", "v-facade"]);
    expect({ resultat: empreinteResultat(f), svg: sha(svgFeuille(f)) }).toEqual(FIGEES["f-a3"]);
  });
});
