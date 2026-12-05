import { describe, expect, it } from "vitest";
import { exporterPalette, importerPalette, lirePalette, textePalette } from "./bibliotheque-matieres.js";
import { modeleVide, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { modifierMatiere } from "./matieres.js";
import {
  besoinPixels,
  choisirDerive,
  dimensionsDerive,
  hauteurProportionnelle,
  imagesDuModele,
  lireTexture,
  niveauPourAffichage,
  niveauxAProduire,
  poserTexture,
  repereTexture,
  tachesDerives,
  uvTexture,
  type EtatDerive,
} from "./textures.js";
import { v3 } from "./vecteur.js";

const IMAGE = "a".repeat(64);
const TEXTURE = {
  image: IMAGE,
  nomFichier: "brique-rouge.jpg",
  pixels: { largeur: 4096, hauteur: 2048 },
  largeur: 2,
  hauteur: 1,
  rotation: 0,
  source: "Photo, chantier rue des Tanneurs, 2026",
  licence: "creation-personnelle",
};

function avecMatiere(): Modele {
  return modifierAnnotations(modeleVide(), (a) => {
    a.materiaux["m1"] = { id: "m1", nom: "Brique rouge", couleur: "#a4472f" };
  }).modele;
}

describe("lireTexture : refus motivés, rien n'est complété (F12, lot 4)", () => {
  it("accepte une texture complète et normalise l'empreinte", () => {
    const r = lireTexture({ ...TEXTURE, image: IMAGE.toUpperCase() });
    expect(r).toEqual({ ok: true, texture: { ...TEXTURE, image: IMAGE } });
  });

  it.each([
    ["image", { image: "123" }],
    ["nom-fichier", { nomFichier: "../x.jpg" }],
    ["pixels", { pixels: { largeur: 9000, hauteur: 10 } }],
    ["largeur", { largeur: undefined }],
    ["largeur", { largeur: 0 }],
    ["hauteur", { hauteur: -1 }],
    ["rotation", { rotation: 45 }],
    ["source", { source: "  " }],
    ["licence", { licence: "domaine-public" }],
    ["precision-licence", { licence: "autre" }],
  ])("refuse « %s »", (erreur, change) => {
    expect(lireTexture({ ...TEXTURE, ...change })).toEqual({ ok: false, erreur });
  });

  it("garde la précision d'une licence « autre »", () => {
    const r = lireTexture({ ...TEXTURE, licence: "autre", precisionLicence: " Licence du fabricant " });
    expect(r.ok && r.texture.precisionLicence).toBe("Licence du fabricant");
  });

  it("tire la hauteur des proportions de l'image", () => {
    expect(hauteurProportionnelle(2, { largeur: 4096, hauteur: 2048 })).toBe(1);
    expect(hauteurProportionnelle(1.5, { largeur: 3000, hauteur: 2000 })).toBe(1);
    expect(hauteurProportionnelle(1, { largeur: 3, hauteur: 1 })).toBe(0.3333);
  });
});

describe("poserTexture : un pas, la matière garde tout le reste", () => {
  it("pose, remplace puis retire la texture", () => {
    const m = avecMatiere();
    const r = poserTexture(m, "m1", TEXTURE);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const mat = r.modele.annotations!.materiaux["m1"]!;
    expect(mat.couleur).toBe("#a4472f");
    expect(mat.texture?.largeur).toBe(2);
    expect(imagesDuModele(r.modele)).toEqual([IMAGE]);
    const tournee = poserTexture(r.modele, "m1", { ...TEXTURE, rotation: 90 });
    expect(tournee.ok && tournee.modele.annotations!.materiaux["m1"]!.texture?.rotation).toBe(90);
    const retiree = poserTexture(r.modele, "m1", null);
    expect(retiree.ok && retiree.modele.annotations!.materiaux["m1"]).toEqual({ id: "m1", nom: "Brique rouge", couleur: "#a4472f" });
  });

  it("refuse sans rien changer", () => {
    const m = avecMatiere();
    expect(poserTexture(m, "m1", { ...TEXTURE, licence: undefined })).toEqual({ ok: false, erreur: "licence" });
    expect(poserTexture(m, "inconnue", TEXTURE)).toEqual({ ok: false, erreur: "absente" });
  });

  it("modifier la matière (nom, couleur) garde sa texture", () => {
    const r = poserTexture(avecMatiere(), "m1", TEXTURE);
    if (!r.ok) throw new Error("pose");
    const mod = modifierMatiere(r.modele, "m1", { nom: "Brique", couleur: "#993322", motif: null, opacite: 1 });
    expect(mod.ok && mod.modele.annotations!.materiaux["m1"]!.texture?.image).toBe(IMAGE);
  });
});

describe("dérivés : jamais agrandis, contrat de tâche du Compute Engine", () => {
  it.each([
    [{ largeur: 4096, hauteur: 2048 }, ["vignette", "1k", "2k", "4k"]],
    [{ largeur: 3000, hauteur: 2000 }, ["vignette", "1k", "2k", "4k"]],
    [{ largeur: 2048, hauteur: 2048 }, ["vignette", "1k", "2k"]],
    [{ largeur: 500, hauteur: 300 }, ["vignette", "1k"]],
    [{ largeur: 8192, hauteur: 100 }, ["vignette", "1k", "2k", "4k"]],
  ])("%j → %j", (pixels, niveaux) => {
    expect(niveauxAProduire(pixels)).toEqual(niveaux);
  });

  it("ramène le plus grand côté à la cote, jamais au-delà de l'original", () => {
    expect(dimensionsDerive({ largeur: 4096, hauteur: 2048 }, "1k")).toEqual({ largeur: 1024, hauteur: 512 });
    expect(dimensionsDerive({ largeur: 3000, hauteur: 2000 }, "4k")).toEqual({ largeur: 3000, hauteur: 2000 });
    expect(dimensionsDerive({ largeur: 500, hauteur: 300 }, "vignette")).toEqual({ largeur: 256, hauteur: 154 });
  });

  it("une tâche par niveau et par format (WebP et KTX2)", () => {
    const t = tachesDerives(IMAGE, { largeur: 2048, hauteur: 1024 });
    expect(t).toHaveLength(6);
    expect(t[0]).toEqual({ methode: "texture.derive", version: 1, image: IMAGE, niveau: "vignette", format: "webp", largeur: 256, hauteur: 128 });
    expect(t.filter((x) => x.format === "ktx2").map((x) => x.niveau)).toEqual(["vignette", "1k", "2k"]);
  });
});

describe("choix du dérivé par le moteur 3D", () => {
  const pixels = { largeur: 4096, hauteur: 2048 };
  it("besoin en pixels selon la taille affichée", () => {
    expect(besoinPixels(2, 300, 2)).toBe(1200);
    expect(besoinPixels(0, 300)).toBe(0);
  });

  it("plus petit niveau qui couvre le besoin, sinon le plus grand", () => {
    expect(niveauPourAffichage(800, pixels)).toBe("1k");
    expect(niveauPourAffichage(1200, pixels)).toBe("2k");
    expect(niveauPourAffichage(10_000, pixels)).toBe("4k");
    expect(niveauPourAffichage(3000, { largeur: 1000, hauteur: 1000 })).toBe("1k");
  });

  it("KTX2 d'abord s'il est lu, sinon WebP ; le niveau prêt le plus proche ; null sans aucun prêt", () => {
    const d: EtatDerive[] = [
      { niveau: "vignette", format: "webp", etat: "pret" },
      { niveau: "1k", format: "webp", etat: "pret" },
      { niveau: "2k", format: "webp", etat: "a-produire" },
      { niveau: "2k", format: "ktx2", etat: "a-produire" },
      { niveau: "4k", format: "webp", etat: "pret" },
      { niveau: "1k", format: "ktx2", etat: "pret" },
    ];
    expect(choisirDerive(d, "1k", true)).toEqual({ niveau: "1k", format: "ktx2" });
    expect(choisirDerive(d, "1k", false)).toEqual({ niveau: "1k", format: "webp" });
    expect(choisirDerive(d, "2k", false)).toEqual({ niveau: "4k", format: "webp" });
    expect(choisirDerive(d.filter((x) => x.niveau !== "4k"), "2k", false)).toEqual({ niveau: "1k", format: "webp" });
    expect(choisirDerive([{ niveau: "vignette", format: "webp", etat: "pret" }], "2k", false)).toEqual({ niveau: "vignette", format: "webp" });
    expect(choisirDerive([{ niveau: "1k", format: "webp", etat: "a-produire" }], "1k", true)).toBeNull();
  });
});

describe("pose sur une face, à l'échelle", () => {
  it("mur face au sud : u vers x, v vers le haut", () => {
    const r = repereTexture(v3(0, -1, 0));
    expect(r.u.x).toBeCloseTo(1);
    expect(r.v.z).toBeCloseTo(1);
    expect(uvTexture(v3(4, 0, 2.2), r, { largeur: 2, hauteur: 1, rotation: 0 })).toEqual([2, 2.2]);
  });

  it("sol : u suit x, v suit y", () => {
    const r = repereTexture(v3(0, 0, 1));
    expect(r.u).toEqual(v3(1, 0, 0));
    expect(r.v.y).toBeCloseTo(1);
  });

  it("rotation de 90° : la hauteur de l'image le long de u", () => {
    const r = repereTexture(v3(0, -1, 0));
    const [s, t] = uvTexture(v3(1, 0, 0), r, { largeur: 2, hauteur: 0.5, rotation: 90 });
    expect(s).toBeCloseTo(0);
    expect(t).toBeCloseTo(-2);
  });
});

describe("palette : transporte la texture sans l'image", () => {
  it("exporte puis réimporte la pose et l'empreinte", () => {
    const r = poserTexture(avecMatiere(), "m1", TEXTURE);
    if (!r.ok) throw new Error("pose");
    const p = exporterPalette(r.modele);
    expect(p.matieres[0]!.texture).toEqual(TEXTURE);
    const lu = lirePalette(textePalette(p));
    expect(lu.ok).toBe(true);
    if (!lu.ok) return;
    const imp = importerPalette(modeleVide(), lu.palette);
    expect(Object.values(imp!.modele.annotations!.materiaux)[0]!.texture).toEqual(TEXTURE);
  });

  it("refuse une palette dont la texture est mal formée", () => {
    const texte = JSON.stringify({ format: "fadi-palette", version: 1, matieres: [{ nom: "Brique", couleur: "#a4472f", texture: { ...TEXTURE, largeur: 0 } }] });
    expect(lirePalette(texte)).toEqual({ ok: false, erreur: "matiere", detail: "1" });
  });
});
