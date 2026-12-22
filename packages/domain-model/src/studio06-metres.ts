/**
 * Studio 06 · Analyse économique · ECO-L04a : métrés, prix et couverture des postes (modèle pur).
 *
 * Pur : ni React, ni DOM, ni base. Un métré F11 de la Planche (contrat K2, relu et autorisé en amont par
 * `lireContratK2`) fournit des quantités : chaque quantité reprise garde son origine (révision exacte du modèle,
 * ligne, grandeur, unité native) et ses limites (volume non évalué d'une ligne non solide). Rien n'est converti ni
 * deviné : une grandeur absente reste « manquante ».
 *
 * Un nouveau métré n'écrase rien : il produit des propositions d'actualisation (ECO-A08), adoptées poste par poste,
 * dans une nouvelle révision du scénario. Un prix modifié crée aussi une nouvelle révision, la quantité source
 * restant identique (ECO-A07). Les prix sont des hypothèses déclarées ; la reprise d'un bordereau est un contrat
 * séparé.
 *
 * `MetreSource` reprend la forme du `MetreK2` du contrat K2 (champs utilisés seulement) : une capture K2 relue lui
 * est affectable telle quelle.
 */
import type { MotifVolumeK2 } from "./contrat-atelier-planche-k2.js";
import {
  UNITES_GRANDEUR_METRE, type GrandeurMetre, type LienMetre, type PosteEconomique, type ScenarioEconomique, type ValeurEconomique,
} from "./studio06-etude.js";

type ReferenceModeleMetre = LienMetre["modele"];

export interface LigneMetreSource {
  readonly cle: string;
  readonly nom: string;
  readonly aretes: number;
  readonly faces: number;
  readonly volume: number | null;
  readonly motifVolume: MotifVolumeK2 | null;
}

/** Capture d'un métré F11 (forme du `MetreK2`, champs utilisés). */
export interface MetreSource {
  readonly origine: "planche.f11";
  readonly modele: ReferenceModeleMetre;
  readonly unites: { readonly aretes: "m"; readonly faces: "m2"; readonly volume: "m3" };
  readonly mesure: { readonly lignes: readonly LigneMetreSource[] };
}

const memeModele = (a: ReferenceModeleMetre, b: ReferenceModeleMetre) => a.origine === b.origine && a.id === b.id;
const memeRevision = (a: ReferenceModeleMetre, b: ReferenceModeleMetre) => memeModele(a, b) && a.revision === b.revision;
const cleSource = (m: ReferenceModeleMetre) => `planche.f11/${m.origine}/${m.id}`;

/** Quantité disponible dans un métré, avec ses limites (ECO-A02). */
export interface QuantiteMetre {
  readonly lien: LienMetre;
  readonly libelle: string;
  readonly valeur: ValeurEconomique;
}

/**
 * Valeur d'une grandeur d'une ligne : observée (source = modèle et révision du métré, titre = nom de la ligne), ou
 * manquante avec son motif (ligne absente de cette révision, volume non évalué). Jamais convertie.
 */
export function valeurDuMetre(m: MetreSource, ligne: string, grandeur: GrandeurMetre): ValeurEconomique {
  const l = m.mesure.lignes.find((x) => x.cle === ligne);
  if (!l) return { etat: "manquante", motif: `Ligne ${ligne} absente du métré (révision ${String(m.modele.revision)})` };
  const valeur = l[grandeur];
  if (valeur === null) return { etat: "manquante", motif: `Volume non évalué : ${l.motifVolume ?? "motif non fourni"}` };
  const titre = l.nom.trim() === "" ? undefined : l.nom.trim().slice(0, 2000);
  return {
    etat: "observee", valeur, unite: m.unites[grandeur],
    source: { id: cleSource(m.modele), revision: String(m.modele.revision), ...(titre ? { titre } : {}) },
  };
}

/** Toutes les quantités d'un métré, ligne par ligne et grandeur par grandeur, sans rien écarter (ECO-A02). */
export function quantitesDuMetre(m: MetreSource): QuantiteMetre[] {
  const grandeurs = Object.keys(UNITES_GRANDEUR_METRE) as GrandeurMetre[];
  return m.mesure.lignes.flatMap((l) => grandeurs.map((grandeur) => ({
    lien: { origine: "planche.f11" as const, modele: { ...m.modele }, ligne: l.cle, grandeur },
    libelle: l.nom,
    valeur: valeurDuMetre(m, l.cle, grandeur),
  })));
}

export type RefusMetre = "poste-inconnu" | "poste-forfaitaire" | "ligne-inconnue" | "unite-native-inattendue";

/** Le métré porte-t-il les unités natives K2 attendues ? Sinon, aucune quantité n'est reprise. */
const unitesNatives = (m: MetreSource) =>
  (Object.keys(UNITES_GRANDEUR_METRE) as GrandeurMetre[]).every((g) => m.unites[g] === UNITES_GRANDEUR_METRE[g]);

const reviser = (s: ScenarioEconomique, postes: PosteEconomique[]): ScenarioEconomique =>
  structuredClone({ ...s, revision: s.revision + 1, postes });

/**
 * Reprend une quantité du métré dans un poste unitaire (choix explicite de l'utilisateur) : nouvelle révision du
 * scénario, prix inchangé. Un poste forfaitaire n'a pas de quantité : refus.
 */
export function reprendreQuantite(s: ScenarioEconomique, poste: string, m: MetreSource, ligne: string, grandeur: GrandeurMetre):
  { ok: true; scenario: ScenarioEconomique } | { ok: false; refus: RefusMetre } {
  const p = s.postes.find((x) => x.id === poste);
  if (!p) return { ok: false, refus: "poste-inconnu" };
  if (p.valorisation.mode !== "unitaire") return { ok: false, refus: "poste-forfaitaire" };
  if (!unitesNatives(m)) return { ok: false, refus: "unite-native-inattendue" };
  if (!m.mesure.lignes.some((l) => l.cle === ligne)) return { ok: false, refus: "ligne-inconnue" };
  const lien: LienMetre = { origine: "planche.f11", modele: { ...m.modele }, ligne, grandeur };
  const quantite = valeurDuMetre(m, ligne, grandeur);
  return { ok: true, scenario: reviser(s, s.postes.map((x) => x.id !== poste || x.valorisation.mode !== "unitaire" ? x
    : { ...x, metre: lien, valorisation: { ...x.valorisation, quantite } })) };
}

/** Écart d'un poste lié entre sa quantité enregistrée et le nouveau métré. */
export type PropositionActualisation = {
  readonly poste: string;
  readonly avant: ValeurEconomique;
  readonly apres: ValeurEconomique;
  readonly lien: LienMetre;
  /** `modifiee` : valeur ou état différent ; `inchangee` : seule la révision change ; `ligne-absente` : la ligne a disparu. */
  readonly nature: "modifiee" | "inchangee" | "ligne-absente";
};

const memeValeur = (a: ValeurEconomique, b: ValeurEconomique) =>
  a.etat === b.etat && ("valeur" in a ? "valeur" in b && a.valeur === b.valeur && a.unite === b.unite : !("valeur" in b));

/**
 * Propositions d'actualisation pour un nouveau métré du même modèle (ECO-A08) : rien n'est appliqué. Seuls les
 * postes liés à ce modèle dans une autre révision sont concernés ; les autres postes ne sont pas lus.
 */
export function proposerActualisation(s: ScenarioEconomique, m: MetreSource): PropositionActualisation[] {
  if (!unitesNatives(m)) return [];
  return s.postes.flatMap((p): PropositionActualisation[] => {
    if (!p.metre || p.valorisation.mode !== "unitaire" || !memeModele(p.metre.modele, m.modele) || memeRevision(p.metre.modele, m.modele)) return [];
    const lien: LienMetre = { ...p.metre, modele: { ...m.modele } };
    const apres = valeurDuMetre(m, p.metre.ligne, p.metre.grandeur);
    const avant = p.valorisation.quantite;
    const nature = !m.mesure.lignes.some((l) => l.cle === p.metre!.ligne) ? "ligne-absente" : memeValeur(avant, apres) ? "inchangee" : "modifiee";
    return [{ poste: p.id, avant, apres, lien, nature }];
  });
}

/**
 * Adopte les propositions choisies (ECO-A08) : nouvelle révision du scénario où seuls les postes choisis reçoivent la
 * nouvelle quantité et la nouvelle révision du lien. Prix, couverture et autres postes restent identiques (recalcul
 * ciblé). Une proposition non choisie laisse le poste sur son ancienne révision.
 */
export function adopterActualisation(s: ScenarioEconomique, propositions: readonly PropositionActualisation[], choisis: readonly string[]): ScenarioEconomique {
  const retenues = new Map(propositions.filter((x) => choisis.includes(x.poste)).map((x) => [x.poste, x] as const));
  if (retenues.size === 0) return s;
  return reviser(s, s.postes.map((p) => {
    const r = retenues.get(p.id);
    if (!r || p.valorisation.mode !== "unitaire") return p;
    return { ...p, metre: r.lien, valorisation: { ...p.valorisation, quantite: r.apres } };
  }));
}

/** Modifie le prix unitaire d'un poste (ECO-A07) : nouvelle révision, quantité et lien de métré inchangés. */
export function modifierPrixUnitaire(s: ScenarioEconomique, poste: string, prix: ValeurEconomique):
  { ok: true; scenario: ScenarioEconomique } | { ok: false; refus: "poste-inconnu" | "poste-forfaitaire" } {
  const p = s.postes.find((x) => x.id === poste);
  if (!p) return { ok: false, refus: "poste-inconnu" };
  if (p.valorisation.mode !== "unitaire") return { ok: false, refus: "poste-forfaitaire" };
  return { ok: true, scenario: reviser(s, s.postes.map((x) => x.id !== poste || x.valorisation.mode !== "unitaire" ? x
    : { ...x, valorisation: { ...x.valorisation, prixUnitaire: prix } })) };
}

export type ProblemeLienMetre =
  | { code: "lien-sur-forfait"; poste: string }
  | { code: "quantite-hors-metre"; poste: string };

/**
 * Cohérence d'un lien de métré : un forfait n'a pas de quantité ; une quantité liée doit être celle du métré de la
 * révision liée (observée, même source, même unité native) ou manquante. Une quantité modifiée à la main tout en
 * gardant le lien est signalée : son origine ne serait plus le métré (ECO-A16).
 */
export function controlerLiensMetre(s: ScenarioEconomique): ProblemeLienMetre[] {
  return s.postes.flatMap((p): ProblemeLienMetre[] => {
    if (!p.metre) return [];
    if (p.valorisation.mode !== "unitaire") return [{ code: "lien-sur-forfait", poste: p.id }];
    const q = p.valorisation.quantite;
    if (q.etat === "manquante") return [];
    const attendu = q.etat === "observee" && q.unite === UNITES_GRANDEUR_METRE[p.metre.grandeur]
      && q.source.id === cleSource(p.metre.modele) && q.source.revision === String(p.metre.modele.revision);
    return attendu ? [] : [{ code: "quantite-hors-metre", poste: p.id }];
  });
}

/** Origine d'un montant (ECO-A16) : quantité, prix et lien de métré du poste, tels qu'enregistrés. */
export type OrigineMontant =
  | { readonly mode: "unitaire"; readonly quantite: ValeurEconomique; readonly prixUnitaire: ValeurEconomique; readonly metre: LienMetre | null }
  | { readonly mode: "forfait"; readonly montant: ValeurEconomique };

export function origineMontant(s: ScenarioEconomique, poste: string): OrigineMontant | null {
  const p = s.postes.find((x) => x.id === poste);
  if (!p) return null;
  const v = p.valorisation;
  return structuredClone(v.mode === "unitaire"
    ? { mode: "unitaire", quantite: v.quantite, prixUnitaire: v.prixUnitaire, metre: p.metre ?? null }
    : { mode: "forfait", montant: v.montant });
}
