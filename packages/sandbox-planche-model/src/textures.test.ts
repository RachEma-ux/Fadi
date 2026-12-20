import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ajouterRectangle, modeleVide, modifierAnnotations, peindreFaces, type Modele } from "./geometrie-libre.js";
import { appliquerDeltaPlanche, differencePlanche, empreintePlanche, estDeltaPlanche, lireModelePlanche } from "./delta.js";
import {
  pointLePlusProcheDesFaces,
  niveauxReduction,
  octetsDataUri,
  reduireTexture,
  IMAGES_TEXTURES_MAX_PLANCHE,
  poidsImagesTextures,
  releveTextures,
  revenirOriginalTexture,
  cleImageTexture,
  coordonneesTexture,
  dimensionsImage,
  estImageTexture,
  estTextureMatiere,
  imageDeTexture,
  poserTextureMatiere,
  repereTexture,
  retirerTextureMatiere,
  besoinPixels,
  choisirDerive,
  dimensionsDerive,
  niveauPourAffichage,
  niveauxAProduire,
  tachesDerives,
  textureEmbarquable,
  type EtatDerive,
  type TextureMatiere,
} from "./textures.js";
import { associerImages, ajouterDepuisBibliotheque, lireFichierMatieres, lireMatiereBibliotheque, type ImageRecue } from "./bibliotheque-matieres.js";
import { v3 } from "./vecteur.js";
import { emploiMatieres } from "./matieres.js";

// Images d'essai fabriquées ici : seulement des en-têtes, aucune image réelle (les textures viennent du fichier sourcé).
function png(l: number, h: number): Uint8Array {
  const o = new Uint8Array(33);
  o.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(o.buffer).setUint32(16, l);
  new DataView(o.buffer).setUint32(20, h);
  return o;
}
function jpeg(l: number, h: number): Uint8Array {
  // SOI, APP0 de 16 octets, SOF0 (hauteur puis largeur), EOI
  const app0 = [0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const sof = [0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, l >> 8, l & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([0xff, 0xd8, ...app0, ...sof, 0xff, 0xd9]);
}
const dataUri = (o: Uint8Array, type = "image/png") => `data:${type};base64,${Buffer.from(o).toString("base64")}`;
const E1 = "a".repeat(64);
const E2 = "b".repeat(64);
const texture = (empreinte = E1, largeur = 0.5, hauteur = 0.25): TextureMatiere => ({ empreinte, largeur, hauteur, licence: "licence d'essai", largeurPx: 4, hauteurPx: 2, type: "image/png" });

function planche(): Modele {
  let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
  m = modifierAnnotations(m, (a) => {
    a.materiaux["m1"] = { id: "m1", nom: "Parquet", couleur: "#b08a5a" };
    a.materiaux["m2"] = { id: "m2", nom: "Pierre", couleur: "#a8a29a" };
  }).modele;
  return peindreFaces(m, Object.keys(m.racine.faces), "m1").modele;
}

describe("F12 lot 5a — en-têtes d'image", () => {
  it("lit le genre et les dimensions d'un PNG et d'un JPEG", () => {
    expect(dimensionsImage(png(640, 480))).toEqual({ type: "image/png", largeurPx: 640, hauteurPx: 480 });
    expect(dimensionsImage(jpeg(1024, 300))).toEqual({ type: "image/jpeg", largeurPx: 1024, hauteurPx: 300 });
  });
  it("refuse ce qui n'est ni PNG ni JPEG, ou une image tronquée", () => {
    expect(dimensionsImage(new TextEncoder().encode("GIF89a........................"))).toBeNull();
    expect(dimensionsImage(png(0, 10))).toBeNull();
    expect(dimensionsImage(jpeg(10, 10).slice(0, 8))).toBeNull();
    expect(dimensionsImage(new Uint8Array(0))).toBeNull();
  });
});

describe("F12 lot 5a — texture d'une matière", () => {
  it("forme : empreinte, taille réelle positive, licence obligatoire, pixels bornés", () => {
    expect(estTextureMatiere(texture())).toBe(true);
    expect(estTextureMatiere({ ...texture(), auteur: "A. Auteur" })).toBe(true);
    expect(estTextureMatiere({ ...texture(), licence: " " })).toBe(false);
    expect(estTextureMatiere({ ...texture(), largeur: 0 })).toBe(false);
    expect(estTextureMatiere({ ...texture(), hauteur: Number.NaN })).toBe(false);
    expect(estTextureMatiere({ ...texture(), empreinte: "xyz" })).toBe(false);
    expect(estTextureMatiere({ ...texture(), largeurPx: 9000 })).toBe(false); // lot 5c : 8 192 px au plus
    expect(estTextureMatiere({ ...texture(), type: "image/gif" })).toBe(false);
    expect(estTextureMatiere({ ...texture(), inconnu: 1 })).toBe(false);
    const img = { id: cleImageTexture(E1), empreinte: E1, image: dataUri(png(4, 2)) };
    expect(estImageTexture(cleImageTexture(E1), img)).toBe(true);
    expect(estImageTexture(cleImageTexture(E2), img)).toBe(false);
    expect(estImageTexture(cleImageTexture(E1), { ...img, image: "data:image/gif;base64,AAAA" })).toBe(false);
  });

  it("poser garde l'image une seule fois par empreinte ; retirer la purge quand plus personne ne l'emploie", () => {
    const img = dataUri(png(4, 2));
    let m = poserTextureMatiere(planche(), "m1", texture(), img)!;
    m = poserTextureMatiere(m, "m2", texture(), img)!;
    expect(Object.keys(m.annotations!.textures!)).toEqual([cleImageTexture(E1)]);
    expect(imageDeTexture(m, m.annotations!.materiaux["m1"]!.texture!)).toBe(img);
    expect(poserTextureMatiere(m, "absente", texture(), img)).toBeNull();
    expect(poserTextureMatiere(planche(), "m1", texture(E2), "pas une image")).toBeNull();
    m = retirerTextureMatiere(m, "m1")!;
    expect(m.annotations!.materiaux["m1"]!.texture).toBeUndefined();
    expect(Object.keys(m.annotations!.textures!)).toEqual([cleImageTexture(E1)]);
    m = retirerTextureMatiere(m, "m2")!;
    expect(m.annotations!.textures ?? {}).toEqual({});
    expect(retirerTextureMatiere(m, "m2")).toBeNull();
    // La couleur reste la teinte de la vue sans texture et des plans.
    expect(m.annotations!.materiaux["m1"]!.couleur).toBe("#b08a5a");
  });

  it("passe par le delta et se relit ; les Planches sans texture se relisent sans changement", () => {
    const avant = planche();
    expect(empreintePlanche(lireModelePlanche(JSON.parse(JSON.stringify(avant)))!)).toBe(empreintePlanche(avant));
    const apres = poserTextureMatiere(avant, "m1", texture(), dataUri(png(4, 2)))!;
    const d = differencePlanche(avant, apres)!;
    expect(estDeltaPlanche(JSON.parse(JSON.stringify(d)))).toBe(true);
    expect(empreintePlanche(appliquerDeltaPlanche(avant, d))).toBe(empreintePlanche(apres));
    const relu = lireModelePlanche(JSON.parse(JSON.stringify(apres)))!;
    expect(empreintePlanche(relu)).toBe(empreintePlanche(apres));
    expect(relu.annotations!.materiaux["m1"]!.texture).toEqual(texture());
    // Une texture mal formée dans un delta est refusée.
    const mauvais = JSON.parse(JSON.stringify(d));
    for (const v of Object.values(mauvais.annotations?.materiaux ?? {}) as { texture?: { licence: string } }[]) if (v.texture) v.texture.licence = "";
    expect(estDeltaPlanche(mauvais)).toBe(false);
  });
});

describe("F12 lot 5a — plaquage plan à l'échelle", () => {
  it("une unité de texture = la taille réelle du motif, sur une face inclinée", () => {
    // Pan de toit incliné à 30° : premier sommet à l'origine, première arête le long de x.
    const c = Math.cos(Math.PI / 6), s = Math.sin(Math.PI / 6);
    const ext = [v3(0, 0, 0), v3(3, 0, 0), v3(3, 2 * c, 2 * s), v3(0, 2 * c, 2 * s)];
    const n = v3(0, -s, c);
    const R = repereTexture(ext, n)!;
    expect(R.u.x).toBeCloseTo(1);
    const uv = coordonneesTexture(ext, n, { largeur: 0.5, hauteur: 0.25 }, ext)!;
    const attendu = [0, 0, 6, 0, 6, 8, 0, 8];
    uv.forEach((x, i) => expect(x).toBeCloseTo(attendu[i]!, 9));
  });
  it("saute une première arête nulle ; face dégénérée = null", () => {
    const ext = [v3(1, 1, 0), v3(1, 1, 0), v3(1, 3, 0), v3(0, 3, 0)];
    const R = repereTexture(ext, v3(0, 0, 1))!;
    expect(R.u.y).toBeCloseTo(1);
    expect(coordonneesTexture([v3(0, 0, 0), v3(0, 0, 0), v3(0, 0, 0)], v3(0, 0, 1), { largeur: 1, hauteur: 1 }, [])).toBeNull();
  });
});

describe("F12 lot 5a — bibliothèque texturée", () => {
  const ENTETE = "identifiant;nom;categorie;couleur;version;source;image;largeur_m;hauteur_m;licence;auteur";
  const fichier = [
    ENTETE,
    "bois.chene;Chêne;Bois;#b08a5a;1;fiche A;chene.png;0,5;0,25;licence libre X;A. Auteur",
    "pierre.gris;Pierre;Pierre;#a8a29a;1;fiche B;pierre.jpg;1;1;licence libre X;",
    "sans.taille;Sans taille;Bois;#b08a5a;1;fiche C;chene.png;;0,25;licence libre X;",
    "sans.licence;Sans licence;Bois;#b08a5a;1;fiche D;chene.png;0,5;0,25;;",
    "image.absente;Image absente;Bois;#b08a5a;1;fiche E;absente.png;0,5;0,25;licence libre X;",
    "image.gif;Image gif;Bois;#b08a5a;1;fiche F;dessin.gif;0,5;0,25;licence libre X;",
    "image.grande;Image grande;Bois;#b08a5a;1;fiche G;grande.png;0,5;0,25;licence libre X;",
    "unie;Unie;Bois;#b08a5a;1;fiche H;;;;;",
  ].join("\n");
  const images: ImageRecue[] = [
    { nom: "CHENE.png", octets: png(4, 2), empreinte: E1 },
    { nom: "pierre.jpg", octets: jpeg(8, 8), empreinte: E2 },
    { nom: "dessin.gif", octets: new TextEncoder().encode("GIF89a0000000000000000000000"), empreinte: "c".repeat(64) },
    { nom: "grande.png", octets: png(9000, 10), empreinte: "d".repeat(64) },
    { nom: "inutile.png", octets: png(2, 2), empreinte: "e".repeat(64) },
  ];

  it("refuse avec motif : taille absente, licence absente, image manquante, format, bornes", () => {
    const lu = lireFichierMatieres(fichier);
    expect(lu.ok).toBe(true);
    if (!lu.ok) return;
    expect(lu.refus.map((r) => [r.ligne, r.motif])).toEqual([[4, "taille"], [5, "licence"]]);
    const r = associerImages(lu, images);
    expect(r.refus.map((x) => [x.ligne, x.motif])).toEqual([[4, "taille"], [5, "licence"], [6, "image"], [7, "image-format"], [8, "image-bornes"]]);
    expect(r.matieres.map((x) => x.id)).toEqual(["bois.chene", "pierre.gris", "unie"]);
    expect(r.matieres[0]!.texture).toEqual({ empreinte: E1, largeur: 0.5, hauteur: 0.25, licence: "licence libre X", auteur: "A. Auteur", largeurPx: 4, hauteurPx: 2, type: "image/png" });
    expect(r.matieres[1]!.texture?.type).toBe("image/jpeg");
    expect(r.matieres[2]!.texture).toBeUndefined();
    expect(r.images.map((x) => x.empreinte).sort()).toEqual([E1, E2]);
    expect(lireMatiereBibliotheque(JSON.parse(JSON.stringify(r.matieres[0])))).toEqual(r.matieres[0]);
  });

  it("« Ajouter » pose la matière texturée en un pas avec son image ; sans image, elle entre avec sa texture servie (lot 5c)", () => {
    const lu = lireFichierMatieres(fichier);
    if (!lu.ok) throw new Error("lecture");
    const chene = associerImages(lu, images).matieres[0]!;
    const img = dataUri(png(4, 2));
    const r = ajouterDepuisBibliotheque(planche(), chene, img);
    if (r.deja) throw new Error("deja");
    expect(r.modele.annotations!.materiaux[r.id]!.texture).toEqual(chene.texture);
    expect(r.modele.annotations!.textures![cleImageTexture(E1)]!.image).toBe(img);
    const sans = ajouterDepuisBibliotheque(planche(), chene);
    if (sans.deja) throw new Error("deja");
    expect(sans.modele.annotations!.materiaux[sans.id]!.texture).toEqual(chene.texture);
    expect(sans.modele.annotations!.textures?.[cleImageTexture(E1)]).toBeUndefined();
    // Au-delà de 4 096 px de côté, la copie n'entre pas dans la Planche, même fournie.
    const grande = { ...chene, texture: { ...chene.texture!, largeurPx: 6000 } };
    const g = ajouterDepuisBibliotheque(planche(), grande, img);
    if (g.deja) throw new Error("deja");
    expect(g.modele.annotations!.materiaux[g.id]!.texture?.largeurPx).toBe(6000);
    expect(g.modele.annotations!.textures?.[cleImageTexture(E1)]).toBeUndefined();
  });
});

describe("F12 lot 5a — sans donnée", () => {
  it("aucune image, taille ni licence dans le code du modèle", () => {
    for (const f of ["textures.ts", "bibliotheque-matieres.ts"]) {
      const src = readFileSync(new URL(`./${f}`, import.meta.url), "utf8");
      expect(src).not.toMatch(/data:image\/(png|jpeg);base64,[A-Za-z0-9+/]{8}/);
      expect(src).not.toMatch(/\bCC[- ]BY\b|Creative Commons|domaine public|CC0/i);
      expect(src).not.toMatch(/largeur:\s*\d|hauteur:\s*\d/);
    }
  });
});

describe("F12 lot 5a — supprimer une matière texturée", () => {
  it("l'image quitte la Planche quand plus aucune matière ne l'emploie", async () => {
    const { supprimerMatiere } = await import("./matieres.js");
    const img = dataUri(png(4, 2));
    let m = poserTextureMatiere(planche(), "m1", texture(), img)!;
    m = poserTextureMatiere(m, "m2", texture(), img)!;
    const r1 = supprimerMatiere(m, "m1", null);
    expect(r1.ok && Object.keys(r1.modele.annotations!.textures!)).toEqual([cleImageTexture(E1)]);
    if (!r1.ok) return;
    const r2 = supprimerMatiere(r1.modele, "m2", null);
    expect(r2.ok && r2.modele.annotations!.textures).toBeUndefined();
  });
});

// --- (F12, lot 5c, repris de #699) Dérivés et choix du dérivé par le moteur 3D ---------------------------------------
const IMAGE_5C = "b".repeat(64);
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
    const t = tachesDerives(IMAGE_5C, { largeur: 2048, hauteur: 1024 });
    expect(t).toHaveLength(6);
    expect(t[0]).toEqual({ methode: "texture.derive", version: 1, image: IMAGE_5C, niveau: "vignette", format: "webp", largeur: 256, hauteur: 128 });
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

describe("texture servie par le serveur (F12, lot 5c)", () => {
  it("embarquable jusqu'à 4 096 px de côté ; au-delà, servie seulement", () => {
    expect(textureEmbarquable({ largeurPx: 4096, hauteurPx: 100 })).toBe(true);
    expect(textureEmbarquable({ largeurPx: 5000, hauteurPx: 100 })).toBe(false);
    expect(estTextureMatiere({ empreinte: IMAGE_5C, largeur: 1, hauteur: 1, licence: "CC0", largeurPx: 8192, hauteurPx: 8192, type: "image/png" })).toBe(true);
    expect(estTextureMatiere({ empreinte: IMAGE_5C, largeur: 1, hauteur: 1, licence: "CC0", largeurPx: 8193, hauteurPx: 10, type: "image/png" })).toBe(false);
  });
});

describe("point des faces le plus proche de la caméra (F12, lot 5c, résolution des textures servies)", () => {
  const sol = { exterieur: [v3(0, 0, 0), v3(4, 0, 0), v3(4, 3, 0), v3(0, 3, 0)], normale: v3(0, 0, 1) };
  it("au-dessus de la face : sa projection (le centre vu de près), pas un sommet", () => {
    expect(pointLePlusProcheDesFaces([sol], v3(2, 1.5, 0.2))).toEqual(v3(2, 1.5, 0));
  });
  it("hors du contour : le plus proche des bords ; sans face : rien", () => {
    expect(pointLePlusProcheDesFaces([sol], v3(6, 1, 1))).toEqual(v3(4, 1, 0));
    expect(pointLePlusProcheDesFaces([], v3(0, 0, 1))).toBeNull();
  });
});

describe("F12 lot 6 — poids des textures, réduction annulable, textures manquantes", () => {
  const grande = (empreinte = E1): TextureMatiere => ({ ...texture(empreinte), largeurPx: 4096, hauteurPx: 2048 });
  const avecCopie = () => poserTextureMatiere(planche(), "m1", grande(), dataUri(png(4096, 2048)))!;
  it("relevé : une ligne par image, matières, faces, copie et son poids ; sans copie : null", () => {
    let m = avecCopie();
    // m2 : texture sans copie dans la Planche (servie par le serveur ou manquante, selon le serveur).
    m = modifierAnnotations(m, (a) => {
      a.materiaux["m2"] = { ...a.materiaux["m2"]!, texture: grande(E2) };
    }).modele;
    const r = releveTextures(m, emploiMatieres(m));
    expect(r.map((x) => [x.matieres[0]!.nom, x.faces, x.copie?.octets ?? null])).toEqual([
      ["Parquet", 1, png(4096, 2048).length],
      ["Pierre", 0, null],
    ]);
    expect(octetsDataUri(dataUri(new Uint8Array(5)))).toBe(5);
  });
  it("niveaux : ceux des dérivés du lot 5c, plus petits que la copie, jamais agrandie", () => {
    expect(niveauxReduction(grande(), undefined).map((n) => [n.niveau, n.largeurPx, n.hauteurPx])).toEqual([["2k", 2048, 1024], ["1k", 1024, 512], ["vignette", 256, 128]]);
    expect(niveauxReduction(grande(), { reduction: { largeurPx: 1024, hauteurPx: 512 } }).map((n) => n.niveau)).toEqual(["vignette"]);
    expect(niveauxReduction(texture(), undefined)).toEqual([]);
  });
  it("réduire en un pas sous la même empreinte, puis revenir à l'original ; la relecture garde la réduction", () => {
    const m = avecCopie();
    const petite = dataUri(png(1024, 512));
    const reduite = reduireTexture(m, E1, petite, { largeurPx: 1024, hauteurPx: 512 });
    if (!reduite.ok) throw new Error(reduite.motif);
    const r = reduite.modele;
    expect(r.annotations!.textures![cleImageTexture(E1)]).toMatchObject({ image: petite, reduction: { largeurPx: 1024, hauteurPx: 512 } });
    expect(releveTextures(r, emploiMatieres(r))[0]!.copie?.reduction).toEqual({ largeurPx: 1024, hauteurPx: 512 });
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r)))?.annotations?.textures?.[cleImageTexture(E1)]?.reduction).toEqual({ largeurPx: 1024, hauteurPx: 512 });
    // Refus : pas plus petit, autre type que l'original, pas de copie.
    expect(reduireTexture(m, E1, petite, { largeurPx: 4096, hauteurPx: 2048 })).toEqual({ ok: false, motif: "pixels" });
    expect(reduireTexture(m, E1, dataUri(jpeg(1024, 512), "image/jpeg"), { largeurPx: 1024, hauteurPx: 512 })).toEqual({ ok: false, motif: "image" });
    expect(reduireTexture(planche(), E1, petite, { largeurPx: 1024, hauteurPx: 512 })).toEqual({ ok: false, motif: "sans-copie" });
    const retour = revenirOriginalTexture(r, E1, dataUri(png(4096, 2048)));
    expect(retour.ok && retour.modele.annotations!.textures![cleImageTexture(E1)]).toEqual({ id: cleImageTexture(E1), empreinte: E1, image: dataUri(png(4096, 2048)) });
    expect(revenirOriginalTexture(m, E1, dataUri(png(4096, 2048)))).toEqual({ ok: false, motif: "sans-reduction" });
  });
  it("réduire : refusé si le nouvel encodage, plus lourd, ferait dépasser le budget des images de la Planche", () => {
    // Une autre copie occupe presque tout le budget ; la « réduction » ré-encodée pèse plus que la copie actuelle.
    const lourde = (o: number) => dataUri(new Uint8Array([...png(4096, 2048), ...new Uint8Array(o)]));
    let m = avecCopie();
    const autre = lourde(Math.floor(((IMAGES_TEXTURES_MAX_PLANCHE - m.annotations!.textures![cleImageTexture(E1)]!.image.length - 200) * 3) / 4));
    m = modifierAnnotations(m, (a) => {
      a.textures[cleImageTexture(E2)] = { id: cleImageTexture(E2), empreinte: E2, image: autre };
    }).modele;
    expect(poidsImagesTextures(m)).toBeLessThanOrEqual(IMAGES_TEXTURES_MAX_PLANCHE);
    expect(reduireTexture(m, E1, dataUri(new Uint8Array([...png(1024, 512), ...new Uint8Array(600)])), { largeurPx: 1024, hauteurPx: 512 })).toEqual({ ok: false, motif: "budget" });
    expect(reduireTexture(m, E1, dataUri(png(1024, 512)), { largeurPx: 1024, hauteurPx: 512 }).ok).toBe(true);
  });
  it("une réduction mal formée est refusée à la relecture", () => {
    const img = { id: cleImageTexture(E1), empreinte: E1, image: dataUri(png(4, 2)) };
    expect(estImageTexture(cleImageTexture(E1), { ...img, reduction: { largeurPx: 2, hauteurPx: 1 } })).toBe(true);
    expect(estImageTexture(cleImageTexture(E1), { ...img, reduction: { largeurPx: 0, hauteurPx: 1 } })).toBe(false);
    expect(estImageTexture(cleImageTexture(E1), { ...img, reduction: { largeurPx: 2, hauteurPx: 1, autre: 1 } })).toBe(false);
  });
});
