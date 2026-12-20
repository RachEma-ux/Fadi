import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CONTRAT_COMMANDES, appliquerLot, type Commande } from "./commandes/index.js";
import { csvTableau, genererTableau, rapportQuantitesHtml } from "./documents/tableaux.js";
import { csvQuantites } from "./echanges/plan.js";
import { importerModeleNatif, type JeuNatif } from "./import/natif.js";
import { modeleVide, objetsDeClasse, type ModeleAtelier } from "./modele.js";
import { detailsTrousDalles, quantites } from "./quantites.js";
import { m, pt } from "./unites.js";

const rect = (x: number, y: number, l: number, h: number) => [pt(x, y), pt(x+l, y), pt(x+l, y+h), pt(x, y+h)];
const a = rect(0.5, 0.5, 1, 2);
const b = rect(2, 0.5, 1, 1);
const c = rect(2.5, 2, 1, 1);
const appliquer = (etat: ModeleAtelier, requestId: string, ...commands: Commande[]) =>
  appliquerLot(etat, { requestId, baseRevision: 0, contract: CONTRAT_COMMANDES, label: requestId, commands });
const dalle = (...trous: typeof a[]) => appliquer(modeleVide(), "créer-dalle",
  { type: "niveau.creer", params: { id: "n", nom: "Rez", elevation: 0, hauteur: 3 } },
  { type: "dalle.creer", params: { id: "d", niveauId: "n", nom: "Dalle test", contour: rect(0, 0, 4, 5), trous, epaisseur: m(0.2) } },
).etat;

describe("LOD-4, projection des trous de dalle", () => {
  it("20 m² bruts, 2 m² de vide, 18 m² nets, sans fonction déduite ni écriture", () => {
    const etat = dalle(a);
    const avant = structuredClone(etat);
    const r = detailsTrousDalles(etat);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ dalleId: "d", dalleNom: "Dalle test", niveauId: "n", niveauNom: "Rez", aireBrute: 20, aireVides: 2, aireNette: 18,
      trous: [{ rang: 1, aireProjetee: 2, fonction: null }] });
    expect(quantites(etat).totaux.aireDalles).toBe(18);
    expect(detailsTrousDalles(JSON.parse(JSON.stringify(etat)))).toEqual(r);
    expect(etat).toEqual(avant);
  });

  it("deux trous, remplacement de même aire, retrait et inverse natif", () => {
    const etat = dalle(a, b);
    const avant = detailsTrousDalles(etat);
    expect(avant[0]).toMatchObject({ aireVides: 3, aireNette: 17, trous: [{ rang: 1, fonction: null }, { rang: 2, fonction: null }] });
    const modif = appliquer(etat, "remplacement", { type: "objet.modifier", params: { id: "d", params: { trous: [a, c] } } });
    const apres = detailsTrousDalles(modif.etat);
    expect(apres[0]?.trous[0]).toEqual(avant[0]?.trous[0]);
    expect(apres[0]?.trous[1]).toMatchObject({ rang: 2, aireProjetee: 1, fonction: null });
    expect(apres[0]?.trous[1]?.empreinteContour).not.toBe(avant[0]?.trous[1]?.empreinteContour);
    expect(apres[0]?.aireNette).toBe(17);
    expect(detailsTrousDalles(appliquer(modif.etat, "annuler", modif.inverse).etat)).toEqual(avant);
    const retrait = appliquer(etat, "retrait", { type: "objet.modifier", params: { id: "d", params: { trous: [] } } });
    expect(detailsTrousDalles(retrait.etat)).toEqual([]);
    expect(quantites(retrait.etat).totaux.aireDalles).toBe(20);
  });

  it("la sous-section ne modifie ni le total de la synthèse ni les deux CSV historiques", () => {
    const etat = dalle(a, b);
    const autre = dalle(a, c);
    const t = genererTableau(etat, "synthese");
    expect(t.total?.[9]).toBe(17);
    expect(t.sousSections?.[0]?.lignes).toEqual([
      ["Rez", "Dalle test (d)", "", 20, 3, 17, "", "", ""],
      ["Rez", "Dalle test (d)", expect.any(String), "", "", "", 2, null, ""],
      ["Rez", "Dalle test (d)", expect.any(String), "", "", "", 1, null, ""],
    ]);
    expect(t.sousSections?.[0]?.total).toBeNull();
    const t2 = genererTableau(autre, "synthese");
    expect(t2.empreinte).toBe(t.empreinte); // Feuilles/CSV ne voient pas ce détail.
    const projet = { nom: "Témoin", code: "T" };
    const empreinteRapport = (m: ModeleAtelier) => rapportQuantitesHtml(m, projet, 1).match(/empreinte ([0-9a-f]+)\./)?.[1];
    expect(empreinteRapport(autre)).toMatch(/^[0-9a-f]{16}$/);
    expect(empreinteRapport(autre)).not.toBe(empreinteRapport(etat));
    expect(csvTableau(t2)).toBe(csvTableau(t));
    expect(csvTableau(t)).not.toContain("Trous de dalle");
    expect(csvQuantites(autre)).toBe(csvQuantites(etat));
    expect(rapportQuantitesHtml(etat, { nom: "Témoin", code: "T" }, 1))
      .toMatch(/Dalles \(aire nette\)[\s\S]+Trous de dalle[\s\S]+non évaluée/);
    expect(genererTableau(dalle(), "synthese")).not.toHaveProperty("sousSections");
  });

  it("hors dalle et recouvrement : signalés sans aire fiable, net historique 10 m² intact", () => {
    const etat = appliquer(modeleVide(), "dalle-contours-incoherents",
      { type: "niveau.creer", params: { id: "n", nom: "Rez", elevation: 0, hauteur: 3 } },
      { type: "dalle.creer", params: { id: "d", niveauId: "n", contour: rect(0, 0, 4, 4), epaisseur: m(.2), usage: "plancher",
        trous: [rect(5,5,1,2), rect(.5,.5,1,2), rect(1,1,1,2)] } },
    ).etat;
    expect(quantites(etat).totaux.aireDalles).toBe(10);
    expect(quantites(etat).niveaux[0]?.dalles.parUsage?.plancher?.aireNette).toBe(10);
    expect(detailsTrousDalles(etat)[0]).toMatchObject({ aireBrute: 16, aireVides: null, aireNette: null, trous: [
      { rang: 1, aireProjetee: null, fonction: null, anomalies: ["hors-dalle"] },
      { rang: 2, aireProjetee: null, fonction: null, anomalies: ["recouvrement"] },
      { rang: 3, aireProjetee: null, fonction: null, anomalies: ["recouvrement"] },
    ] });
    const tableau = genererTableau(etat, "synthese");
    expect(tableau.total?.[9]).toBe(10);
    expect(tableau.sousSections?.[0]?.lignes[0]?.slice(3, 6)).toEqual([16, null, null]);
    expect(rapportQuantitesHtml(etat, { nom: "Témoin", code: "T" }, 1)).toContain("Trou hors dalle ou en contact avec son bord");
  });

  it("l'hôte concave refuse une arête qui sort, même si les sommets sont tous dedans", () => {
    const contour = [pt(0,0), pt(6,0), pt(6,6), pt(4,6), pt(4,2), pt(2,2), pt(2,6), pt(0,6)];
    const etat = appliquer(modeleVide(), "dalle-concave",
      { type: "niveau.creer", params: { id: "n", nom: "Rez", elevation: 0, hauteur: 3 } },
      { type: "dalle.creer", params: { id: "d", niveauId: "n", contour, epaisseur: m(.2), trous: [rect(1,3,4,1), rect(.5,.5,1,.5)] } },
    ).etat;
    expect(detailsTrousDalles(etat)[0]).toMatchObject({ aireVides: null, aireNette: null, trous: [
      { aireProjetee: null, anomalies: ["hors-dalle"] }, { aireProjetee: .5, anomalies: [] },
    ] });
  });

  it("P.118 natif : 5 dalles trouées et 20 contours, la toiture trouée hors lot", () => {
    const jeu = JSON.parse(readFileSync(new URL("../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
    const etat = importerModeleNatif(jeu).modele;
    const r = detailsTrousDalles(etat);
    expect(objetsDeClasse(etat, "dalle")).toHaveLength(6);
    expect(objetsDeClasse(etat, "toiture").filter(o => o.params.trous.length)).toHaveLength(1);
    expect(r).toHaveLength(5);
    expect(r.map(dalle => dalle.trous.length)).toEqual([4, 4, 4, 4, 4]);
    const trous = r.flatMap(dalle => dalle.trous);
    expect(trous.every(trou => trou.fonction === null)).toBe(true);
    const nonEvalues = trous.filter(trou => trou.aireProjetee === null);
    expect(nonEvalues).toHaveLength(4);
    expect(nonEvalues.every(trou => trou.anomalies.includes("hote-invalide"))).toBe(true);
    expect(genererTableau(etat, "synthese").sousSections?.[0]?.lignes).toHaveLength(25);
    expect(quantites(etat).niveaux.map(n => n.dalles.aireNette)).toEqual([673, 635.084348, 340.84719, 636.675173, 636.675173, 636.675173]);
    expect(quantites(etat).totaux.aireDalles).toBe(3558.957057);
  });
});

describe("Q04 · qualification du périmètre, sans corriger la source", () => {
  it("un témoin d’hôte explicite relu conserve quatre trous et les déduit une seule fois", () => {
    const modele = dalle(rect(.5, .5, 1, 1), rect(2, .5, 1, 1), rect(.5, 2, 1, 1), rect(2, 2, 1, 1));
    const copie = JSON.parse(JSON.stringify(modele)) as ModeleAtelier;
    const r = detailsTrousDalles(copie);
    expect(r[0]).toMatchObject({ aireBrute: 20, aireVides: 4, aireNette: 16 });
    expect(r[0]?.motifsHote).toBeUndefined();
    expect(r[0]?.trous.map((t) => [t.aireProjetee, t.fonction])).toEqual([[1, null], [1, null], [1, null], [1, null]]);
  });

  it("P.118 : refuse le seul hôte invalide, sans refaire son tracé, attribuer de fonction, modifier les seize autres trous ou réécrire les métrés", () => {
    const jeu = JSON.parse(readFileSync(new URL("../../../apps/api/src/data/examples/p118-native-model.json", import.meta.url), "utf8")) as JeuNatif;
    const modele = importerModeleNatif(jeu).modele;
    const avant = JSON.stringify(modele);
    const csvAvant = csvQuantites(modele);
    const tableauAvant = csvTableau(genererTableau(modele, "synthese"));
    const r = detailsTrousDalles(modele);
    const hotesNE = r.filter((d) => d.motifsHote);
    expect(hotesNE.length).toBe(1);
    const hote = hotesNE[0]!;
    expect(hote.motifsHote).toEqual(["segment-sous-tolerance", "contact-non-adjacent"]);
    expect(hote.aireBrute).toBeNull();
    expect(hote.aireVides).toBeNull();
    expect(hote.aireNette).toBeNull();
    expect(hote.trous.length).toBe(4);
    expect(hote.trous.every((t) => t.fonction === null && t.aireProjetee === null
      && t.anomalies.length === 1 && t.anomalies[0] === "hote-invalide")).toBe(true);
    const autres = r.filter((d) => !d.motifsHote);
    expect(autres.flatMap((d) => d.trous).length).toBe(16);
    expect(autres.every((d) => d.aireNette !== null && d.trous.every((t) => t.fonction === null && t.anomalies.length === 0))).toBe(true);
    const rapport = rapportQuantitesHtml(modele, { nom: "Témoin", code: "T" }, 1);
    expect(rapport.includes("Contour d’hôte approuvé et révision de la source requis.")).toBe(true);
    expect(JSON.stringify(modele) === avant).toBe(true);
    expect(csvQuantites(modele) === csvAvant).toBe(true);
    expect(csvTableau(genererTableau(modele, "synthese")) === tableauAvant).toBe(true);
  });
});
