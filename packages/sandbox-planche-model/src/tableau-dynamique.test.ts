/** (DC-2) Tableau des valeurs d'un composant dynamique : les résultats du redessin, l'erreur à sa ligne, lecture seule. */
import { describe, expect, it } from "vitest";
import { type LigneTableauDynamique, boiteDefinition, definirDynamique, estAvisDynamique, tableauDynamique } from "./composants-dynamiques.js";
import { canoniquePlanche } from "./delta.js";
import { type Id, type Modele, type RegleDynamique, ajouterRectangle, grouper, modeleVide, pousserTirer } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

/** Étagère de 1,80 m : une tablette de 1 × 0,30 × 0,02 m, posée sous les règles données. */
function etagere(regles: (tablette: Id) => RegleDynamique[], hauteur = "1,8 m"): { m: Modele; def: Id; tablette: Id } {
  let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 0.3, 0)).modele;
  m = pousserTirer(m, Object.keys(m.racine.faces)[0]!, 0.02).modele;
  const p = grouper(m, [...Object.keys(m.racine.aretes), ...Object.keys(m.racine.faces)], { genre: "composant", nom: "Tablette" });
  const e = grouper(p.modele, [p.occurrence], { genre: "composant", nom: "Étagère" });
  const tablette = Object.keys(e.modele.definitions[e.definition]!.contenu.occurrences)[0]!;
  const parametres = [{ nom: "Hauteur", valeur: hauteur, option: { libelle: "Hauteur" } }, { nom: "Porte", valeur: "Oui", option: { libelle: "Porte" } }, { nom: "Utile", valeur: "=Hauteur-0.02" }];
  return { m: definirDynamique(e.modele, e.definition, { parametres, regles: regles(tablette) }).modele, def: e.definition, tablette };
}
const bonnes = (objet: Id): RegleDynamique[] => [
  { objet, attribut: "LenX", formule: "=Hauteur/2" },
  { objet, attribut: "Copies", formule: "=CEILING(Utile/0.4,1)" },
  { objet, attribut: "Z", formule: "=Copy*Utile/CEILING(Utile/0.4,1)" },
  { objet, attribut: "Hidden", formule: '=IF(Porte="Oui",0,1)' },
];
const ligne = (l: readonly LigneTableauDynamique[], nom: string) => l.find((x) => (x.attribut ?? x.nom) === nom)!;
const cles = (l: LigneTableauDynamique) => l.erreurs.map((e) => e.cle);

describe("DC-2 : tableau des valeurs", () => {
  it("donne les paramètres puis les règles, avec les valeurs posées dans le dessin", () => {
    const { m, def, tablette } = etagere(bonnes);
    const avant = canoniquePlanche(m);
    const l = tableauDynamique(m, def);
    expect(l.map((x) => x.attribut ?? x.nom)).toEqual(["Hauteur", "Porte", "Utile", "LenX", "Copies", "Z", "Hidden"]);
    expect(l.flatMap((x) => x.erreurs)).toEqual([]);
    expect([ligne(l, "Hauteur"), ligne(l, "Porte")].map((x) => [x.saisie, ...x.resultats])).toEqual([["1,8 m", 1.8], ["Oui", "Oui"]]);
    expect(ligne(l, "Utile").resultats[0]).toBeCloseTo(1.78);
    expect(ligne(l, "LenX")).toMatchObject({ objet: tablette, nom: "Tablette", saisie: "=Hauteur/2" });
    // « Copies 5 » : cinq en plus de l'original, donc six tablettes, et une hauteur par tablette.
    expect(ligne(l, "Copies").resultats).toEqual([5]);
    const os = m.definitions[def]!.contenu.occurrences;
    expect(Object.keys(os)).toHaveLength(6);
    const poses = [tablette, ...m.definitions[def]!.dynamique!.copies![tablette]!].map((id) => os[id]!.transformation[11]!);
    expect(ligne(l, "Z").resultats).toHaveLength(6);
    ligne(l, "Z").resultats.forEach((v, k) => expect(v).toBeCloseTo(poses[k]!));
    const boite = boiteDefinition(m, def)!;
    expect(ligne(l, "LenX").resultats.every((v) => Math.abs((v as number) - (boite.max.x - boite.min.x)) < 1e-9)).toBe(true);
    expect(canoniquePlanche(m)).toBe(avant);
  });
  it("met chaque erreur à sa ligne, sans toucher aux autres", () => {
    const { m, def } = etagere((objet) => [
      { objet, attribut: "X", formule: "=1/0" },
      { objet, attribut: "Y", formule: "=Parent!X" },
      { objet, attribut: "Z", formule: "0,5 m" },
      { objet, attribut: "LenX", formule: "=-1" },
      { objet, attribut: "Copies", formule: "=2.5" },
      { objet, attribut: "Material", formule: "Chêne" },
      { objet: "o999", attribut: "X", formule: "0" },
    ]);
    const l = tableauDynamique(m, def);
    const parAttribut = Object.fromEntries(l.filter((x) => x.objet !== "o999" && x.attribut).map((x) => [x.attribut, cles(x)]));
    expect(parAttribut).toMatchObject({ X: ["division"], Z: [], LenX: ["longueur"], Copies: ["copies"], Material: ["matiere"] });
    expect(parAttribut.Y).toHaveLength(1);
    expect(ligne(l, "X").resultats).toEqual([]);
    expect(ligne(l, "Z").resultats).toEqual([0.5]);
    expect(ligne(l, "Copies").resultats).toEqual([2.5]);
    expect(l.find((x) => x.objet === "o999")).toMatchObject({ resultats: [], erreurs: [{ cle: "objet" }] });
  });
  it("un paramètre en erreur est dit à sa ligne ; les règles, non calculées, restent sans résultat ni fausse erreur", () => {
    const { m, def } = etagere(bonnes, "=Inconnu");
    const l = tableauDynamique(m, def);
    expect(cles(ligne(l, "Hauteur"))).toEqual(["nom"]);
    expect(ligne(l, "Porte").resultats).toEqual(["Oui"]);
    for (const x of l.filter((y) => y.objet !== null)) expect(x).toMatchObject({ resultats: [], erreurs: [] });
  });
  it("une longueur refusée par l'option d'un composant contenu est dite à la règle qui la demande", () => {
    const { m, def } = etagere(bonnes);
    const o = Object.keys(m.racine.occurrences)[0]!;
    const e = grouper(m, [o], { genre: "composant", nom: "Meuble" });
    const interieur = Object.keys(e.modele.definitions[e.definition]!.contenu.occurrences)[0]!;
    // L'étagère reçoit LenZ par une option qui n'admet que 1,80 m.
    const a = e.modele.definitions[def]!;
    const recoit = definirDynamique(e.modele, def, { ...a.dynamique!, parametres: [...a.dynamique!.parametres.map((p) => (p.nom === "Hauteur" ? { nom: "Hauteur", valeur: "=LenZ" } : p)), { nom: "LenZ", valeur: "1.8 m", option: { libelle: "Hauteur", choix: [{ libelle: "Standard", valeur: "1.8 m" }] } }] }).modele;
    const r = definirDynamique(recoit, e.definition, { parametres: [], regles: [{ objet: interieur, attribut: "LenZ", formule: "2,5 m" }, { objet: interieur, attribut: "X", formule: "0" }] });
    expect(r.erreurs.filter((x) => !estAvisDynamique(x)).map((x) => x.cle)).toEqual(["longueur-choix"]);
    const l = tableauDynamique(r.modele, e.definition);
    expect(l.map((x) => [x.attribut, cles(x)])).toEqual([["LenZ", ["longueur-choix"]], ["X", []]]);
  });
  it("un composant ordinaire n'a pas de tableau", () => {
    const { m, def } = etagere(bonnes);
    expect(tableauDynamique(m, m.definitions[def]!.contenu.occurrences[Object.keys(m.definitions[def]!.contenu.occurrences)[0]!]!.definition)).toEqual([]);
    expect(tableauDynamique(m, "absent")).toEqual([]);
  });
});
