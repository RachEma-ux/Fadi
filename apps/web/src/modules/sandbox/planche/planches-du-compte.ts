/**
 * F19, lot 1 « Mes Planches sur tous mes appareils » (D11-F18-053, point 28 validé le 29.11.2026 ; maquettes
 * `analyses/familles/F19-Collaboration/maquettes/f19-lot1a-liste.png` et `f19-lot1b-ouverte.png`). Partie sans
 * interface ni réseau :
 *  - `reunirPlanches` : « Ouvrir une Planche » montre deux groupes, les Planches de ce navigateur (avec la version
 *    connue du serveur et, s'il y a lieu, la version plus récente qu'il a) puis celles du compte absentes de ce
 *    navigateur (enregistrées depuis un autre appareil) ; serveur injoignable = premier groupe seul ;
 *  - `choixOuverture` : une Planche de ce navigateur plus ancienne que celle du serveur prend la version du serveur
 *    si rien n'a changé ici depuis le dernier envoi (même empreinte) ; sinon le conflit déjà validé s'ouvre. Rien
 *    n'est remplacé en silence : un message dit la version prise.
 */
import type { InfoPlanche } from "./registre-planches";
import type { PlancheServeur } from "./planches-client";

/** Paramètre d'adresse `/sandbox?planche=<id>` : Planche du compte à ouvrir à l'arrivée (page du projet). */
export const PARAMETRE_PLANCHE = "planche";

export interface PlancheLocaleListee {
  readonly info: InfoPlanche;
  /** Version du serveur connue dans ce navigateur ; 0 = jamais envoyée. */
  readonly version: number;
  /** Version plus récente sur le serveur (enregistrée ailleurs), sinon `null`. */
  readonly plusRecente: number | null;
}

export interface ListePlanches {
  readonly locales: readonly PlancheLocaleListee[];
  /** Planches du compte absentes de ce navigateur, les plus récentes d'abord (ordre du serveur). */
  readonly compte: readonly PlancheServeur[];
  /** La liste du serveur n'a pas pu être lue : seul le premier groupe s'affiche. */
  readonly injoignable: boolean;
}

export function reunirPlanches(locales: readonly InfoPlanche[], serveur: readonly PlancheServeur[] | null, versions: Readonly<Record<string, number>>): ListePlanches {
  const parId = new Map((serveur ?? []).map((p) => [p.id, p]));
  const ici = new Set(locales.map((p) => p.id));
  return {
    locales: locales.map((info) => {
      const version = versions[info.id] ?? 0;
      const s = parId.get(info.id);
      // Jamais envoyée d'ici (version 0) : le serveur a une Planche du même identifiant, ce n'est pas « plus récente » ;
      // le premier envoi donnera le conflit déjà prévu.
      return { info, version, plusRecente: s && version > 0 && s.version > version ? s.version : null };
    }),
    compte: serveur === null ? [] : serveur.filter((p) => !ici.has(p.id)),
    injoignable: serveur === null,
  };
}

export type ChoixOuverture = "locale" | "serveur" | "conflit";

/**
 * Ouverture d'une Planche de ce navigateur. `versionServeur` : version lue sur le serveur (`null` = inconnue ou
 * injoignable) ; `empreinteLocale` : empreinte du dessin de ce navigateur ; `empreinteEnvoyee` : celle du dernier dessin
 * accepté par le serveur depuis ce navigateur (`null` = inconnue, prudence : conflit).
 */
export function choixOuverture(o: { readonly versionConnue: number; readonly versionServeur: number | null; readonly empreinteLocale: string; readonly empreinteEnvoyee: string | null }): ChoixOuverture {
  if (o.versionServeur === null || o.versionConnue === 0 || o.versionServeur <= o.versionConnue) return "locale";
  return o.empreinteEnvoyee !== null && o.empreinteEnvoyee === o.empreinteLocale ? "serveur" : "conflit";
}
