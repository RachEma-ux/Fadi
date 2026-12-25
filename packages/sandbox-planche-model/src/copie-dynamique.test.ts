/** (DC-1) « Les N copies » ou « Celle-ci seulement » : une option ou un clic, le métré et les cotes après séparation. */
import { describe, expect, it } from "vitest";
import { ANNOTATIONS_VIDES } from "./annotations.js";
import { cheminInteractif, cliquerCopie, definirDynamique, definirParametre, definirParametreCopie, porteeCopies } from "./composants-dynamiques.js";
import { listeDebitPanneaux } from "./debit-panneaux.js";
import { appliquerDeltaPlanche, canoniquePlanche, differencePlanche } from "./delta.js";
import { type Contexte, type Id, type Modele, ajouterRectangle, copier, grouper, modeleVide, pousserTirer } from "./geometrie-libre.js";
import { nomenclaturesMetre } from "./metres-nomenclatures.js";
import type { MetadonneesPanneau } from "./panneaux-bois.js";
import { v3 } from "./vecteur.js";

/** Trois copies d'une étagère d'un mètre : une planche tous les 0,50 m, une option « Porte », une action au clic. */
function troisCopies(): { m: Modele; copies: Id[]; planche: Id } {
  let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 0.3, 0)).modele;
  m = pousserTirer(m, Object.keys(m.racine.faces)[0]!, 0.02).modele;
  const p = grouper(m, [...Object.keys(m.racine.aretes), ...Object.keys(m.racine.faces)], { genre: "composant", nom: "Planche" });
  const e = grouper(p.modele, [p.occurrence], { genre: "composant", nom: "Étagère" });
  const planche = Object.keys(e.modele.definitions[e.definition]!.contenu.occurrences)[0]!;
  const r = definirDynamique(e.modele, e.definition, {
    parametres: [{ nom: "Hauteur", valeur: "1 m", option: { libelle: "Hauteur" } }, { nom: "Porte", valeur: "Oui", option: { libelle: "Porte" } }],
    regles: [{ objet: planche, attribut: "Copies", formule: "=CEILING(Hauteur/0.5,1)" }, { objet: planche, attribut: "Z", formule: "=Copy*0.5" }],
    surClic: 'ALTER("Porte", "Oui", "Non")',
  });
  expect(r.erreurs).toEqual([]);
  const deux = copier(r.modele, [e.occurrence], v3(2, 0, 0)).modele;
  const trois = copier(deux, [e.occurrence], v3(4, 0, 0)).modele;
  return { m: trois, copies: Object.keys(trois.racine.occurrences), planche };
}
const definition = (m: Modele, id: Id) => m.definitions[m.racine.occurrences[id]!.definition]!;
const valeur = (m: Modele, id: Id, nom: string) => definition(m, id).dynamique!.parametres.find((p) => p.nom === nom)!.valeur;
const planches = (m: Modele, id: Id) => Object.keys(definition(m, id).contenu.occurrences).length;
const compte = (m: Modele, nom: RegExp) =>
  nomenclaturesMetre(m, { portee: { portee: "tout" }, grouper: { genre: "definition" } }).composants.flatMap((l) => l.occurrences).filter((o) => nom.test(o.nom)).length;

describe("DC-1 : une copie à la fois", () => {
  it("« Les N copies » : les trois changent ; « Celle-ci seulement » : une seule, recalculée, les autres intactes", () => {
    const { m, copies: [a, b, c] } = troisCopies();
    const toutes = definirParametre(m, definition(m, a!).id, "Hauteur", "2 m").modele;
    expect([a, b, c].map((x) => planches(toutes, x!))).toEqual([5, 5, 5]);
    const une = definirParametreCopie(m, [b!], "Hauteur", "2 m");
    expect(une.erreurs).toEqual([]);
    expect([a, b, c].map((x) => planches(une.modele, x!))).toEqual([3, 5, 3]);
    expect([a, b, c].map((x) => valeur(une.modele, x!, "Hauteur"))).toEqual(["1 m", "2 m", "1 m"]);
    expect(definition(une.modele, a!).id).toBe(definition(une.modele, c!).id);
    expect(porteeCopies(une.modele, [a!])).toEqual({ toutes: 2, seule: 1, dans: null });
    expect(porteeCopies(une.modele, [b!])).toEqual({ toutes: 1, seule: 1, dans: null });
  });
  it("le clic suit le même choix ; un refus ne sépare rien", () => {
    const { m, copies: [a, b] } = troisCopies();
    const clic = cliquerCopie(m, [b!]).modele;
    expect([valeur(clic, a!, "Porte"), valeur(clic, b!, "Porte")]).toEqual(["Oui", "Non"]);
    expect(valeur(cliquerCopie(clic, [b!]).modele, b!, "Porte")).toBe("Oui");
    const { surClic: _s, ...sans } = definition(m, a!).dynamique!;
    const muet = definirDynamique(m, definition(m, a!).id, sans).modele;
    expect(cliquerCopie(muet, [b!]).modele).toBe(muet);
    expect(cheminInteractif(m, [b!, Object.keys(definition(m, b!).contenu.occurrences)[0]!])).toEqual([b!]);
  });
  it("le métré compte toujours tout ; un classement posé dans la copie la suit, sans toucher aux autres", () => {
    const { m: base, copies: [a, b], planche } = troisCopies();
    const m: Modele = { ...base, annotations: { ...ANNOTATIONS_VIDES, classementMetre: { version: 1, regles: [], categories: [{ id: "c1", lot: "Bois", codeOuvrage: "1", libelle: "Tablettes", unite: "u" }], affectations: [{ chemin: [a!, planche], categorieId: "c1" }, { chemin: [b!, planche], categorieId: "c1" }] } } };
    expect([compte(m, /^Étagère/), compte(m, /^Planche/)]).toEqual([3, 9]);
    const r = definirParametreCopie(m, [b!], "Hauteur", "2 m").modele;
    expect([compte(r, /^Étagère/), compte(r, /^Planche/)]).toEqual([3, 11]);
    const [x, y] = r.annotations!.classementMetre!.affectations;
    expect(x!.chemin).toEqual([a!, planche]);
    expect(y!.chemin[1]).not.toBe(planche);
    expect(definition(r, b!).contenu.occurrences[y!.chemin[1]!]).toBeDefined();
  });
  it("le débit compte les panneaux de la copie séparée avec les autres, sur la même ligne", () => {
    const { m: base, copies: [a, b], planche } = troisCopies();
    const def = definition(base, a!).contenu.occurrences[planche]!.definition;
    const panneau: MetadonneesPanneau = { longueur: 1, largeur: 0.3, epaisseur: 0.02, chants: {}, fil: "longueur", filVerrouille: false };
    const m: Modele = { ...base, definitions: { ...base.definitions, [def]: { ...base.definitions[def]!, panneau } } };
    expect(listeDebitPanneaux(m).map((l) => l.nombre)).toEqual([9]);
    const r = definirParametreCopie(m, [b!], "Hauteur", "2 m").modele;
    expect(listeDebitPanneaux(r).map((l) => l.nombre)).toEqual([11]);
    expect(listeDebitPanneaux(r, { portee: "selection", selection: [b!] }).map((l) => l.nombre)).toEqual([5]);
  });
  it("une copie placée dans un composant répété le dit, et change dans chacune de ses copies", () => {
    const { m, copies } = troisCopies();
    const bloc = grouper(m, copies.slice(0, 2), { genre: "composant", nom: "Bloc" });
    const deux = copier(bloc.modele, [bloc.occurrence], v3(0, 5, 0)).modele;
    const [x, y] = Object.keys(deux.definitions[bloc.definition]!.contenu.occurrences);
    expect(porteeCopies(deux, [bloc.occurrence, x!])).toEqual({ toutes: 5, seule: 2, dans: "Bloc" });
    const r = definirParametreCopie(deux, [bloc.occurrence, x!], "Hauteur", "2 m").modele;
    const dans = r.definitions[bloc.definition]!.contenu.occurrences;
    expect(dans[x!]!.definition).not.toBe(dans[y!]!.definition);
  });
  it("dans un groupe copié, seule la copie de ce groupe change", () => {
    const { m, copies } = troisCopies();
    const g = grouper(m, copies.slice(0, 2), { genre: "groupe", nom: "Groupe" });
    const deux = copier(g.modele, [g.occurrence], v3(0, 5, 0)).modele;
    const autre = Object.keys(deux.racine.occurrences).find((id) => id !== g.occurrence && deux.racine.occurrences[id]!.definition === g.definition)!;
    const x = Object.keys(deux.definitions[g.definition]!.contenu.occurrences)[0]!;
    expect(porteeCopies(deux, [g.occurrence, x])).toEqual({ toutes: 5, seule: 1, dans: null });
    const r = definirParametreCopie(deux, [g.occurrence, x], "Hauteur", "2 m").modele;
    const hauteurs = (o: Id) => Object.values(r.definitions[r.racine.occurrences[o]!.definition]!.contenu.occurrences).map((k) => r.definitions[k.definition]!.dynamique!.parametres[0]!.valeur).sort();
    expect(hauteurs(g.occurrence)).toEqual(["1 m", "2 m"]);
    expect(hauteurs(autre)).toEqual(["1 m", "1 m"]);
  });
  it.each(["composant", "groupe"] as const)("dans un %s copié, classement et cotes posés dans l'autre copie suivent aussi", (genre) => {
    const { m, copies, planche } = troisCopies();
    const g = grouper(m, copies.slice(0, 2), { genre, nom: "Bloc" });
    const deux = copier(g.modele, [g.occurrence], v3(0, 5, 0)).modele;
    const [x, y] = Object.keys(deux.definitions[g.definition]!.contenu.occurrences);
    const blocs = [g.occurrence, Object.keys(deux.racine.occurrences).find((id) => id !== g.occurrence && deux.racine.occurrences[id]!.definition === g.definition)!];
    const def = deux.definitions[deux.definitions[g.definition]!.contenu.occurrences[x!]!.definition]!.contenu.occurrences[planche]!.definition;
    const arete = Object.keys(deux.definitions[def]!.contenu.aretes)[0]!;
    const textes = Object.fromEntries(blocs.map((b, k) => [`t${k}`, { id: `t${k}`, genre: "repere", ancre: v3(0, 0, 0), entite: arete, chemin: [b, x!, planche], position: v3(1, 1, 1), texte: planche }]));
    const annote = { ...deux, annotations: { ...ANNOTATIONS_VIDES, textes, classementMetre: { version: 1, regles: [], categories: [{ id: "c1", lot: "Bois", codeOuvrage: "1", libelle: "Tablettes", unite: "u" }], affectations: blocs.flatMap((b) => [x!, y!].map((e) => ({ chemin: [b, e, planche], categorieId: "c1" }))) } } } as unknown as Modele;
    const r = definirParametreCopie(annote, [g.occurrence, x!], "Hauteur", "2 m").modele;
    const contenu = (chemin: readonly Id[]) => chemin.reduce<Contexte | undefined>((c, id) => r.definitions[c?.occurrences[id]?.definition ?? ""]?.contenu, r.racine);
    const chemins = r.annotations!.classementMetre!.affectations.map((a) => a.chemin);
    expect(chemins.map((c) => contenu(c) !== undefined)).toEqual([true, true, true, true]);
    expect(new Set(chemins.map((c) => c.join("/"))).size).toBe(4);
    for (const t of Object.values(r.annotations!.textes)) {
      if (t.genre !== "repere") throw new Error("genre");
      expect(contenu(t.chemin!)!.aretes[t.entite!]).toBeDefined();
      expect(t.texte).toBe(planche);
    }
  });
  it("la séparation passe par l'échange de la session partagée et se rejoue à l'identique", () => {
    const { m, copies: [, b] } = troisCopies();
    const r = definirParametreCopie(m, [b!], "Hauteur", "2 m").modele;
    expect(canoniquePlanche(appliquerDeltaPlanche(m, differencePlanche(m, r)!)!)).toEqual(canoniquePlanche(r));
  });
});
