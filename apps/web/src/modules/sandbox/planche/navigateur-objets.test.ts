import { describe, expect, it } from "vitest";
import { ajouterRectangle, baliserOccurrences, copier, deplacer, deplacerVersContexte, grouper, matriceMonde, modeleVide, modifierAnnotations, tourner, v3, verrouillerOccurrences, type Modele } from "@parcours/sandbox-planche-model";
import { cleCheminNavigateur, deplierAncetresNavigateur, FILTRES_VIDES, LIMITE_LIGNES_NAVIGATEUR, motifRemonteeNavigateur, parcoursNavigateur, resultatNavigateur, SANS_BALISE_NAVIGATEUR } from "./navigateur-objets";

function scene() {
  const surface = ajouterRectangle(modeleVide(), v3(1, 2, 0), v3(2, 0, 0), v3(0, 1, 0)).modele;
  const o = grouper(surface, [...Object.keys(surface.racine.faces), ...Object.keys(surface.racine.aretes)], { nom: "Établi" });
  const p = grouper(o.modele, [o.occurrence], { nom: "Atelier" });
  const g = grouper(p.modele, [p.occurrence], { genre: "composant", nom: "Bâtiment" });
  const colore = modifierAnnotations(g.modele, (a) => { a.balises.structure = { id: "structure", nom: "Structure", couleur: "#d06022", visible: true }; }).modele;
  return { m: baliserOccurrences(colore, [o.occurrence], "structure", { dans: p.occurrence }).modele, g: g.occurrence, p: p.occurrence, o: o.occurrence };
}

describe("F05.2, Navigateur par chemin d'occurrence", () => {
  it("combine texte sans accent, type, balise, visibilité et verrou ; conserve les ancêtres mais pas comme résultats", () => {
    const { m, g, p, o } = scene();
    const lignes = parcoursNavigateur(m, { texte: "ETABLI", genre: "groupe", balise: "structure", visibilite: "visible", verrou: "libre" }, new Set(), "Objet");
    expect(lignes.map((n) => [n.id, n.correspond, n.deployee])).toEqual([[g, false, true], [p, false, true], [o, true, false]]);
    expect(lignes.at(-1)).toMatchObject({ chemin: [g,p,o], nomBalise: "Structure", couleurBalise: "#d06022" });
    expect(parcoursNavigateur(m, { ...FILTRES_VIDES, texte: "etabli", balise: SANS_BALISE_NAVIGATEUR }, new Set(), "Objet")).toEqual([]);
  });

  it("annonce le masquage et verrou de la balise d'un parent, distingue le verrou en propre, et ignore les couleurs non sûres", () => {
    const { m, g, o } = scene();
    const verrouille = modifierAnnotations(m, (a) => {
      a.balises.cachee = { id: "cachee", nom: "Cachée", couleur: "#001122", visible: false, verrouillee: true };
      a.balises.structure = { ...a.balises.structure!, couleur:"url(exemple)" };
    }).modele;
    const cible = baliserOccurrences(verrouille, [g], "cachee").modele;
    const ligne = parcoursNavigateur(cible, { ...FILTRES_VIDES, texte: "etabli", verrou: "verrouille", visibilite: "masque" }, new Set(), "Objet").at(-1);
    expect(ligne).toMatchObject({ id: o, verrouille: true, masquee: false, masqueEffectif: true });
    expect(ligne?.couleurBalise).toBeUndefined();
  });

  it("ne déplie que la seconde occurrence quand elles partagent le même identifiant de descendant", () => {
    const { m, g, p, o } = scene();
    const copie = copier(m, [g], v3(8, 0, 0)).modele;
    const g2 = Object.keys(copie.racine.occurrences).find((x) => x !== g)!;
    const deplies = deplierAncetresNavigateur(new Set(), [g2,p]);
    expect(deplies.has(cleCheminNavigateur([g,p]))).toBe(false);
    const lignes = parcoursNavigateur(copie, FILTRES_VIDES, deplies, "Objet");
    expect(lignes.filter((n) => n.id === o).map((n) => n.chemin)).toEqual([[g2,p,o]]);
    const pendantFiltre = parcoursNavigateur(copie, { ...FILTRES_VIDES, texte: "EtAbLi" }, deplies, "Objet");
    expect(pendantFiltre.filter((n) => n.id === o)).toHaveLength(2);
    expect(parcoursNavigateur(copie, FILTRES_VIDES, deplies, "Objet")).toEqual(lignes);
  });

  it("refuse lecture, racine, chemin périmé, verrou hérité ou contexte partagé, sans toucher au modèle", () => {
    const { m, g, p, o } = scene();
    const chemin = [g,p,o];
    const copie = copier(m, [g], v3(8, 0, 0)).modele;
    const initial = JSON.stringify(copie);
    expect(motifRemonteeNavigateur(m, chemin, true)).toBe("lecture");
    expect(motifRemonteeNavigateur(m, [g], false)).toBe("racine");
    expect(motifRemonteeNavigateur(m, [g,p,"périmé"], false)).toBe("absent");
    expect(motifRemonteeNavigateur(verrouillerOccurrences(m,[g],true).modele, chemin, false)).toBe("verrouille");
    expect(motifRemonteeNavigateur(copie, chemin, false)).toBe("partage");
    expect(JSON.stringify(copie)).toBe(initial);
  });

  it("fait remonter d'un niveau avec l'opération O-4, pose monde intacte dans un parent décalé et tourné", () => {
    const { m, g,p,o } = scene();
    const tourne = tourner(m,[g],v3(0,0,0),v3(0,0,1),Math.PI/2).modele;
    const deplace = deplacer(tourne,[g],v3(6,8,12)).modele;
    expect(motifRemonteeNavigateur(deplace,[g,p,o],false)).toBeNull();
    const avant = matriceMonde(deplace, o);
    const apres = deplacerVersContexte(deplace,[o],g,{dans:p}).modele;
    const contenu = apres.definitions[apres.racine.occurrences[g]!.definition]!.contenu;
    expect(contenu.occurrences[o]).toBeDefined();
    expect(apres.definitions[contenu.occurrences[p]!.definition]!.contenu.occurrences[o]).toBeUndefined();
    matriceMonde(apres,o)!.forEach((x,i) => expect(x).toBeCloseTo(avant![i]!, 10));
  });
});

describe("Navigateur sur un très gros dessin (O40)", () => {
  /** `n` poses du même composant à la racine, nommées Pièce 0 à Pièce n-1. */
  const repetee = (n: number): Modele => {
    const { m, g } = scene();
    const o = m.racine.occurrences[g]!;
    const occurrences = Object.fromEntries(Array.from({ length: n }, (_, i) => [`x${i}`, { ...o, id: `x${i}`, nom: `Pièce ${i}` }]));
    return { ...m, racine: { ...m.racine, occurrences } };
  };

  it("montre 800 lignes au plus et compte toutes les autres", () => {
    const r = resultatNavigateur(repetee(2000), FILTRES_VIDES, new Set(), "Objet");
    expect([r.lignes.length, r.total, r.correspondances]).toEqual([LIMITE_LIGNES_NAVIGATEUR, 2000, 2000]);
    expect(resultatNavigateur(repetee(800), FILTRES_VIDES, new Set(), "Objet")).toMatchObject({ total: 800 });
    // Un nom tapé retrouve une ligne que la limite cachait ; ses parents seuls s'ajoutent au total.
    const trouve = resultatNavigateur(repetee(2000), { ...FILTRES_VIDES, texte: "piece 1999" }, new Set(), "Objet");
    expect([trouve.lignes.map((n) => n.id), trouve.total]).toEqual([["x1999"], 1]);
    const etabli = resultatNavigateur(repetee(2000), { ...FILTRES_VIDES, texte: "etabli" }, new Set(), "Objet");
    expect([etabli.lignes.length, etabli.total, etabli.correspondances]).toEqual([LIMITE_LIGNES_NAVIGATEUR, 6000, 2000]);
  });

  it("garde la ligne choisie et ses parents dans la liste, sans dépasser la limite", () => {
    const { p, o } = scene();
    const m = repetee(2000);
    const cles = [["x1999"], ["x1999", p], ["x1999", p, o]].map(cleCheminNavigateur);
    const libre = resultatNavigateur(m, FILTRES_VIDES, new Set(cles.slice(0, 2)), "Objet", new Set(cles));
    expect(libre.lignes).toHaveLength(LIMITE_LIGNES_NAVIGATEUR);
    expect(libre.lignes.slice(-3).map((n) => cleCheminNavigateur(n.chemin))).toEqual(cles);
    expect(libre.total).toBe(2002);
    const filtre = resultatNavigateur(m, { ...FILTRES_VIDES, texte: "etabli" }, new Set(), "Objet", new Set(cles));
    expect(filtre.lignes.slice(-3).map((n) => cleCheminNavigateur(n.chemin))).toEqual(cles);
    expect([filtre.lignes.length, filtre.total]).toEqual([LIMITE_LIGNES_NAVIGATEUR, 6000]);
  });

  it("lit une seule fois chaque définition partagée, même posée des millions de fois", () => {
    const { m, g } = scene();
    const o = m.racine.occurrences[g]!, exemple = m.definitions[o.definition]!;
    const visites = new Map<string, number>();
    const definitions: Record<string, Modele["definitions"][string]> = {};
    for (let i = 0; i <= 24; i++) {
      const id = `d${i}`;
      const occurrences = i === 24 ? {} : Object.fromEntries(["a", "b"].map((l) => [`${l}${i}`, { ...o, id: `${l}${i}`, definition: `d${i + 1}` }]));
      const contenu = { ...exemple.contenu, occurrences: new Proxy(occurrences, { ownKeys: (c) => { visites.set(id, (visites.get(id) ?? 0) + 1); return Reflect.ownKeys(c); } }) };
      definitions[id] = { ...exemple, id, nom: `Composant ${i}`, contenu };
    }
    const partage: Modele = { ...m, definitions, racine: { ...m.racine, occurrences: { [g]: { ...o, nom: undefined, definition: "d0" } } } };
    expect(parcoursNavigateur(partage, { ...FILTRES_VIDES, texte: "introuvable" }, new Set(), "Objet")).toEqual([]);
    expect([...visites.values()]).toEqual(Array(25).fill(1));
    const r = resultatNavigateur(partage, { ...FILTRES_VIDES, genre: "composant" }, new Set(), "Objet");
    expect([r.lignes.length, r.total]).toEqual([LIMITE_LIGNES_NAVIGATEUR, 2 ** 25 - 1]);
  });
});
