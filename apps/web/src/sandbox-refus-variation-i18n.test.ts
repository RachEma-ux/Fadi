/**
 * Suite P3 de #877 (relevé de F2, section 4) : les détails de refus de la variation par loi, affichés après le
 * motif traduit (`rubrique-variation-loi.tsx`, `candidat.detail`), viennent du modèle en français. Ils ont leur
 * entrée dans en.json pour que l'interface anglaise ne les laisse pas en français : les trois relevés par F2, puis
 * les dix autres refus de la même famille (controlerLoi, appliquerVariationOccurrences). Les textes sont produits par les
 * fonctions réelles du modèle, pas recopiés.
 */
import { expect, it } from "vitest";
import { ajouterRectangle, appliquerVariationOccurrences, controlerLoi, grouper, modeleVide, v3 } from "@parcours/sandbox-planche-model";
import en from "./lib/i18n/en.json";
import { Traducteur } from "./lib/i18n/traduire";

type Modification = Parameters<typeof appliquerVariationOccurrences>[1][number];
const neutre = { translation: v3(0, 0, 0), angle: 0, echelle: 1 };

/** Message du refus levé par la vraie fonction du modèle, sur un composant posé ; échoue si rien n'est refusé. */
function refusVariation(modifier: (id: string) => readonly Modification[] = (id) => [{ id, ...neutre, echelle: 0 }]): string {
  const m = ajouterRectangle(modeleVide(), v3(0, 0, 0), v3(2, 0, 0), v3(0, 2, 0)).modele;
  const g = grouper(m, [...Object.keys(m.racine.faces), ...Object.keys(m.racine.aretes)], { nom: "temoin", genre: "composant" });
  const id = Object.keys(g.modele.racine.occurrences)[0]!;
  try {
    appliquerVariationOccurrences(g.modele, modifier(id), []);
  } catch (e) {
    return (e as Error).message;
  }
  throw new Error("refus attendu");
}

it("traduit les détails de refus de la variation par loi (13 textes du modèle)", () => {
  const traducteur = new Traducteur(en);
  const attracteur = { genre: "attracteur", point: v3(0, 0, 0), rayon: 5 } as const;
  const image = { genre: "image", largeur: 2, hauteur: 2, gris: [0, 64, 128, 255], coin: v3(0, 0, 0), taille: [1, 1] } as const;
  const cas: [string | null, string][] = [
    [controlerLoi({ ...attracteur, rayon: 0 }), "Attractor: a radius greater than zero, in metres."],
    [controlerLoi({ ...attracteur, courbe: "puissance", puissance: 0 }), "Attractors: a strictly positive exponent is expected."],
    [refusVariation(), "Variation: invalid transformation."],
    // Même famille, relevée après la section 4 : chaque texte vient encore de la vraie fonction du modèle.
    [controlerLoi({ ...attracteur, point: v3(Number.NaN, 0, 0) }), "Attractors: finite coordinates expected."],
    [controlerLoi({ genre: "formule", formule: "  " }), "Empty formula."],
    [controlerLoi({ ...image, largeur: 0 }), "Image: width and height in pixels, whole and positive."],
    [controlerLoi({ ...image, gris: [0, 0, 0] }), "Image: the number of grey levels does not match width × height."],
    [controlerLoi({ ...image, gris: [0, 0, 0, 300] }), "Image: grey levels from 0 to 255."],
    [controlerLoi({ ...image, taille: [0, 1] }), "Image: dimensions in metres greater than zero."],
    [refusVariation(() => []), "Variation: selection empty, duplicated or over the limit."],
    [refusVariation(() => [{ id: "absent", ...neutre }]), "Variation: object missing, hidden, locked or linked."],
    [refusVariation((id) => [{ id, ...neutre, materiau: "inconnue" }]), "Variation: unknown material."],
    [refusVariation((id) => [{ id, ...neutre, definition: "inconnue" }]), "Variation: incompatible definition or replacement."],
  ];
  expect(new Set(cas.map(([fr]) => fr)).size).toBe(cas.length);
  for (const [fr, anglais] of cas) {
    expect(fr).toBeTypeOf("string");
    expect(traducteur.traduire(fr!)).toBe(anglais);
  }
});
