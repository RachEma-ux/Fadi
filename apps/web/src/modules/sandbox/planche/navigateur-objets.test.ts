import { describe, expect, it } from "vitest";
import { ajouterRectangle, baliserOccurrences, copier, deplacer, deplacerVersContexte, grouper, matriceMonde, modeleVide, modifierAnnotations, tourner, v3, verrouillerOccurrences } from "@parcours/sandbox-planche-model";
import { cleCheminNavigateur, deplierAncetresNavigateur, FILTRES_VIDES, motifRemonteeNavigateur, parcoursNavigateur, SANS_BALISE_NAVIGATEUR } from "./navigateur-objets";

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
