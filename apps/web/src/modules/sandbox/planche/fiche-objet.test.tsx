import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { EtiquetteScene, ObjetEtiquete } from "@parcours/sandbox-planche-model";
import { describe, expect, it } from "vitest";
import { annonceFiche, ficheDe, FicheObjetVue } from "./fiche-objet";

const sejour: EtiquetteScene = { local: "l1", numero: "R01", nom: "Séjour", surface: 24, niveau: "RDC" };
const baie: ObjetEtiquete = { nature: "baie", repere: "F2", genre: "fenetre", largeur: 1.2, hauteur: 1.4, niveau: "RDC", local: "l1" };
const entree: ObjetEtiquete = { nature: "entree", repere: "P1", genre: "porte", largeur: 0.9, hauteur: 2.1, niveau: "RDC", facade: "sud" };
const lignes = (s: Parameters<typeof ficheDe>[0], rang: number) => ficheDe(s, rang)!.lignes.map(([a, b]) => `${a} ${b}`.replace(/\s/g, " "));

describe("fiche d'un objet touché dans la présentation", () => {
  it("le rang suit les étiquettes : locaux, puis objets ; au-delà, aucune fiche", () => {
    const s = { etiquettes: [sejour], objets: [entree, baie] };
    expect([0, 1, 2].map((k) => [ficheDe(s, k)!.genre, ficheDe(s, k)!.titre])).toEqual([["Local", "Séjour"], ["Entrée", "Porte d'entrée"], ["Baie", "Fenêtre"]]);
    expect(ficheDe(s, 3)).toBeNull();
    expect(lignes(s, 0)).toEqual(["Numéro R01", "Niveau RDC", "Surface 24,0 m²"]);
    expect(lignes(s, 1)).toEqual(["Repère P1", "Largeur 0,90 m", "Hauteur 2,10 m", "Niveau RDC", "Façade Sud"]);
    expect(lignes(s, 2)).toEqual(["Repère F2", "Largeur 1,20 m", "Hauteur 1,40 m", "Niveau RDC", "Local Séjour"]);
  });

  it("une valeur absente n'a pas de ligne, sauf la surface ; jamais l'identifiant d'un local absent", () => {
    expect(lignes({ etiquettes: [{ ...sejour, surface: null, niveau: null }], objets: [] }, 0)).toEqual(["Numéro R01", "Surface non évaluée"]);
    const seule = { etiquettes: [], objets: [baie, { ...entree, facade: null, niveau: null }] };
    expect(lignes(seule, 0)).toEqual(["Repère F2", "Largeur 1,20 m", "Hauteur 1,40 m", "Niveau RDC"]);
    expect(lignes(seule, 1)).toEqual(["Repère P1", "Largeur 0,90 m", "Hauteur 2,10 m"]);
  });

  it("est annoncée en entier ; un nom écrit par l'auteur reste du texte", () => {
    const f = ficheDe({ etiquettes: [{ ...sejour, nom: "<b>Séjour</b>" }], objets: [] }, 0)!;
    expect(annonceFiche(f).replace(/\s/g, " ")).toBe("Local, <b>Séjour</b>, Numéro R01, Niveau RDC, Surface 24,0 m²");
    const html = renderToStaticMarkup(<FicheObjetVue fiche={f} croix={createRef()} onFermer={() => {}} />);
    expect(html).toContain("&lt;b&gt;Séjour");
    expect(html).toContain('aria-label="Fermer la fiche"');
  });
});
