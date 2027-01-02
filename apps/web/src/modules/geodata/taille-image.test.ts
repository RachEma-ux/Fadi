import { describe, expect, it } from "vitest";
import { cadrerImage, COTE_IMAGE_MAX, COTE_IMAGE_MIN, LARGEUR_LEGENDE, TAILLES_IMAGE, tailleImageValide } from "./taille-image";

const bas = (t: number) => 82 * t;
const legende = (t: number) => 200 * t;

describe("GEO-105 · taille choisie de l'image exportée", () => {
  it("la carte et la légende remplissent exactement l'image, et toute la vue affichée y figure", () => {
    for (const taille of [...TAILLES_IMAGE, { largeur: 700, hauteur: 480 }, { largeur: 1001, hauteur: 2003 }]) {
      for (const vue of [{ largeur: 1040, hauteur: 760 }, { largeur: 390, hauteur: 611 }, { largeur: 1917, hauteur: 403 }]) {
        const c = cadrerImage(taille, vue, bas, legende);
        if ("hauteurMin" in c) throw new Error("taille refusée");
        expect(c.largeur + Math.round(LARGEUR_LEGENDE * c.textes)).toBe(taille.largeur);
        expect(c.hauteur + Math.ceil(bas(c.textes))).toBe(taille.hauteur);
        // Place de la carte rapportée au zoom affiché : au moins la vue, dans les deux sens.
        expect(c.largeur / c.densite).toBeGreaterThanOrEqual(vue.largeur - 1e-6);
        expect(c.hauteur / c.densite).toBeGreaterThanOrEqual(vue.hauteur - 1e-6);
        // Le canevas dessiné couvre la place prévue, avec moins d'un pixel CSS de surplus.
        for (const cote of ["largeur", "hauteur"] as const) {
          expect(Math.floor(c.conteneur[cote] * c.densite + 1e-6)).toBeGreaterThanOrEqual(c[cote]);
          expect((c.conteneur[cote] - 1) * c.densite).toBeLessThan(c[cote]);
        }
      }
    }
  });

  it("les textes suivent la taille de l'image, sans descendre sous leur taille à l'écran", () => {
    const textes = (largeur: number, hauteur: number) => { const c = cadrerImage({ largeur, hauteur }, { largeur: 800, hauteur: 600 }, bas, legende); return "textes" in c ? c.textes : null; };
    expect(textes(1920, 1080)).toBe(1.5);
    expect(textes(3840, 2160)).toBe(3);
    expect(textes(700, 500)).toBe(1);
  });

  it("une légende longue garde ses textes normaux, puis refuse la taille en donnant la hauteur nécessaire", () => {
    const longue = (t: number) => 900 * t;
    const c = cadrerImage({ largeur: 1920, hauteur: 1080 }, { largeur: 800, hauteur: 600 }, bas, longue);
    expect("textes" in c && c.textes).toBe(1);
    expect(cadrerImage({ largeur: 1280, hauteur: 720 }, { largeur: 800, hauteur: 600 }, bas, longue)).toEqual({ hauteurMin: 982 });
  });

  it("bornes : nombres entiers, de 480 à 8000 pixels", () => {
    expect(tailleImageValide({ largeur: COTE_IMAGE_MIN, hauteur: COTE_IMAGE_MAX })).toBe(true);
    for (const cote of [COTE_IMAGE_MIN - 1, COTE_IMAGE_MAX + 1, 1000.5, Number.NaN, 0]) expect(tailleImageValide({ largeur: cote, hauteur: 1000 })).toBe(false);
  });
});
