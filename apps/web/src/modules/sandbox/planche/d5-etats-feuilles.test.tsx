import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ajouterFenetre, composerFeuille, creerFeuille, modeleVide, modifierAnnotations, v3, type Feuille, type Modele } from "@parcours/sandbox-planche-model";
import { PanneauFeuilles } from "./panneau-feuilles";

const t = { projet: "Projet", phase: "Phase", titre: "Titre", date: "Date", numero: "N°", indice: "Indice", echelles: "Échelles", vueDessus: "Dessus" };
function afficher(modele: Modele, choisie: Feuille | null, opt: Partial<Parameters<typeof PanneauFeuilles>[0]> = {}): string {
  const props = {
    feuilles: choisie ? [choisie] : [], choisie, composition: choisie ? composerFeuille(modele, choisie, t) : null,
    fenetre: null, cochees: new Set(), scenes: [], modele, altitudeEmplacement: false, plans: [], motifNoms: "{numero}",
    lecture: false, tableEchelles: [], tablePlumes: [], balises: [], tableCalques: { lignes: [] }, lisibilite: null,
    defautMontre: null, impression: null, echelleVraie: false, propositions: [], niveaux: [], reperage: null,
    donneesReperage: { notes: [], noteProposee: null, symboles: [], motifs: [], systeme: null }, cotation: null,
    actionsReperage: {}, disponibilite: () => ({ disponible: false, motif: null }), erreur: null, note: null,
    ...opt,
  };
  return renderToStaticMarkup(<PanneauFeuilles {...props as unknown as Parameters<typeof PanneauFeuilles>[0]} />);
}
it("Feuilles annonce la fenêtre périmée sans substituer une vue et conserve le cartouche", () => {
  const m = modifierAnnotations(modeleVide(), (a) => {
    a.plansDeCoupe.c1 = { id: "c1", origine: v3(0, 0, 0), normale: v3(0, 0, 1), u: v3(1, 0, 0),
      w: v3(0, 1, 0), demiU: 3, demiW: 3, actif: true, inverse: false, nom: "Coupe témoin" };
  }).modele;
  const r = creerFeuille(m, { numero: "A01", nom: "Étude", cartouche: { projet: "Projet témoin D5" } });
  if (!r.ok) throw new Error(r.erreur);
  const f = ajouterFenetre(r.modele, r.id, { scene: null, coupe: "aucune", echelle: 100, x: 30, y: 35, nature: "coupe", coupeVue: { plans: ["c1"] } });
  if (!f.ok) throw new Error(f.erreur);
  const retire = modifierAnnotations(f.modele, (a) => { delete a.plansDeCoupe.c1; }).modele;
  const feuille = retire.annotations!.feuilles![r.id]!;
  const composition = composerFeuille(retire, feuille, t);
  expect(composition.fenetres[0]).toMatchObject({ id: f.id, perimee: true, vide: true });
  const html = afficher(retire, feuille);
  expect(html).toContain(`data-planche-fenetre-perimee="${f.id}"`);
  expect(html).toContain('value="Projet témoin D5"');
});
