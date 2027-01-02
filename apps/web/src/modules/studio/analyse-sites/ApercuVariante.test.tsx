import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { ApercuVariante, LegendeApercu } from "./ApercuVariante";
import { chemin, longueurEchelle, situer, type ApercuDessine, type ApercuRecu, type Traces } from "./apercu-variantes";

const carre = (x: number, y: number, cote: number): Traces => [[[x, y], [x + cote, y], [x + cote, y + cote], [x, y + cote], [x, y]]];
const scenario = { id: "va", revision: "1" };
const apercu: ApercuDessine = {
  etat: "dessine", largeurM: 400, resserre: false, etude: [[[-150, -80], [150, -80], [150, 80]]], couchesDisparues: 0, couchesIllisibles: 0,
  variantes: [{ scenario, etat: "dessinee", traces: carre(-140, -60, 60) }],
  couches: [{ etat: "dessinee", titre: "Couche d’exemple", libelle: "v2", emprise: "entiere", traces: carre(0, 0, 40) }],
};
const rendre = (recu: ApercuRecu, choix = scenario) =>
  renderToStaticMarkup(<ApercuVariante apercu={recu} scenario={choix} nom="Ouest" />).replace(/\u00a0|\u202f/g, " ");
const legende = (change: Partial<ApercuDessine>) =>
  renderToStaticMarkup(<LegendeApercu apercu={{ ...apercu, ...change }} />).replace(/<[^>]*>/g, "|").replace(/\|+/g, "|");

it("dessine nord en haut, à une échelle commune", () => {
  expect(chemin([[[-200, 105], [200, -105]]], 400, false)).toBe("M0.0 0.0L400.0 210.0");
  expect(chemin([[[-400, 0], [0, 0]], [[0, 0], [100, 0]]], 800, true)).toBe("M0.0 105.0L200.0 105.0ZM200.0 105.0L250.0 105.0Z");
  expect([400, 790, 800, 2000, 36, 12_000].map(longueurEchelle)).toEqual([100, 100, 200, 500, 5, 2000]);
});

it("décrit la variante en texte : dimensions arrondies et place dans le cadre", () => {
  expect(situer(carre(-140, -60, 63), 400)).toEqual({ estOuest: 63, nordSud: 63, position: "ouest" });
  expect(situer(carre(100, 60, 20), 400).position).toBe("nord-est");
  expect(situer(carre(-10, -10, 20), 400).position).toBe("centre");
  expect(situer([[[0, 0], [123.4, 0], [123.4, 1284]]], 4000)).toMatchObject({ estOuest: 120, nordSud: 1300 });
  const image = rendre(apercu);
  expect(image).toContain("Aperçu de Ouest, nord en haut.");
  expect(image).toContain("La variante mesure environ 60 m d’ouest en est et 60 m du sud au nord. Elle est à l’ouest du cadre.");
  expect(image).toMatch(/role="img" aria-labelledby="([^"]+)-nom" aria-describedby="\1-texte"/);
});

it("garde le texte d'absence, avec un motif seulement quand il ne révèle rien", () => {
  const texte = (html: string) => html.replace(/<svg.*?<\/svg>/g, "").replace(/<[^>]*>/g, "|").replace(/\|+/g, "|");
  const seul = "|Aperçu géométrique indisponible.|";
  // Pendant la lecture, rien ne dit encore que l'aperçu manque.
  expect(texte(rendre("lecture"))).toBe("|Lecture de l’aperçu géométrique…|");
  expect(texte(rendre(null))).toBe(seul);
  expect(texte(rendre({ etat: "indisponible" }))).toBe(seul);
  expect(texte(rendre(apercu, { id: "va", revision: "2" }))).toBe(seul);
  expect(texte(rendre({ ...apercu, variantes: [{ scenario, etat: "indisponible" }] }))).toBe(seul);
  expect(texte(rendre({ ...apercu, variantes: [{ scenario, etat: "non_conservee" }] })))
    .toBe(`${seul}Le contour de la révision 1 n’est pas conservé.|`);
  expect(texte(rendre({ etat: "indisponible", motif: "trop_etendue" }))).toBe(`${seul}Zone d’étude trop étendue pour une seule échelle.|`);
});

it("dit dans la légende tout ce qui n'est pas dessiné", () => {
  expect(legende({})).toBe("|Variante|Zone d’étude|Couche d’exemple · v2|");
  const [couche] = apercu.couches;
  if (couche?.etat !== "dessinee") throw new Error("Couche attendue.");
  const lue = legende({
    resserre: true, etude: [], couchesDisparues: 1, couchesIllisibles: 2,
    couches: [{ ...couche, traces: [], emprise: "non_declaree" }, { etat: "trop_detaillee", titre: "Haies", libelle: "v1" }],
  });
  expect(lue).toBe("|Variante|Couche d’exemple · v2|Aucun objet dans ce cadre.|Emprise couverte non déclarée : un vide ne prouve pas une absence."
    + "|Haies · v1|Trop détaillée pour l’aperçu : couche non dessinée.|Couches qui ne sont plus disponibles : 1|Couches non lisibles avec vos droits : 2"
    + "|Cadre resserré sur les variantes, le même pour toutes.|");
});

it("ne sort ni dans Livrer, ni dans Présenter, ni dans le récit, et ne se conserve pas", () => {
  const lire = (fichier: string) => readFileSync(new URL(fichier, import.meta.url), "utf8");
  for (const fichier of ["LivrerEtude.tsx", "PresenterEtude.tsx", "PersistanceEtude.tsx", "RecitEtude.tsx", "livrer-client.ts"]) {
    expect(lire(`./${fichier}`)).not.toMatch(/apercu-variantes|ApercuVariante/);
  }
  const lecture = lire("./apercu-variantes.ts");
  expect(lecture).toContain('cache: "no-store"');
  expect(lecture).not.toMatch(/\b(?:fetch|localStorage|sessionStorage|indexedDB|useQuery)\b/);
});
