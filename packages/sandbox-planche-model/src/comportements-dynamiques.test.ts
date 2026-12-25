/** (DC-3) Fiches « Répéter », « Montrer ou cacher », « Réagir au clic » : aller-retour avec les règles, formule manuelle intacte. */
import { describe, expect, it } from "vitest";
import { type Comportement, type ComportementRepeter, ecrireComportement, effetComportement, formulesComportement, lireComportements, retirerComportement } from "./comportements-dynamiques.js";
import { cliquerDynamique, definirDynamique, evaluerParametres } from "./composants-dynamiques.js";
import { canoniquePlanche } from "./delta.js";
import { type ComposantDynamique, type Id, type Modele, ajouterRectangle, grouper, modeleVide, pousserTirer } from "./geometrie-libre.js";
import { v3 } from "./vecteur.js";

/** Étagère de 1,80 m, une tablette de 1 × 0,30 × 0,02 m, sans règle. */
function etagere(hauteur = "1.8 m"): { m: Modele; def: Id; objet: Id; dyn: ComposantDynamique } {
  let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 0.3, 0)).modele;
  m = pousserTirer(m, Object.keys(m.racine.faces)[0]!, 0.02).modele;
  const p = grouper(m, [...Object.keys(m.racine.aretes), ...Object.keys(m.racine.faces)], { genre: "composant", nom: "Tablette" });
  const e = grouper(p.modele, [p.occurrence], { genre: "composant", nom: "Étagère" });
  const dyn: ComposantDynamique = { parametres: [
    { nom: "Hauteur", valeur: hauteur, option: { libelle: "Hauteur" } },
    { nom: "Porte", valeur: "Oui", option: { libelle: "Porte", choix: [{ libelle: "Avec", valeur: "Oui" }, { libelle: "Sans", valeur: "Non" }] } },
  ], regles: [] };
  return { m: definirDynamique(e.modele, e.definition, dyn).modele, def: e.definition, objet: Object.keys(e.modele.definitions[e.definition]!.contenu.occurrences)[0]!, dyn };
}
const ecrire = (dyn: ComposantDynamique, c: Comportement, ancien: Comportement | null = null): ComposantDynamique => {
  const r = ecrireComportement(dyn, c, ancien);
  if (!r.ok) throw new Error(r.occupes.join());
  return r.dyn;
};
const repeter = (objet: Id, x: Partial<ComportementRepeter> = {}): ComportementRepeter => ({ type: "repeter", objet, direction: "Z", longueur: "Hauteur", ecart: 0.4, debut: null, fin: 0.02, ...x });

describe("DC-3 : fiche et règles", () => {
  it("chaque fiche se relit à l'identique, quels que soient les retraits, la direction et les valeurs", () => {
    const { objet, dyn } = etagere();
    const fiches: Comportement[] = [
      ...(["X", "Y", "Z"] as const).flatMap((direction) => [[null, null], [0.1, null], [null, 0.02], [0.1, 0.02], [0.1, 0.1]].map(([debut, fin]) => repeter(objet, { direction, debut: debut!, fin: fin! }))),
      { type: "montrer", objet, parametre: "Porte", valeur: "Oui" }, { type: "montrer", objet, parametre: "Hauteur", valeur: 1.8 }, { type: "montrer", objet, parametre: "Hauteur", valeur: -0.5 }, { type: "montrer", objet, parametre: "Porte", valeur: 'Dit "A; b", \\ C' },
      { type: "clic", parametre: "Porte", valeurs: ["Oui", "Non"] }, { type: "clic", parametre: "Hauteur", valeurs: [1.8, 2.4] }, { type: "clic", parametre: "Porte", valeurs: ['a, "b"', "c; (d"] },
    ];
    for (const c of fiches) expect(lireComportements(ecrire(dyn, c))).toEqual([c]);
  });

  it("relit une formule de même sens écrite autrement : espaces, casse, sans arrondi", () => {
    const { objet, dyn } = etagere();
    const lus = lireComportements({ ...dyn, regles: [
      { objet, attribut: "Copies", formule: "= ceiling( (Hauteur - 0.02) / 0.4 ; 1 )" }, { objet, attribut: "Z", formule: "=Copy*(hauteur-0.02)/CEILING((Hauteur-0.02)/0.4,1)" }, { objet, attribut: "Hidden", formule: '=IF(Porte = "Oui", 0, 1)' },
    ], surClic: 'ALTER("porte","Oui","Non")' });
    expect(lus).toEqual([repeter(objet), { type: "montrer", objet, parametre: "Porte", valeur: "Oui" }, { type: "clic", parametre: "Porte", valeurs: ["Oui", "Non"] }]);
  });

  it("une formule écrite à la main reste une formule, et aucune fiche ne la remplace", () => {
    const { objet, dyn } = etagere();
    const main: ComposantDynamique = { ...dyn, regles: [{ objet, attribut: "Copies", formule: "=INT(Hauteur/0.4)" }, { objet, attribut: "Z", formule: "=Copy*0.4" }, { objet, attribut: "Hidden", formule: "=IF(Absent=1,0,1)" }], surClic: 'ALTER("Porte","Oui","Non","Autre")' };
    expect(lireComportements(main)).toEqual([
      { type: "formule", genre: "repeter", objet, formule: "=INT(Hauteur/0.4)" }, { type: "formule", genre: "montrer", objet, formule: "=IF(Absent=1,0,1)" }, { type: "formule", genre: "clic", objet: null, formule: main.surClic },
    ]);
    expect(ecrireComportement(main, repeter(objet))).toEqual({ ok: false, occupes: ["Copies", "Z"] });
    expect(ecrireComportement(main, { type: "montrer", objet, parametre: "Porte", valeur: "Oui" })).toEqual({ ok: false, occupes: ["Hidden"] });
    expect(ecrireComportement(main, { type: "clic", parametre: "Porte", valeurs: ["Oui", "Non"] })).toEqual({ ok: false, occupes: ["clic"] });
    // La position écrite à la main dans une autre direction ne gêne pas, et n'est pas touchée.
    const y = { objet, attribut: "Y" as const, formule: "=0.1" };
    const avec = ecrire({ ...dyn, regles: [y] }, repeter(objet));
    expect(avec.regles).toContainEqual(y);
    expect(ecrireComportement(avec, repeter(objet, { direction: "Y" }), repeter(objet))).toEqual({ ok: false, occupes: ["Y"] });
    // Même nombre, autre position : ce n'est pas une fiche.
    expect(lireComportements({ ...dyn, regles: [formulesComportement(repeter(objet)).regles[0]!, { objet, attribut: "Z", formule: "=Copy*0.3" }] })[0]!.type).toBe("formule");
  });

  it("une valeur précise s'écrit en entier ; une écriture que la fiche changerait reste une formule", () => {
    const { objet, dyn } = etagere("4.7625 mm");
    for (const valeur of [0.0047625, 1 / 3, -0.0000001, 1e-9]) {
      const c: Comportement = { type: "montrer", objet, parametre: "Hauteur", valeur }, clic: Comportement = { type: "clic", parametre: "Hauteur", valeurs: [valeur, 2] };
      expect(lireComportements(ecrire(ecrire(dyn, c), clic))).toEqual([c, clic]);
      expect(formulesComportement(c).regles[0]!.formule).not.toMatch(/\de/);
    }
    const formule = (f: string) => lireComportements({ ...dyn, regles: [{ objet, attribut: "Hidden", formule: f }], surClic: 'ALTER("Hauteur", 1.50, 2)' }).map((c) => c.type);
    expect(formule("=IF(Hauteur=0.0047625,0,1)")).toEqual(["montrer", "formule"]);
    expect(formule("=IF(Hauteur=0.50,0,1)")).toEqual(["formule", "formule"]);
  });

  it("deux règles du même attribut : la fiche ne retire que la sienne", () => {
    const { objet, dyn } = etagere();
    const main = { objet, attribut: "Hidden" as const, formule: "=IF(Hauteur>1,0,1)" }, c: Comportement = { type: "montrer", objet, parametre: "Porte", valeur: "Oui" };
    const deux = { ...dyn, regles: [main, ...formulesComportement(c).regles] };
    expect(retirerComportement(deux, c).regles).toEqual([main]);
    expect(ecrireComportement(deux, { ...c, valeur: "Non" }, c)).toEqual({ ok: false, occupes: ["Hidden"] });
  });

  it("modifier garde la place parmi les règles ; supprimer ne retire que les siennes", () => {
    const { objet, dyn } = etagere();
    const autre = [{ objet, attribut: "LenX" as const, formule: "=1" }, { objet, attribut: "LenY" as const, formule: "=0.3" }];
    const c = repeter(objet), pose = { ...dyn, regles: [autre[0]!, ...formulesComportement(c).regles, autre[1]!] };
    const change = ecrire(pose, repeter(objet, { direction: "X", ecart: 0.5 }), c);
    expect(change.regles.map((r) => r.attribut)).toEqual(["LenX", "Copies", "X", "LenY"]);
    expect(retirerComportement(pose, c).regles).toEqual(autre);
    expect(retirerComportement({ ...pose, surClic: "SET(1)" }, { type: "clic", parametre: "Porte", valeurs: ["a", "b"] })).toEqual(pose);
  });
});

describe("DC-3 : l'effet annoncé est celui du dessin", () => {
  const effet = (e: ReturnType<typeof etagere>, c: Comportement) => effetComportement(e.m, e.def, ecrire(e.dyn, c), c);

  it("nombre d'exemplaires, écart réel et longueur où un exemplaire s'ajoute, sans toucher au dessin", () => {
    const e = etagere(), avant = canoniquePlanche(e.m), c = repeter(e.objet);
    const vu = effet(e, c);
    expect(vu).toMatchObject({ exemplaires: 6, pas: expect.closeTo(0.356, 6), ensuite: { longueur: 2.02, exemplaires: 7 }, erreurs: [] });
    expect(canoniquePlanche(e.m)).toBe(avant);
    const pose = definirDynamique(e.m, e.def, ecrire(e.dyn, c)).modele;
    expect(Object.keys(pose.definitions[e.def]!.contenu.occurrences)).toHaveLength(6);
    expect(definirDynamique(pose, e.def, retirerComportement(pose.definitions[e.def]!.dynamique!, c)).modele.definitions[e.def]!.contenu.occurrences).toHaveProperty(e.objet);
  });

  it("une longueur multiple exact de l'écart n'ajoute pas d'exemplaire", () => {
    for (const [longueur, ecart, n] of [[0.9, 0.3, 4], [2.1, 0.7, 4], [0.7, 0.1, 8], [1.2, 0.4, 4]] as const) expect(effet(etagere(`${longueur} m`), repeter("", { ecart, fin: null, objet: etagere().objet }))).toMatchObject({ exemplaires: n, pas: expect.closeTo(ecart, 6) });
  });

  it("le retrait au début décale le premier exemplaire, celui de la fin le dernier", () => {
    const e = etagere(), c = repeter(e.objet, { debut: 0.1, fin: 0.1 });
    const m = definirDynamique(e.m, e.def, ecrire(e.dyn, c)).modele, os = Object.values(m.definitions[e.def]!.contenu.occurrences).map((o) => o.transformation[11]!).sort((a, b) => a - b);
    expect([os[0], os.at(-1)]).toEqual([expect.closeTo(0.1, 9), expect.closeTo(1.7, 9)]);
  });

  it("trop d'exemplaires, ou retraits plus longs que la longueur : l'erreur du moteur, aucun nombre annoncé", () => {
    const e = etagere();
    for (const c of [repeter(e.objet, { ecart: 0.001 }), repeter(e.objet, { debut: 1, fin: 1 }), repeter(e.objet, { debut: 0.9, fin: 0.9 })]) {
      const vu = effet(e, c);
      expect(vu).toMatchObject({ pas: null, ensuite: null });
      expect(vu.erreurs.length).toBeGreaterThan(0);
    }
  });

  it("montrer : visible ou caché selon la valeur d'aujourd'hui", () => {
    const e = etagere();
    expect(effet(e, { type: "montrer", objet: e.objet, parametre: "Porte", valeur: "Oui" })).toMatchObject({ visible: true, erreurs: [] });
    expect(effet(e, { type: "montrer", objet: e.objet, parametre: "Porte", valeur: "Non" })).toMatchObject({ visible: false });
    const fin = etagere("4.7625 mm");
    expect(effet(fin, { type: "montrer", objet: fin.objet, parametre: "Hauteur", valeur: 0.0047625 })).toMatchObject({ visible: true, erreurs: [] });
  });

  it("au clic : les deux prochaines valeurs, et une longueur garde son unité", () => {
    const e = etagere();
    expect(effet(e, { type: "clic", parametre: "Porte", valeurs: ["Oui", "Non"] })).toMatchObject({ valeurs: ["Non", "Oui"], erreurs: [] });
    const c: Comportement = { type: "clic", parametre: "Hauteur", valeurs: [1.8, 2.4] };
    expect(effet(e, c)).toMatchObject({ valeurs: [2.4, 1.8] });
    const clic = cliquerDynamique(definirDynamique(e.m, e.def, ecrire(e.dyn, c)).modele, e.def).modele.definitions[e.def]!.dynamique!;
    expect(clic.parametres[0]!.valeur).toBe("2.4 m");
    expect(evaluerParametres(clic).valeurs["Hauteur"]).toBe(2.4);
  });
});
