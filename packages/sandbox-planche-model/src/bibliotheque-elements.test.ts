/** Bibliothèque d'éléments (écart 8 de l'audit des extensions) : lecture du fichier sourcé, relecture, versions, pose. */
import { describe, expect, it } from "vitest";
import { BORNES_BIBLIOTHEQUE, elementsAJour, lireElementBibliotheque, lireFichierBibliotheque, poseDeElement, type ElementBibliotheque } from "./bibliotheque-elements.js";

// Valeurs d'essai (aucun produit réel).
const ENTETE = "Identifiant;Genre;Nom;Version;Source;Épaisseur;Hauteur;Référence;Largeur;Allège;Vantaux";
const fichier = (...lignes: string[]) => [ENTETE, ...lignes].join("\n");

describe("Bibliothèque d'éléments — lecture du fichier", () => {
  it("lit murs et baies, virgule décimale, accents et casse indifférents", () => {
    const r = lireFichierBibliotheque(
      fichier(
        "mur-essai-20;Mur;Mur d'essai 20;1;Catalogue d'essai, 2026;0,20;2,50;Intérieur;;;",
        "f-essai;Fenêtre;Fenêtre d'essai;3;Catalogue d'essai;;1,35;;1,20;0,95;2",
        "pf-essai;porte fenetre;Porte-fenêtre d'essai;1;Catalogue d'essai;;2,15;;0,90;0;1",
      ),
    );
    expect(r).toEqual({
      ok: true,
      refus: [],
      elements: [
        { id: "mur-essai-20", genre: "mur", nom: "Mur d'essai 20", version: 1, source: "Catalogue d'essai, 2026", parametres: { epaisseur: 0.2, hauteur: 2.5, reference: "interieur" } },
        { id: "f-essai", genre: "fenetre", nom: "Fenêtre d'essai", version: 3, source: "Catalogue d'essai", parametres: { largeur: 1.2, hauteur: 1.35, allege: 0.95, vantaux: 2 } },
        { id: "pf-essai", genre: "porte-fenetre", nom: "Porte-fenêtre d'essai", version: 1, source: "Catalogue d'essai", parametres: { largeur: 0.9, hauteur: 2.15, allege: 0, vantaux: 1 } },
      ],
    });
  });

  it("(F21, lot 1) lit un appareil électrique : genre de l'appareil et dimensions de la plaque, sans hauteur de pose", () => {
    const r = lireFichierBibliotheque(
      [
        "identifiant;genre;nom;version;source;appareil;largeur;hauteur;allege",
        "prise-essai;Appareil;Prise d'essai;1;Catalogue d'essai;Prise;0,08;0,08;",
        "pl-essai;appareil;Point lumineux d'essai;1;Catalogue d'essai;point lumineux;0,10;0,10;",
        "radiateur;appareil;Radiateur;1;Catalogue d'essai;radiateur;0,6;0,5;",
        "prise-haute;appareil;Prise;1;Catalogue d'essai;prise;0,08;0,08;1,10",
      ].join("\n"),
    );
    expect(r.ok && r.elements).toEqual([
      { id: "prise-essai", genre: "appareil", nom: "Prise d'essai", version: 1, source: "Catalogue d'essai", parametres: { appareil: "prise", largeur: 0.08, hauteur: 0.08 } },
      { id: "pl-essai", genre: "appareil", nom: "Point lumineux d'essai", version: 1, source: "Catalogue d'essai", parametres: { appareil: "point-lumineux", largeur: 0.1, hauteur: 0.1 } },
    ]);
    expect(r.ok && r.refus).toEqual([
      { ligne: 4, motif: "appareil" },
      { ligne: 5, motif: "champ-hors-genre" },
    ]);
    const e = r.ok ? r.elements[0]! : null;
    expect(lireElementBibliotheque(JSON.parse(JSON.stringify(e)))).toEqual(e);
    expect(lireElementBibliotheque({ ...e, parametres: { appareil: "prise", largeur: 0.08, hauteur: 0.08, allege: 1.1 } })).toBeNull();
    expect(poseDeElement(e!)).toEqual({ outil: "appareil-electrique", genre: "prise", largeur: 0.08, hauteur: 0.08 });
  });

  it("séparateur virgule et champs entre guillemets", () => {
    const r = lireFichierBibliotheque('identifiant,genre,nom,version,source,largeur,hauteur,allege,vantaux\np1,porte,"Porte ""essai"", 1 vantail",2,"Doc, page 4",0.9,2.1,0,1\n');
    expect(r.ok && r.elements[0]).toMatchObject({ id: "p1", nom: 'Porte "essai", 1 vantail', source: "Doc, page 4", parametres: { largeur: 0.9, hauteur: 2.1, allege: 0, vantaux: 1 } });
  });

  it("aucune valeur inventée : source, dimension ou vantaux absents → ligne refusée avec son motif", () => {
    const r = lireFichierBibliotheque(
      fichier(
        "m1;mur;Sans source;1; ;0,2;2,5;;;;",
        "m2;mur;Sans épaisseur;1;Doc;;2,5;;;;",
        "m3;mur;Épaisseur nulle;1;Doc;0;2,5;;;;",
        "f1;fenetre;Sans allège;1;Doc;;1,35;;1,2;;2",
        "f2;fenetre;Trois vantaux;1;Doc;;1,35;;1,2;0,9;3",
        "f3;fenetre;Épaisseur de mur;1;Doc;0,2;1,35;;1,2;0,9;2",
        "x1;escalier;Genre inconnu;1;Doc;;;;;;",
        "M 1;mur;Identifiant;1;Doc;0,2;2,5;;;;",
        "m4;mur;Version;1,5;Doc;0,2;2,5;;;;",
        "m5;mur;Référence;1;Doc;0,2;2,5;milieu;;;",
        "m6;mur;Bon;1;Doc;0,2;2,5;;;;",
        "m6;mur;Doublon;1;Doc;0,2;2,5;;;;",
        "m7;mur;Trop;1;Doc;0,2;2,5;;;;;;",
      ),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.refus).toEqual([
      { ligne: 2, motif: "source" },
      { ligne: 3, motif: "epaisseur" },
      { ligne: 4, motif: "epaisseur" },
      { ligne: 5, motif: "allege" },
      { ligne: 6, motif: "vantaux" },
      { ligne: 7, motif: "champ-hors-genre" },
      { ligne: 8, motif: "genre" },
      { ligne: 9, motif: "identifiant" },
      { ligne: 10, motif: "version" },
      { ligne: 11, motif: "reference" },
      { ligne: 13, motif: "doublon" },
      { ligne: 14, motif: "colonnes" },
    ]);
    // Référence absente : le mur est posé sur son axe, comme l'outil Mur par défaut (convention de tracé, pas une donnée).
    expect(r.elements).toEqual([{ id: "m6", genre: "mur", nom: "Bon", version: 1, source: "Doc", parametres: { epaisseur: 0.2, hauteur: 2.5, reference: "axe" } }]);
  });

  it("en-tête : colonne inconnue, répétée ou obligatoire manquante → fichier refusé ; fichier vide ou trop long refusé", () => {
    expect(lireFichierBibliotheque("")).toMatchObject({ ok: false, erreur: "vide" });
    expect(lireFichierBibliotheque("identifiant;genre;nom;version;source;couleur")).toMatchObject({ ok: false, erreur: "en-tete" });
    expect(lireFichierBibliotheque("identifiant;genre;nom;version;nom")).toMatchObject({ ok: false, erreur: "en-tete" });
    expect(lireFichierBibliotheque("identifiant;genre;nom;version;largeur")).toMatchObject({ ok: false, erreur: "en-tete", detail: "colonnes manquantes : source" });
    const long = fichier(...Array.from({ length: BORNES_BIBLIOTHEQUE.lignes + 1 }, (_, i) => `m${i};mur;M;1;Doc;0,2;2,5;;;;`));
    expect(lireFichierBibliotheque(long)).toMatchObject({ ok: false, erreur: "trop-de-lignes" });
  });
});

describe("Bibliothèque d'éléments — relecture, versions, pose", () => {
  const mur: ElementBibliotheque = { id: "m", genre: "mur", nom: "Mur", version: 1, source: "Doc", parametres: { epaisseur: 0.2, hauteur: 2.5, reference: "axe" } };
  const porte: ElementBibliotheque = { id: "p", genre: "porte", nom: "Porte", version: 2, source: "Doc", parametres: { largeur: 0.9, hauteur: 2.1, allege: 0, vantaux: 1 } };

  it("relit un élément valable tel quel ; refuse un élément mal formé ou au paramètre étranger", () => {
    expect(lireElementBibliotheque(JSON.parse(JSON.stringify(mur)))).toEqual(mur);
    expect(lireElementBibliotheque(porte)).toEqual(porte);
    expect(lireElementBibliotheque({ ...mur, source: "" })).toBeNull();
    expect(lireElementBibliotheque({ ...mur, parametres: { ...mur.parametres, largeur: 1 } })).toBeNull();
    expect(lireElementBibliotheque({ ...porte, parametres: { ...porte.parametres, vantaux: 3 } })).toBeNull();
    expect(lireElementBibliotheque({ ...porte, version: 0 })).toBeNull();
    expect(lireElementBibliotheque(null)).toBeNull();
  });

  it("à jour : la version la plus haute de chaque identifiant, murs d'abord", () => {
    const ancienne = { ...porte, version: 1, nom: "Porte ancienne" };
    expect(elementsAJour([porte, ancienne, mur]).map((e) => `${e.id}@${e.version}`)).toEqual(["m@1", "p@2"]);
  });

  it("pose : remplit l'outil Mur ou Baie avec les valeurs de l'élément", () => {
    expect(poseDeElement(mur)).toEqual({ outil: "mur", epaisseur: 0.2, hauteur: 2.5, reference: "axe" });
    expect(poseDeElement(porte)).toEqual({ outil: "baie", genre: "porte", largeur: 0.9, hauteur: 2.1, allege: 0, vantaux: 1 });
  });
});

describe("F21.5 · équipements sourcés", () => {
  const entete = "identifiant;genre;nom;version;source;largeur;hauteur;profondeur;ports";
  const p = { id: "A", x: 0, y: -0.2, z: 0.3 };
  const lire = (ports: unknown, profondeur = "0,4") =>
    lireFichierBibliotheque(entete + '\nobjet;Équipement;Essai;1;Fichier test;0,3;0,5;' + profondeur + ';"' + JSON.stringify(ports).replace(/"/g, '""') + '"');
  it("relit la provenance, les dimensions et les coordonnées locales sans conversion implicite", () => {
    const r = lire([p]);
    if (!r.ok) throw new Error(r.detail);
    expect(r.refus).toEqual([]);
    const e = r.elements[0]!;
    expect(e).toMatchObject({ genre: "equipement", source: "Fichier test", parametres: { profondeur: 0.4, ports: [p] } });
    expect(lireElementBibliotheque(e)).toEqual(e);
    expect(poseDeElement(e)).toEqual({ outil: "equipement", element: e });
    expect(lireElementBibliotheque({ ...e, parametres: { ...e.parametres, ports: [p, p] } })).toBeNull();
  });
  it("refuse les ports absents, répétés, incomplets ou non numériques", () => {
    for (const liste of [[], [p, p], [{ ...p, z: null }], [{ ...p, x: "1" }], [{ ...p, id: "" }], [{}]]) {
      expect(lire(liste)).toMatchObject({ ok: true, elements: [], refus: [{ ligne: 2, motif: "ports" }] });
    }
    expect(lire([p], "")).toMatchObject({ ok: true, elements: [], refus: [{ motif: "profondeur" }] });
  });
});
