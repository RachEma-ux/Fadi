/**
 * Modalités de disponibilité d'une donnée GeoData (programme « Source universelle », lot SU-1). Énumération unique du
 * modèle : toute autre partie de Fadi (API, interface, lots SU-4 / SU-5) la lit ici et n'en redéfinit pas.
 *
 * - `permanent` : la donnée est stockée durablement en base (version importée, archivée, publiée) ;
 * - `distant`   : la donnée est consultée chez son fournisseur à chaque usage, sans copie conservée ;
 * - `hybride`   : consultation distante avec un cache local à durée **bornée** (TTL déclaré, jamais illimité).
 *
 * L'acquisition `a-la-demande` (déclenchée par un besoin précis : un site, une emprise, une requête) n'est pas une
 * quatrième modalité : elle se combine avec chacune des trois. La portée dit à qui la donnée obtenue appartient :
 * `commune` (catalogue de tous les comptes) ou `privee` (espace d'un compte, jamais versée au commun).
 */

export const MODALITES_DISPONIBILITE = ["permanent", "distant", "hybride"] as const;
export type ModaliteDisponibilite = (typeof MODALITES_DISPONIBILITE)[number];

/** Mode d'acquisition combinable avec chaque modalité. */
export const ACQUISITION_A_LA_DEMANDE = "a-la-demande" as const;

export const PORTEES_DONNEE = ["commune", "privee"] as const;
export type PorteeDonnee = (typeof PORTEES_DONNEE)[number];

export const LIBELLES_MODALITES: Readonly<Record<ModaliteDisponibilite, string>> = {
  permanent: "Stockage permanent",
  distant: "Consultation distante",
  hybride: "Distant avec cache borné",
};

export const LIBELLES_PORTEES: Readonly<Record<PorteeDonnee, string>> = {
  commune: "Donnée commune",
  privee: "Donnée privée",
};

export const estModalite = (x: unknown): x is ModaliteDisponibilite => typeof x === "string" && (MODALITES_DISPONIBILITE as readonly string[]).includes(x);
export const estPortee = (x: unknown): x is PorteeDonnee => typeof x === "string" && (PORTEES_DONNEE as readonly string[]).includes(x);

/**
 * Correspondance d'une valeur `politique_candidate` du registre universel (format `fadi-geodata/source-registry-seed/2`,
 * valeurs écrites en clair dans le JSON, qui n'est pas réécrit) vers l'énumération du modèle.
 * `null` = la valeur ne dit rien de cet axe (non évalué, jamais une valeur par défaut).
 */
export interface CorrespondancePolitique {
  readonly valeur: string;
  readonly modalite: ModaliteDisponibilite | null;
  readonly portee: PorteeDonnee | null;
  /** Le registre ne déclare jamais l'acquisition à la demande : c'est un paramètre du plan, pas de la source. */
  readonly aLaDemande: null;
  readonly note: string;
}

/**
 * Table de correspondance documentée (SU-1, `docs/workstreams/geodata/source-universelle/SU-1/PLAN.md` § 3) :
 *
 * | Valeur du JSON    | Modalité    | Portée    | Note                                                                 |
 * | ----------------- | ----------- | --------- | -------------------------------------------------------------------- |
 * | `Permanent`       | `permanent` | `commune` | stockage durable d'une version commune                               |
 * | `Hybride`         | `hybride`   | `commune` | distant + cache à durée bornée                                       |
 * | `Distant`         | `distant`   | `commune` | consultation distante, aucune copie                                  |
 * | `Privé`           | non évaluée | `privee`  | voie privée (mandat, import d'un compte) ; modalité à qualifier      |
 * | `Calcul dérivé`   | non évaluée | non évaluée | production dérivée de Fadi, aucun fournisseur : hors énumération |
 *
 * Toute autre valeur : aucune correspondance (`null`), la valeur brute reste affichée telle quelle.
 */
export const CORRESPONDANCE_POLITIQUES: readonly CorrespondancePolitique[] = [
  { valeur: "Permanent", modalite: "permanent", portee: "commune", aLaDemande: null, note: "Stockage durable d'une version commune." },
  { valeur: "Hybride", modalite: "hybride", portee: "commune", aLaDemande: null, note: "Consultation distante et cache à durée bornée." },
  { valeur: "Distant", modalite: "distant", portee: "commune", aLaDemande: null, note: "Consultation distante, aucune copie conservée." },
  { valeur: "Privé", modalite: null, portee: "privee", aLaDemande: null, note: "Voie privée : modalité à qualifier." },
  { valeur: "Calcul dérivé", modalite: null, portee: null, aLaDemande: null, note: "Production dérivée, sans fournisseur : aucune modalité." },
];

/** Correspondance d'une valeur du registre ; `null` si la valeur n'est pas dans la table (jamais devinée). */
export function correspondancePolitique(valeur: string): CorrespondancePolitique | null {
  return CORRESPONDANCE_POLITIQUES.find((c) => c.valeur === valeur.trim()) ?? null;
}

/** Modalités candidates d'une source (sans doublon, dans l'ordre du registre) ; les valeurs sans modalité sont écartées. */
export function modalitesCandidates(politiques: readonly string[]): ModaliteDisponibilite[] {
  const out: ModaliteDisponibilite[] = [];
  for (const p of politiques) {
    const m = correspondancePolitique(p)?.modalite;
    if (m && !out.includes(m)) out.push(m);
  }
  return out;
}

/** Portée déclarée par le registre : `privee` si une valeur la déclare, `commune` si une valeur commune existe, sinon `null`. */
export function porteeCandidate(politiques: readonly string[]): PorteeDonnee | null {
  const portees = politiques.map((p) => correspondancePolitique(p)?.portee).filter((p): p is PorteeDonnee => !!p);
  return portees.includes("privee") ? "privee" : portees.includes("commune") ? "commune" : null;
}
