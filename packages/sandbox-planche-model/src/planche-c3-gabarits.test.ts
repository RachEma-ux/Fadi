/** C3.5c — Gabarits de l'unité de vie : rien d'évalué sans dimension ni source, « tient » seulement quand le dessin le prouve. */
import { describe, expect, it } from "vitest";
import { type Modele, ajouterFaceContour, ajouterRectangle, boiteOccurrence, deplacer, grouper, modeleVide, modifierDefinition, pousserTirer, tourner } from "./geometrie-libre.js";
import { creerLocal } from "./locaux.js";
import { csvGabarits, designerLocal, lireGabarits, plusGrandCercle, releverGabarits, saisirGabarit } from "./planche-c3-gabarits.js";
import { v3 } from "./vecteur.js";

const ok = <T extends { ok: boolean }>(r: T): Extract<T, { ok: true }> => {
  if (!r.ok) throw new Error(JSON.stringify(r));
  return r as Extract<T, { ok: true }>;
};
const nouvelles = (a: Modele, b: Modele) => Object.keys(b.racine.faces).filter((f) => !a.racine.faces[f]);
/** Boîte groupée, dessinée loin du local puis posée : coin bas, dimensions, classe et nom. */
function boite(m: Modele, [x, y, z]: number[], [l, p, h]: number[], classe?: string, nom?: string): { m: Modele; id: string } {
  const r = ajouterRectangle(m, v3(x! + 100, y!, 50), v3(l!, 0, 0), v3(0, p!, 0)).modele;
  const s = pousserTirer(r, nouvelles(m, r)[0]!, h!).modele;
  const g = grouper(s, nouvelles(m, s));
  const b = boiteOccurrence(g.modele, g.occurrence)!;
  let n = deplacer(g.modele, [g.occurrence], v3(-100, 0, z! - b.min.z)).modele;
  const def = n.racine.occurrences[g.occurrence]!.definition;
  if (classe) n = modifierDefinition(n, def, { classeIfc: { classe } }).modele;
  if (nom) n = modifierDefinition(n, def, { nom }).modele;
  return { m: n, id: g.occurrence };
}
/** Local de 4 × 3 m, posé à 0. */
function chambre(l = 4, p = 3) {
  const vide = modeleVide();
  const r = ajouterRectangle(vide, v3(0, 0, 0), v3(l, 0, 0), v3(0, p, 0)).modele;
  const c = ok(creerLocal(r, nouvelles(vide, r)[0]!, { numero: "12", nom: "Chambre" }));
  return { m: c.modele, local: c.id };
}
const saisir = (m: Modele, cercle: number | null, cote: number | null = null, pied: number | null = null) => {
  let n = m;
  for (const [g, d] of [["cercle", cercle], ["lit-cote", cote], ["lit-pied", pied]] as const) if (d !== null) n = saisirGabarit(n, g, { dimension: d, source: "Essai" })!;
  return n;
};
const resultats = (m: Modele, local: string, lit: string | null = null) => releverGabarits(designerLocal(m, local, { lit })!)!.lignes[0]!.resultats;

describe("gabarits de l'unité de vie", () => {
  it("n'évalue rien sans dimension, puis sans source", () => {
    const x = chambre();
    expect(releverGabarits(x.m)).toMatchObject({ lignes: [], aRevoir: 0, nonEvalues: 0 });
    expect(resultats(x.m, x.local)).toMatchObject([{ etat: "non-evalue", motif: "dimension", mesure: null }]);
    expect(resultats(saisirGabarit(x.m, "cercle", { dimension: 1, source: "  " })!, x.local)).toMatchObject([{ etat: "non-evalue", motif: "source" }]);
    expect(saisirGabarit(x.m, "cercle", { dimension: 0, source: "Essai" })).toBeNull();
    expect(saisirGabarit(x.m, "cercle", { dimension: 11, source: "Essai" })).toBeNull();
  });

  it("trouve le plus grand cercle au millimètre, à la limite exacte aussi", () => {
    const x = chambre();
    expect(resultats(saisir(x.m, 3), x.local)).toMatchObject([{ etat: "tient" }]);
    const [r] = resultats(saisir(x.m, 3.01), x.local);
    expect(r).toMatchObject({ etat: "ne-tient-pas" });
    expect(Math.abs(r!.mesure! - 3)).toBeLessThan(2e-3);
    expect(r!.forme.length).toBe(48);
  });

  it("contourne ce qui est posé, passe sous ce qui est suspendu", () => {
    const x = chambre();
    // Armoire de 1 m sur toute la largeur : il reste 3 × 3, moins un poteau au milieu.
    const pose = boite(x.m, [0, 0, 0], [2, 3, 2], "IfcFurniture");
    expect(resultats(saisir(pose.m, 2), x.local)).toMatchObject([{ etat: "tient" }]);
    expect(resultats(saisir(pose.m, 2.1), x.local)).toMatchObject([{ etat: "ne-tient-pas" }]);
    const haut = boite(x.m, [0, 0, 2], [2, 3, 0.5], "IfcFurniture");
    expect(resultats(saisir(haut.m, 3), x.local)).toMatchObject([{ etat: "tient" }]);
  });

  it("ne compte pas les portes et refuse de juger devant un objet sans classe ou une face seule", () => {
    const x = chambre();
    expect(resultats(saisir(boite(x.m, [1, 1, 0], [1, 0.1, 2], "IfcDoor").m, 3), x.local)).toMatchObject([{ etat: "tient" }]);
    const inconnu = boite(x.m, [1, 1, 0], [0.5, 0.5, 1], undefined, "Coffre");
    expect(resultats(saisir(inconnu.m, 0.5), x.local)).toMatchObject([{ etat: "non-evalue", motif: "objet-sans-classe", nom: "Coffre", mesure: null }]);
    const cloison = ajouterFaceContour(x.m, [v3(2, 0.5, 0), v3(2, 2.5, 0), v3(2, 2.5, 2), v3(2, 0.5, 2)], v3(1, 0, 0)).modele;
    expect(resultats(saisir(cloison, 0.5), x.local)).toMatchObject([{ etat: "non-evalue", motif: "face-seule" }]);
  });

  it("un local en L : le cercle est cherché dans l'angle, pas au centre de l'emprise", () => {
    const s = { exterieur: [v3(0, 0, 0), v3(4, 0, 0), v3(4, 1, 0), v3(1, 1, 0), v3(1, 4, 0), v3(0, 4, 0)], trous: [], emprises: [] };
    const c = plusGrandCercle(s)!;
    // Cercle tangent aux deux murs et au coin rentrant : r = √2 (√2 − 1) … r (1 + 1/√2) = 1 × √2 / √2.
    expect(Math.abs(c.rayon - 1 / (1 + Math.SQRT1_2))).toBeLessThan(1e-3);
  });

  it("mesure les trois passages du lit et nomme ce qui ferme le plus étroit", () => {
    const x = chambre();
    // Lit de 1,40 × 2,00, tête contre la paroi du bas ; à gauche en partant de la tête, le côté x = 0.
    const lit = boite(x.m, [1, 0, 0], [1.4, 2, 0.5], "IfcFurniture", "Lit");
    const g = saisir(lit.m, null, 0.9, 1);
    expect(resultats(g, x.local, lit.id)).toMatchObject([
      { controle: "cercle", etat: "non-evalue", motif: "dimension" },
      { controle: "gauche", etat: "tient" }, { controle: "droite", etat: "tient" }, { controle: "pied", etat: "tient" },
    ]);
    const mesures = resultats(g, x.local, lit.id).slice(1).map((r) => Math.round(r.mesure! * 1000));
    expect(mesures).toEqual([1000, 1600, 1000]);
    const chevet = boite(g, [0.42, 0.2, 0], [0.2, 0.3, 0.5], "IfcFurniture", "Chevet");
    expect(resultats(chevet.m, x.local, lit.id)[1]).toMatchObject({ controle: "gauche", etat: "ne-tient-pas", nom: "Chevet" });
    expect(resultats(chevet.m, x.local, lit.id)[1]!.mesure).toBeCloseTo(0.38, 6);
  });

  it("un objet qui chevauche le lit ferme les passages qu'il couvre ; un objet qui s'arrête à son bord n'en ferme aucun de l'autre côté", () => {
    const x = chambre();
    const lit = boite(x.m, [1, 0, 0], [1.4, 2, 0.5], "IfcFurniture", "Lit");
    const g = saisir(lit.m, null, 0.3, 0.3);
    const lire = (coin: number[], taille: number[]) => resultats(boite(g, coin, taille, "IfcFurniture", "Meuble").m, x.local, lit.id).slice(1).map((r) => [Math.round(r.mesure! * 1000), r.nom]);
    // Il couvre le lit et tout ce qui l'entoure sur 0,60 à 0,80 m.
    expect(lire([0.2, 0, 0], [3, 2.6, 0.5])).toEqual([[0, "Meuble"], [0, "Meuble"], [0, "Meuble"]]);
    // Posé sous le lit, il finit exactement à ses bords.
    expect(lire([1, 0, 0], [1.4, 2, 0.3])).toEqual([[1000, null], [1600, null], [1000, null]]);
    // Contre le côté gauche, il ne ferme que lui.
    expect(lire([0.6, 0.5, 0], [0.4, 0.5, 0.5])).toEqual([[0, "Meuble"], [1600, null], [1000, null]]);
  });

  it("tourné de 90°, garde sa gauche et sa droite", () => {
    const x = chambre(3, 4);
    const lit = boite(x.m, [0, 1, 0], [2, 1.4, 0.5], "IfcFurniture", "Lit");
    // Tête contre x = 0, pied vers +x : la gauche regarde +y.
    const r = resultats(saisir(lit.m, null, 0.5, 0.5), x.local, lit.id);
    expect(r.slice(1).map((y) => Math.round(y.mesure! * 1000))).toEqual([1600, 1000, 1000]);
  });

  it("sans tête reconnue, hors du local ou retiré : non évalué, avec sa raison", () => {
    const x = chambre();
    const milieu = boite(x.m, [1, 0.5, 0], [1.4, 2, 0.5], "IfcFurniture");
    expect(resultats(saisir(milieu.m, null, 0.5, 0.5), x.local, milieu.id)[1]).toMatchObject({ etat: "non-evalue", motif: "tete-du-lit" });
    const dehors = boite(x.m, [10, 0, 0], [1.4, 2, 0.5], "IfcFurniture");
    expect(resultats(saisir(dehors.m, null, 0.5, 0.5), x.local, dehors.id)[3]).toMatchObject({ etat: "non-evalue", motif: "lit-absent" });
    const lit = boite(x.m, [1, 0, 0], [1.4, 2, 0.5], "IfcFurniture");
    const penche = tourner(lit.m, [lit.id], v3(0, 0, 0), v3(0, 1, 0), -0.01).modele;
    expect(resultats(saisir(penche, null, 0.5, 0.5), x.local, lit.id)[1]).toMatchObject({ etat: "non-evalue" });
  });

  it("désigne, compte et retire ; un local supprimé reste dit", () => {
    const x = chambre();
    expect(designerLocal(x.m, "absent", { lit: null })).toBeNull();
    expect(designerLocal(x.m, x.local, { lit: "absent" })).toBeNull();
    const d = designerLocal(saisir(x.m, 3.5), x.local, { lit: null })!;
    expect(releverGabarits(d)).toMatchObject({ aRevoir: 1, nonEvalues: 0, lignes: [{ numero: "12", nom: "Chambre", usage: null }] });
    const csv = csvGabarits(releverGabarits(d)!, {
      entetes: ["Numéro"], controles: { cercle: "Cercle", gauche: "G", droite: "D", pied: "P" }, absent: "absent", reserve: "Non contrôlés",
      etats: { tient: "Tient", "ne-tient-pas": "Ne tient pas", "non-evalue": "Non évalué" }, motif: () => "",
    });
    expect(csv.split("\r\n").slice(1)).toEqual([expect.stringMatching(/^12;Chambre;;Cercle;3,5;Essai;(3|2,999);Ne tient pas;;$/), "Non contrôlés", ""]);
    const sans = { ...d, annotations: { ...d.annotations!, locaux: {} } };
    expect(releverGabarits(sans)).toMatchObject({ nonEvalues: 1, lignes: [{ numero: null, resultats: [{ motif: "contour" }] }] });
    expect(lireGabarits(designerLocal(d, x.local, null)!)!.locaux).toEqual([]);
  });
});
