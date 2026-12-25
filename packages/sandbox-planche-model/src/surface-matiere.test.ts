/** Rugosité et relief d'une matière (FAB-176). Images d'essai fabriquées ici : seulement des en-têtes, aucune matière réelle. */
import { describe, expect, it } from "vitest";
import { ajouterDepuisBibliotheque, associerImages, lireFichierMatieres, lireMatiereBibliotheque, type ImageRecue } from "./bibliotheque-matieres.js";
import { declinerColoris } from "./coloris.js";
import { exporterGltf } from "./echanges-gltf.js";
import { ajouterRectangle, modeleVide, modifierAnnotations, peindreFacesCote, type Modele } from "./geometrie-libre.js";
import { modifierMatiere } from "./matieres.js";
import { decomposerGlb, glbDeScene, lireAccesseurs, preparerScenePresentation, type ImagesMatiere } from "./scene-presentation.js";
import { ambiancePubliee } from "./publication-presentation.js";
import { presentationSansPosition } from "./presentation-sans-position.js";
import { estJour, estSurfaceMatiere, poserSurfaceMatiere, type SurfaceMatiere } from "./surface-matiere.js";
import { retirerTextureMatiere } from "./textures.js";
import { v3 } from "./vecteur.js";

const E = (c: string) => c.repeat(64);
const image = (c: string) => ({ empreinte: E(c), largeurPx: 8, hauteurPx: 8, type: "image/jpeg" as const });
const texture = { ...image("a"), largeur: 1, hauteur: 1, licence: "Licence d'essai" };
const COMPLETE: SurfaceMatiere = { rugosite: 0.4, imageRugosite: image("b"), imageRelief: image("c"), sensRelief: "directx", imageCreux: image("d") };

const peinte = (surface?: SurfaceMatiere, avecTexture = true): Modele => {
  let m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(1, 0, 0), v3(0, 1, 0)).modele;
  m = modifierAnnotations(m, (a) => void (a.materiaux["bois"] = { id: "bois", nom: "Bois", couleur: "#805030", ...(avecTexture ? { texture } : {}), ...(surface ? { surface } : {}) })).modele;
  return peindreFacesCote(m, Object.keys(m.racine.faces), "recto", "bois").modele;
};

describe("données de surface", () => {
  it("la rugosité va de 0 à 1, le sens accompagne le relief et lui seul, une surface vide n'existe pas", () => {
    expect([COMPLETE, { rugosite: 0 }, { rugosite: 1 }, { imageCreux: image("d") }].map(estSurfaceMatiere)).toEqual([true, true, true, true]);
    const { sensRelief: _, ...sansSens } = COMPLETE;
    expect([{}, { rugosite: 1.1 }, { rugosite: "0,4" }, { rugosite: NaN }, sansSens, { sensRelief: "opengl" }, { rugosite: 0.4, brillance: 1 }, { imageCreux: { ...image("d"), empreinte: "x" } }].map(estSurfaceMatiere)).toEqual(Array(8).fill(false));
  });

  it("un jour de lecture est un jour réel", () => {
    expect(["2026-12-25", "2026-02-30", "25.12.2026", "2026-12-25T10:00"].map(estJour)).toEqual([true, false, false, false]);
  });

  it("une image demande une texture ; la valeur seule n'en demande pas", () => {
    expect(poserSurfaceMatiere(peinte(undefined, false), "bois", COMPLETE)).toBeNull();
    expect(poserSurfaceMatiere(peinte(undefined, false), "bois", { rugosite: 0.4 })?.annotations?.materiaux["bois"]?.surface).toEqual({ rugosite: 0.4 });
    expect(poserSurfaceMatiere(peinte(COMPLETE), "bois", null)?.annotations?.materiaux["bois"]).not.toHaveProperty("surface");
  });

  it("« Modifier » garde la surface s'il ne la nomme pas ; la texture retirée emporte ses images et laisse la valeur", () => {
    const m = peinte(COMPLETE), champs = { nom: "Bois", couleur: "#805030", motif: null, opacite: 1 };
    const r = modifierMatiere(m, "bois", { ...champs, nom: "Chêne" });
    if (!r.ok) throw new Error(r.erreur);
    expect(r.modele.annotations?.materiaux["bois"]?.surface).toEqual(COMPLETE);
    expect(modifierMatiere(m, "bois", { ...champs, surface: { rugosite: 2 } })).toEqual({ ok: false, erreur: "surface" });
    expect(retirerTextureMatiere(m, "bois")!.annotations?.materiaux["bois"]?.surface).toEqual({ rugosite: 0.4 });
  });

  it("un coloris garde la surface de sa matière", () => {
    const r = declinerColoris(peinte(COMPLETE), "bois", "Bois foncé", { teinte: 0, saturation: 100, luminosite: 60 });
    if (!r.ok) throw new Error(r.erreur);
    expect(Object.values(r.modele.annotations!.materiaux).map((x) => x.surface)).toEqual([COMPLETE, COMPLETE]);
  });
});

describe("fichier de la bibliothèque", () => {
  const ENTETE = "identifiant;nom;categorie;couleur;version;source;image;largeur_m;hauteur_m;licence;rugosite;image_rugosite;image_relief;sens_relief;image_creux;lue_le";
  const jpeg = Uint8Array.of(0xff, 0xd8, 0xff, 0xc0, 0, 17, 8, 0, 8, 0, 8, 3, 1, 0x11, 0, 2, 0x11, 1, 3, 0x11, 1, 0xff, 0xd9, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const images: ImageRecue[] = ["couleur", "rugosite", "relief", "creux"].map((nom, i) => ({ nom: `${nom}.jpg`, octets: jpeg, empreinte: E("abcd"[i]!) }));
  const lire = (...lignes: string[]) => {
    const lu = lireFichierMatieres([ENTETE, ...lignes].join("\n"));
    if (!lu.ok) throw new Error(lu.erreur);
    return associerImages(lu, images);
  };

  it("lit les quatre images, la valeur, le sens et le jour, puis les pose avec la matière", () => {
    const r = lire("m;Matière;Essai;#805030;1;https://exemple.test/m;couleur.jpg;1;1;Licence d'essai;0,4;rugosite.jpg;relief.jpg;DirectX;creux.jpg;2026-12-25");
    expect(r.refus).toEqual([]);
    expect(r.matieres[0]).toMatchObject({ surface: { rugosite: 0.4, sensRelief: "directx", imageRugosite: { empreinte: E("b") }, imageRelief: { empreinte: E("c") }, imageCreux: { empreinte: E("d") } }, lueLe: "2026-12-25" });
    expect(r.images.map((x) => x.nom).sort()).toEqual(["couleur.jpg", "creux.jpg", "relief.jpg", "rugosite.jpg"]);
    expect(lireMatiereBibliotheque(JSON.parse(JSON.stringify(r.matieres[0])))).toEqual(r.matieres[0]);
    const pose = ajouterDepuisBibliotheque(modeleVide(), r.matieres[0]!);
    if (pose.deja) throw new Error("deja");
    expect(pose.modele.annotations!.materiaux[pose.id]).toMatchObject({ surface: r.matieres[0]!.surface, lueLe: "2026-12-25" });
  });

  it("refuse avec son motif, sans rien deviner", () => {
    const r = lire(
      "a;A;Essai;#805030;1;fiche;couleur.jpg;1;1;Licence;1,4;;;;;",
      "b;B;Essai;#805030;1;fiche;couleur.jpg;1;1;Licence;;;relief.jpg;;;",
      "c;C;Essai;#805030;1;fiche;couleur.jpg;1;1;Licence;;;;opengl;;",
      "d;D;Essai;#805030;1;fiche;;;;;;rugosite.jpg;;;;",
      "e;E;Essai;#805030;1;https://exemple.test/e;;;;;0,4;;;;;",
      "f;F;Essai;#805030;1;fiche;couleur.jpg;1;1;Licence;;absente.jpg;;;;",
      "g;G;Essai;#805030;1;fiche;;;;;0,4;;;;;",
      // Les fichiers d'avant, dont la source est un site, restent lisibles : le jour n'est exigé qu'avec une surface.
      "h;H;Essai;#805030;1;https://exemple.test/h;;;;;;;;;;",
    );
    expect(r.refus.map((x) => [x.ligne, x.motif])).toEqual([[2, "rugosite"], [3, "sens-relief"], [4, "sens-relief"], [5, "surface-sans-image"], [6, "lue-le"], [7, "image"]]);
    expect(r.matieres.map((x) => [x.id, x.surface])).toEqual([["g", { rugosite: 0.4 }], ["h", undefined]]);
  });
});

describe("scène de présentation", () => {
  const jpeg = (n: number) => Uint8Array.of(0xff, 0xd8, 0xff, 0xdb, 0, 3, n, 0xff, 0xda, 0, 3, n, 5, 0xff, 0xd9);
  const une = (n: number) => ({ octets: jpeg(n), type: "image/jpeg" as const });
  const images = (rugosite: boolean, creux: boolean): ReadonlyMap<string, ImagesMatiere> => {
    const x = { ...une(1), surface: { rugositeEtCreux: { ...une(2), rugosite, creux }, relief: une(3) } };
    return new Map([["bois", { complete: x, allegee: x }]]);
  };
  const matiere = (json: ReturnType<typeof decomposerGlb>["json"]) => json["materials"].find((x: { name: string }) => x.name === "Bois");

  it("rugosité dans le vert, creux dans le rouge, relief à part ; l'image remplace la valeur", () => {
    const s = preparerScenePresentation(peinte(COMPLETE), { images: images(true, true) }).complete, m = matiere(s.json);
    expect(m.pbrMetallicRoughness).toMatchObject({ metallicFactor: 0, roughnessFactor: 1, baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 1 } });
    expect([m.occlusionTexture, m.normalTexture]).toEqual([{ index: 1 }, { index: 2 }]);
    expect(s.json["images"]).toHaveLength(3);
    expect(lireAccesseurs(s).length).toBeGreaterThan(0);
    // Image de rugosité absente : la valeur déclarée reste.
    const seule = matiere(preparerScenePresentation(peinte(COMPLETE), { images: images(false, true) }).complete.json);
    expect(seule.pbrMetallicRoughness).toMatchObject({ roughnessFactor: 0.4 });
    expect(seule.pbrMetallicRoughness).not.toHaveProperty("metallicRoughnessTexture");
  });

  it("sans surface : mate comme avant ; la valeur seule suffit, aussi dans l'export glTF", () => {
    const rugosite = (m: Modele) => decomposerGlb(exporterGltf(m).octets).json["materials"].find((x: { name: string }) => x.name === "Bois").pbrMetallicRoughness.roughnessFactor;
    expect([rugosite(peinte()), rugosite(peinte({ rugosite: 0.4 }))]).toEqual([0.9, 0.4]);
  });

  it("la copie sans position garde les images de surface, chacune à sa place", () => {
    const m = peinte(COMPLETE), s = preparerScenePresentation(m, { nom: "Essai", images: images(true, true) });
    const r = presentationSansPosition({ nom: "Essai", scenes: { complete: glbDeScene(s.complete), allegee: glbDeScene(s.allegee) }, ambiance: ambiancePubliee(undefined), sons: {} });
    if (!r.ok) throw new Error(r.motif);
    const { json: j, bin } = decomposerGlb(r.scenes.complete), x = matiere(j) ?? j["materials"].find((k: { normalTexture?: unknown }) => k.normalTexture);
    const premier = (t: { index: number }) => { const v = j["bufferViews"][j["images"][j["textures"][t.index].source].bufferView]; return bin[v.byteOffset + 6]; };
    expect([x.pbrMetallicRoughness.baseColorTexture, x.pbrMetallicRoughness.metallicRoughnessTexture, x.occlusionTexture, x.normalTexture].map(premier)).toEqual([1, 2, 2, 3]);
  });
});
