import { describe, expect, it } from "vitest";
import { ajouterRectangle, modeleVide, modifierAnnotations, peindreFaces, type Modele } from "./geometrie-libre.js";
import {
  BORNES_MATIERES,
  FORMAT_PALETTE,
  VERSION_PALETTE,
  ajouterDepuisBibliotheque,
  bilanImportPalette,
  categoriesMatieres,
  exporterPalette,
  importerPalette,
  lireFichierMatieres,
  lireMatiereBibliotheque,
  lirePalette,
  matiereIssueDe,
  matieresAJour,
  textePalette,
  type MatiereBibliotheque,
} from "./bibliotheque-matieres.js";
import { v3 } from "./vecteur.js";

const FICHIER = [
  "Identifiant;Nom;Catégorie;Couleur;Version;Source;Opacité;Épaisseur",
  "bois.meleze;Mélèze brut;Bois;#C49A68;1;fiche fabricant A;;0,022",
  "verre.clair;Verre clair;Verre;#9cc3d8;1;fiche fabricant B;40 %;",
  "metal.zinc;Zinc;Métal;gris anthracite;1;fiche C;;",
  "metal.alu;Aluminium;Métal;#c3c7ca;1;;;",
  "bois.meleze;Mélèze brut;Bois;#C49A68;1;fiche fabricant A;;0,022",
  "bois.meleze;Mélèze brut;Bois;#b08a5a;2;fiche fabricant A, rév.;;0,022",
].join("\n");

describe("F12 lot 2 — fichier de bibliothèque de matières", () => {
  it("lit les colonnes en ordre libre, normalise la couleur, l'opacité et l'épaisseur, refuse avec motif", () => {
    const r = lireFichierMatieres(FICHIER);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.matieres.map((x) => `${x.id}@${x.version}`)).toEqual(["bois.meleze@1", "verre.clair@1", "bois.meleze@2"]);
    expect(r.matieres[0]).toEqual({ id: "bois.meleze", version: 1, nom: "Mélèze brut", categorie: "Bois", couleur: "#c49a68", epaisseur: 0.022, source: "fiche fabricant A" });
    expect(r.matieres[1]!.opacite).toBe(0.4);
    expect(r.refus).toEqual([
      { ligne: 4, motif: "couleur" },
      { ligne: 5, motif: "source" },
      { ligne: 6, motif: "doublon" },
    ]);
  });

  it("refuse un fichier vide ou un en-tête incomplet", () => {
    expect(lireFichierMatieres("")).toMatchObject({ ok: false, erreur: "vide" });
    expect(lireFichierMatieres("identifiant;nom;couleur")).toMatchObject({ ok: false, erreur: "en-tete" });
    expect(lireFichierMatieres("identifiant;nom;categorie;couleur;version;source;prix")).toMatchObject({ ok: false, erreur: "en-tete" });
  });

  it("garde la version la plus haute et liste les catégories du fichier", () => {
    const r = lireFichierMatieres(FICHIER);
    if (!r.ok) throw new Error();
    const a = matieresAJour(r.matieres);
    expect(a.map((x) => `${x.id}@${x.version}`)).toEqual(["bois.meleze@2", "verre.clair@1"]);
    expect(categoriesMatieres(a)).toEqual([
      { nom: "Bois", n: 1 },
      { nom: "Verre", n: 1 },
    ]);
  });

  it("relit une matière rendue par l'API avec les mêmes règles", () => {
    const x = { id: "a", version: 1, nom: "A", categorie: "C", couleur: "#AABBCC", source: "s", opacite: 1 };
    expect(lireMatiereBibliotheque(x)).toEqual({ id: "a", version: 1, nom: "A", categorie: "C", couleur: "#aabbcc", source: "s" });
    expect(lireMatiereBibliotheque({ ...x, couleur: "rouge" })).toBeNull();
    expect(lireMatiereBibliotheque({ ...x, inconnu: 1 })).toBeNull();
    expect(lireMatiereBibliotheque({ ...x, opacite: 0 })).toBeNull();
  });
});

const meleze: MatiereBibliotheque = { id: "bois.meleze", version: 2, nom: "Mélèze brut", categorie: "Bois", couleur: "#c49a68", epaisseur: 0.022, source: "fiche A" };

function planche(): Modele {
  let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
  m = modifierAnnotations(m, (a) => {
    a.materiaux["m1"] = { id: "m1", nom: "Brique rouge", couleur: "#b5654a" };
    a.materiaux["m2"] = { id: "m2", nom: "Enduit blanc", couleur: "#ece5d3", motif: "h1" };
  }).modele;
  return peindreFaces(m, Object.keys(m.racine.faces), "m1").modele;
}

describe("F12 lot 2 — ajouter depuis la bibliothèque", () => {
  it("copie la matière avec sa provenance, une seule fois", () => {
    const r = ajouterDepuisBibliotheque(planche(), meleze);
    expect(r.deja).toBe(false);
    if (r.deja) return;
    expect(r.modele.annotations!.materiaux[r.id]).toEqual({ id: r.id, nom: "Mélèze brut", couleur: "#c49a68", epaisseur: 0.022, source: "fiche A", bibliotheque: { id: "bois.meleze", version: 2 } });
    expect(matiereIssueDe(r.modele, "bois.meleze")?.id).toBe(r.id);
    expect(ajouterDepuisBibliotheque(r.modele, { ...meleze, version: 3 })).toEqual({ deja: true, id: r.id });
  });

  it("un nom déjà pris reçoit « (2) »", () => {
    const r = ajouterDepuisBibliotheque(planche(), { ...meleze, nom: "brique rouge" });
    expect(!r.deja && r.modele.annotations!.materiaux[r.id]!.nom).toBe("brique rouge (2)");
  });
});

describe("F12 lot 2 — palettes", () => {
  it("exporte ce que le format transporte et omet la hachure", () => {
    const a = ajouterDepuisBibliotheque(planche(), meleze);
    if (a.deja) throw new Error();
    const p = exporterPalette(a.modele);
    expect(p.matieres).toEqual([
      { nom: "Brique rouge", couleur: "#b5654a" },
      { nom: "Enduit blanc", couleur: "#ece5d3" },
      { nom: "Mélèze brut", couleur: "#c49a68", epaisseur: 0.022, source: "fiche A", bibliotheque: { id: "bois.meleze", version: 2 } },
    ]);
    expect(lirePalette(textePalette(p))).toEqual({ ok: true, palette: p });
  });

  it("importe sans écraser : déjà là, ajoutée, renommée ; en un pas", () => {
    const autre = modifierAnnotations(modeleVide(), (a) => {
      a.materiaux["x1"] = { id: "x1", nom: "Brique rouge", couleur: "#b5654a" };
      a.materiaux["x2"] = { id: "x2", nom: "Enduit blanc", couleur: "#d9c9a0" };
    }).modele;
    const p = exporterPalette(planche());
    expect(bilanImportPalette(autre, p)).toEqual([
      { nom: "Brique rouge", couleur: "#b5654a", resultat: "deja", nomFinal: "Brique rouge" },
      { nom: "Enduit blanc", couleur: "#ece5d3", resultat: "renommee", nomFinal: "Enduit blanc (2)" },
    ]);
    const r = importerPalette(autre, p)!;
    expect(r.ajoutees).toBe(1);
    const noms = Object.values(r.modele.annotations!.materiaux).map((x) => `${x.nom} ${x.couleur}`);
    expect(noms.sort()).toEqual(["Brique rouge #b5654a", "Enduit blanc #d9c9a0", "Enduit blanc (2) #ece5d3"]);
    expect(importerPalette(r.modele, p)).toBeNull();
  });

  it("un nom long tronqué pour « (2) » est reconnu quand la palette est réimportée (relecture Codex #678)", () => {
    const long = "L".repeat(BORNES_MATIERES.nom);
    const autre = modifierAnnotations(modeleVide(), (a) => {
      a.materiaux["x1"] = { id: "x1", nom: long, couleur: "#111111" };
    }).modele;
    const p = { format: FORMAT_PALETTE, version: VERSION_PALETTE, matieres: [{ nom: long, couleur: "#222222" }] } as const;
    const r = importerPalette(autre, p)!;
    expect(Object.values(r.modele.annotations!.materiaux).map((x) => x.nom)).toContain(`${long.slice(0, BORNES_MATIERES.nom - 4)} (2)`);
    expect(bilanImportPalette(r.modele, p)).toEqual([{ nom: long, couleur: "#222222", resultat: "deja", nomFinal: long }]);
    expect(importerPalette(r.modele, p)).toBeNull();
  });

  it("refuse une palette illisible sans rien changer", () => {
    expect(lirePalette("{")).toEqual({ ok: false, erreur: "json" });
    expect(lirePalette('{"format":"autre","version":1,"matieres":[]}')).toMatchObject({ erreur: "format" });
    expect(lirePalette('{"format":"fadi-palette","version":2,"matieres":[]}')).toMatchObject({ erreur: "version" });
    expect(lirePalette('{"format":"fadi-palette","version":1,"matieres":[{"nom":"A","couleur":"#000000","motif":"h1"}]}')).toEqual({ ok: false, erreur: "matiere", detail: "1" });
  });
});
