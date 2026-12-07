/** F10.C2.1 : préparation atomique des feuilles A3 à partir des occurrences et de la coupe confirmées. */
import { VUES_FICHE_OBJET, donneesFicheObjet, projeterVueFicheObjet, type DonneesFicheObjet, type ErreurFicheObjet, type VueFicheObjet } from "./fiche-objet-geometrie.js";
import { CADRE, CARTOUCHE, composerFeuille, creerFeuille, estFeuille, largeurTexteFeuille, numeroFeuilleSuivant, type CompositionFeuille, type LibellesFeuille } from "./feuilles.js";
import { modifierAnnotations, type Id, type Modele } from "./geometrie-libre.js";
import { ECHELLES_NORMALISEES, TEXTES_DEFAUT } from "./echelles.js";
import type { Feuille, FenetreVue } from "./annotations.js";

export const FICHES_OBJET_MAX = 24;
export interface ChoixFichesObjet {
  readonly mode: "selection" | "catalogue";
  /** Occurrences racine dans l'ordre de l'aperçu : une même occurrence ne crée pas de doublon. */
  readonly occurrences: readonly Id[];
  readonly plan: Id;
  readonly echelle: number;
  readonly projet: string;
  readonly titre: string;
}
export interface FicheObjetPreparee {
  readonly occurrence: Id;
  readonly fiche: Feuille;
  readonly composition: CompositionFeuille;
  readonly donnees: DonneesFicheObjet;
}
export type ResultatFichesObjet =
  | { readonly ok: false; readonly erreur: ErreurFicheObjet; readonly occurrence?: Id; readonly proposition?: number }
  | { readonly ok: true; readonly modele: Modele; readonly pages: readonly FicheObjetPreparee[] };

function placer(m: Modele, f: Feuille, occurrence: Id, plan: Id, echelle: number, l: LibellesFeuille) {
  // Quatre cases sur A3 paysage : hors cadre, mire, cartouches et titres.
  const vues: readonly VueFicheObjet[] = VUES_FICHE_OBJET.map(genre => genre === "coupe" ? { occurrence, genre, plan } : { occurrence, genre });
  for (const v of vues) {
    const r = projeterVueFicheObjet(m, v, echelle);
    if (!r.ok) return r;
  }
  const fenetres: readonly FenetreVue[] = vues.map((ficheObjet, i) => ({
    id: `v${i + 1}`, scene: null, coupe: "aucune", echelle, x: CADRE.reliure + 6 + (i % 2) * 195,
    y: CADRE.marge + 6 + Math.floor(i / 2) * 116, ficheObjet, cotesModele: false,
  }));
  const fiche: Feuille = { ...f, fenetres };
  const composition = composerFeuille(m, fiche, l);
  const limiteBas = composition.hauteur - CADRE.marge - 3 * CARTOUCHE.rang - 10;
  const taille = fiche.textes?.titres ?? TEXTES_DEFAUT.titres;
  const tient = composition.fenetres.length === 4 && composition.fenetres.every((v, i) => {
    const droite = i % 2 === 0 ? fenetres[1]!.x - 6 : composition.largeur - CADRE.marge - 3;
    const bas = i < 2 ? fenetres[2]!.y - 8 : limiteBas;
    return !v.perimee && !v.vide && !v.depasse &&
      v.x + Math.max(v.largeur, largeurTexteFeuille(`${i + 1} — ${v.titre}`, taille)) <= droite &&
      v.y + v.hauteur + 16 <= bas;
  });
  return tient ? { ok: true, fiche, composition } as const : { ok: false, erreur: "position" } as const;
}

export function preparerFichesObjet(m: Modele, choix: ChoixFichesObjet, l: LibellesFeuille): ResultatFichesObjet {
  const ids = [...new Set(choix.occurrences)];
  if (choix.occurrences.length > FICHES_OBJET_MAX) return { ok: false, erreur: "limite" };
  if (!ids.length || (choix.mode === "selection" && ids.length !== 1)) return { ok: false, erreur: "selection" };
  if (!m.annotations?.plansDeCoupe[choix.plan]) return { ok: false, erreur: "plan" };
  if (!ECHELLES_NORMALISEES.includes(choix.echelle)) return { ok: false, erreur: "position" };
  const donnees: DonneesFicheObjet[] = [];
  for (const id of ids) {
    const t = m.racine.occurrences[id];
    if (!t || (choix.mode === "catalogue" && m.definitions[t.definition]?.genre !== "composant"))
      return { ok: false, erreur: "objet", occurrence: id };
    const d = donneesFicheObjet(m, id);
    if (!d.ok) return { ...d, occurrence: id };
    donnees.push(d.donnees);
  }
  const preparer = (echelle: number): ResultatFichesObjet => {
    let modele = m;
    const pages: FicheObjetPreparee[] = [];
    for (const [i, id] of ids.entries()) {
      const d = donnees[i]!;
      const titre = [choix.titre, d.designation].filter(Boolean).join(" · ").slice(0, 80);
      const n = creerFeuille(modele, { numero: numeroFeuilleSuivant(modele), nom: titre, cartouche: { projet: choix.projet } });
      if (!n.ok) return { ok: false, erreur: n.erreur === "limite" ? "limite" : "position", occurrence: id };
      const f = n.modele.annotations!.feuilles![n.id]!;
      const pose = placer(n.modele, f, id, choix.plan, echelle, l);
      if (!pose.ok) return { ...pose, occurrence: id };
      if (!estFeuille(n.id, pose.fiche)) return { ok: false, erreur: "position", occurrence: id };
      modele = modifierAnnotations(n.modele, a => { a.feuilles[n.id] = pose.fiche; }).modele;
      pages.push({ occurrence: id, fiche: pose.fiche, composition: pose.composition, donnees: d });
    }
    return { ok: true, modele, pages };
  };
  const resultat = preparer(choix.echelle);
  if (resultat.ok || resultat.erreur !== "position") return resultat;
  // Proposer une échelle commune plus petite ; ne jamais redimensionner ou rogner sans décision explicite.
  const proposition = ECHELLES_NORMALISEES.find(e => e > choix.echelle && preparer(e).ok);
  return proposition ? { ...resultat, proposition } : resultat;
}
