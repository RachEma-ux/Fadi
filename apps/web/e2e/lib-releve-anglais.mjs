/**
 * Relevé des textes restés en français dans une interface affichée en anglais : textes visibles, choix des listes, titres,
 * noms accessibles et exemples de saisie. Un texte marqué translate="no" est une donnée, comme ceux que la recette a saisis.
 */
import { readFileSync } from "node:fs";

const DICO = JSON.parse(readFileSync(new URL("../src/lib/i18n/en.json", import.meta.url), "utf8"));
const lettres = (t) => t.replace(/[\s\u00a0\u202f]+/g, " ").trim();
const FRANCAIS = new Set(Object.entries(DICO).filter(([fr, en]) => lettres(fr) !== lettres(en)).map(([fr]) => lettres(fr)));
const ANGLAIS = new Set(Object.values(DICO).map(lettres));
const MOTS = /[éèêëàâùûçœîôÉÈÀÇ«»]|\b(le|la|les|des|du|une|est|sont|pour|avec|aucun|aucune|sans|dans|sur|au|aux|et|ou|ce|cette|vos|votre|par|qui|que|non évalué)\b/i;

/** Texte français : entrée du dictionnaire non traduite, ou mots français dans un texte que le dictionnaire ne rend pas en anglais. */
export const resteFrancais = (texte) => {
  const t = lettres(texte);
  return !ANGLAIS.has(t) && (FRANCAIS.has(t) || MOTS.test(t));
};

/** Textes de `selecteur` restés en français, sans ceux qui contiennent une des `donnees` saisies par la recette. */
export async function releverFrancais(page, selecteur, donnees = []) {
  const textes = await page.evaluate((selecteur) => {
    const sortie = [], donnee = (e) => !!e.closest('[translate="no"], script, style, code, textarea');
    for (const racine of document.querySelectorAll(selecteur)) {
      const parcours = document.createTreeWalker(racine, NodeFilter.SHOW_TEXT);
      for (let n = parcours.nextNode(); n; n = parcours.nextNode()) {
        const e = n.parentElement;
        if (n.nodeValue.trim().length < 2 || donnee(e) || !(e.tagName === "OPTION" ? e.closest("select") : e).checkVisibility({ visibilityProperty: true })) continue;
        sortie.push(n.nodeValue);
      }
      for (const e of racine.querySelectorAll("[title], [aria-label], [placeholder], [alt]")) {
        if (donnee(e)) continue;
        for (const a of ["title", "aria-label", "placeholder", "alt"]) if (e.getAttribute(a)) sortie.push(e.getAttribute(a));
      }
    }
    return sortie;
  }, selecteur);
  const restes = [...new Set(textes.map(lettres))].filter((t) => !donnees.some((d) => t.includes(d)) && resteFrancais(t));
  return { lus: textes.length, restes };
}
