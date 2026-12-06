import { describe, expect, it } from "vitest";
import {
  appliquerColoris,
  appliquerColorisRvb,
  colorisNeutre,
  declinerColoris,
  nomMatierePris,
  filtreCssColoris,
  lireColoris,
} from "./coloris.js";
import { lireModelePlanche } from "./delta.js";
import { ajouterRectangle, modeleVide, modifierAnnotations, type Modele } from "./geometrie-libre.js";
import { cleImageTexture, retirerTextureMatiere, type TextureMatiere } from "./textures.js";
import { v3 } from "./vecteur.js";

const E = "a".repeat(64);
const texture: TextureMatiere = { empreinte: E, largeur: 0.23, hauteur: 0.15, licence: "essai", largeurPx: 460, hauteurPx: 300, type: "image/png" };
const IMAGE = "data:image/png;base64,iVBORw0KGgo=";
const planche = (): Modele =>
  modifierAnnotations(ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele, (a) => {
    a.materiaux["m1"] = { id: "m1", nom: "Brique", couleur: "#a5532f", texture };
    a.materiaux["m2"] = { id: "m2", nom: "Enduit", couleur: "#eeeeee" };
    a.textures[cleImageTexture(E)] = { id: cleImageTexture(E), empreinte: E, image: IMAGE };
  }).modele;
const rose = { teinte: -18, saturation: 70, luminosite: 112 };

describe("F12 lot 7b : coloris", () => {
  it("réglages bornés, relus strictement ; neutre = 0 °, 100 %, 100 %", () => {
    expect(lireColoris({ ...rose, couleurOrigine: "#A5532F" })).toEqual({ ...rose, couleurOrigine: "#a5532f" });
    expect(lireColoris({ ...rose, teinte: 181, couleurOrigine: "#a5532f" })).toBeNull();
    expect(lireColoris({ ...rose, saturation: -1, couleurOrigine: "#a5532f" })).toBeNull();
    expect(lireColoris({ ...rose, luminosite: 201, couleurOrigine: "#a5532f" })).toBeNull();
    expect(lireColoris({ ...rose, couleurOrigine: "rouge" })).toBeNull();
    expect(lireColoris({ ...rose, couleurOrigine: "#a5532f", autre: 1 })).toBeNull();
    expect(lireColoris({ teinte: 0, saturation: 100, couleurOrigine: "#a5532f" })).toBeNull();
    expect(colorisNeutre({ teinte: 0, saturation: 100, luminosite: 100 })).toBe(true);
    expect(colorisNeutre(rose)).toBe(false);
  });

  it("matrices des filtres CSS : le neutre ne change rien, la saturation nulle donne un gris, la luminosité multiplie", () => {
    expect(appliquerColoris("#a5532f", { teinte: 0, saturation: 100, luminosite: 100 })).toBe("#a5532f");
    const gris = appliquerColorisRvb([1, 0, 0], { teinte: 0, saturation: 0, luminosite: 100 });
    expect(Math.abs(gris[0]! - 0.213)).toBeLessThan(1e-9);
    expect(gris[0]).toBeCloseTo(gris[1]!, 9);
    expect(appliquerColoris("#404040", { teinte: 0, saturation: 100, luminosite: 200 })).toBe("#808080");
    expect(appliquerColoris("#ffffff", { teinte: 0, saturation: 100, luminosite: 200 })).toBe("#ffffff");
    // Teinte ±180 ° : un gris reste gris.
    expect(appliquerColoris("#808080", { teinte: 180, saturation: 100, luminosite: 100 })).toBe("#808080");
    expect(filtreCssColoris(rose)).toBe("hue-rotate(-18deg) saturate(70%) brightness(112%)");
  });

  it("Décliner un coloris : nouvelle matière, même empreinte, aucune image en plus, un pas", () => {
    const m = planche();
    const r = declinerColoris(m, "m1", "Brique rosée", rose);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const x = r.modele.annotations!.materiaux[r.id]!;
    expect(x.texture).toEqual(texture);
    expect(x.coloris).toEqual({ ...rose, couleurOrigine: "#a5532f" });
    expect(x.couleur).toBe(appliquerColoris("#a5532f", rose));
    expect(x.parametrique).toBeUndefined();
    expect(x.motif).toBeUndefined();
    expect(Object.keys(r.modele.annotations!.textures ?? {})).toEqual([cleImageTexture(E)]);
    expect(r.modele.annotations!.materiaux["m1"]).toEqual(m.annotations!.materiaux["m1"]);
    // Coloris d'un coloris : les réglages s'appliquent encore à l'image, la couleur repart de celle d'origine.
    const r2 = declinerColoris(r.modele, r.id, "Brique pâle", { teinte: 0, saturation: 40, luminosite: 100 });
    expect(r2.ok && r2.modele.annotations!.materiaux[r2.id]!.coloris?.couleurOrigine).toBe("#a5532f");
    // La Planche se relit (Planche enregistrée, relecture du serveur).
    expect(lireModelePlanche(JSON.parse(JSON.stringify(r.modele)))).not.toBeNull();
  });

  it("refus : matière sans texture, nom vide, réglages hors bornes ou neutres", () => {
    const m = planche();
    expect(declinerColoris(m, "m2", "x", rose)).toEqual({ ok: false, erreur: "source" });
    expect(declinerColoris(m, "absente", "x", rose)).toEqual({ ok: false, erreur: "source" });
    expect(declinerColoris(m, "m1", "  ", rose)).toEqual({ ok: false, erreur: "nom" });
    expect(declinerColoris(m, "m1", "x", { ...rose, teinte: 200 })).toEqual({ ok: false, erreur: "reglages" });
    expect(declinerColoris(m, "m1", "x", { teinte: 0, saturation: 100, luminosite: 100 })).toEqual({ ok: false, erreur: "neutre" });
  });

  it("nom déjà porté (revue de Dot sur #736) : refusé à la création, espaces de bord et casse ignorés ; l'aperçu passe", () => {
    const r = declinerColoris(planche(), "m1", "Brique rosée", rose);
    if (!r.ok) throw new Error(r.erreur);
    for (const nom of [" Brique rosée ", "brique ROSÉE", "Enduit", " Brique"]) expect(declinerColoris(r.modele, "m1", nom, rose)).toEqual({ ok: false, erreur: "nom-pris" });
    const a = declinerColoris(r.modele, "m1", " Brique rosée ", rose, { apercu: true });
    expect(a.ok && a.modele.annotations?.materiaux[a.id]?.nom).toBe("Brique rosée");
    expect(nomMatierePris(r.modele, "Brique ocre")).toBe(false);
  });

  it("relecture : un coloris illisible est refusé ; retirer la texture retire le coloris", () => {
    const r = declinerColoris(planche(), "m1", "Brique rosée", rose);
    if (!r.ok) throw new Error("coloris");
    const faux = JSON.parse(JSON.stringify(r.modele));
    faux.annotations.materiaux[r.id].coloris.teinte = 999;
    expect(lireModelePlanche(faux)).toBeNull();
    const sans = retirerTextureMatiere(r.modele, r.id)!;
    expect(sans.annotations!.materiaux[r.id]!.coloris).toBeUndefined();
    // L'image reste : la matière d'origine l'emploie encore.
    expect(sans.annotations!.textures?.[cleImageTexture(E)]).toBeDefined();
  });
});
