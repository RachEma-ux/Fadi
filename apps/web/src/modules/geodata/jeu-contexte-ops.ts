/**
 * T12-3 · rubrique « Mettre à disposition » de l'onglet Cartes : textes et calculs affichés du jeu de contexte. Logique
 * pure, sans DOM. Les règles (bornage, états, gestes) sont celles du modèle (`jeu-contexte.ts`) ; ici seulement leur mise
 * en mots. Nombres groupés par espaces fines insécables ; un compte inconnu est « Non évalué », jamais zéro.
 */
import {
  bornageCarre, BORNES_FILTRE_CLASSE, centreSite, LIMITES_LECTURE_EMPRISE, type CentreContexte, type CompteObjets, type CoucheJeu, type EmpriseContexte,
  type EtatCoucheJeu, type GesteDepassement, type GeometrieSite, type OrigineCentre,
} from "@parcours/geodata-model";

/** Entier groupé par milliers avec une espace fine insécable (U+202F), comme les prix. */
export const nombreFr = (n: number): string => String(Math.trunc(n)).replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");

/** Motifs d'un compte « non évalué », en mots ; un motif inconnu est rendu tel quel, jamais caché. */
const MOTIFS: Readonly<Record<string, string>> = {
  "maille-non-lue": "zones OpenStreetMap non lues",
  "couche-non-lisible": "couche non lisible avec vos droits",
  "couche-matricielle": "couche matricielle, sans objet",
  "filtre-refuse": "propriété de filtre non exposée",
  "emprise-refusee": "bornage refusé par le serveur",
  "compte-illisible": "compte illisible",
  "compte-non-obtenu": "compte non obtenu",
  "compte-non-demande": "compte non encore demandé",
};
export const libelleMotif = (m: string): string => MOTIFS[m] ?? m;

/** Motifs du bornage refusé (modèle), en mots. */
const MOTIFS_BORNAGE: Readonly<Record<string, string>> = {
  "centre-invalide": "Centre inconnu : choisissez l'emplacement du site ou le centre de la vue.",
  "traverse-antimeridien": "Le bornage traverse l'antiméridien : déplacez le centre.",
  "cote-invalide": "Côté invalide : saisissez un nombre de mètres positif.",
  "cote-au-dela-du-gabarit": "Côté au-delà du maximum du gabarit.",
  "cote-au-dela-de-la-limite": "Côté au-delà de la limite du serveur à cette latitude.",
  "site-supprime": "Le site de ce jeu a été supprimé : recentrez le jeu avant de l'enregistrer.",
  "site-introuvable": "Aucun site privé actif : centrez le jeu sur la vue, ou activez un site.",
  "site-change": "Le site actif a changé : recentrez le jeu sur le site actif, ou centrez-le sur la vue.",
  "gabarit-introuvable": "Gabarit introuvable.",
  "gabarit-archive": "Ce gabarit est archivé : il ne prépare plus de nouveau jeu.",
  "couche-en-double": "Une couche est retenue deux fois.",
  "plafond-au-dela-de-la-limite": "Un plafond dépasse la limite du serveur.",
  "saisie-invalide": "Saisie invalide.",
  "filtre-refuse": "Une propriété de filtre n'est pas exposée par sa couche.",
};
export const libelleBornage = (m: string): string => MOTIFS_BORNAGE[m] ?? m;

/** Compte reçu ou refus d'appel → compte affiché : un 404 est « non lisible », toute autre erreur « non obtenu ». */
export function compteDeReponse(r: { ok: true; compte: CompteObjets } | { ok: false; statut: number }): CompteObjets {
  if (r.ok) return r.compte;
  return { etat: "non-evalue", motif: r.statut === 404 ? "couche-non-lisible" : "compte-non-obtenu" };
}

/** Résumé d'une ligne d'une couche, toujours visible : chiffres puis état. */
export function resumeCouche(e: EtatCoucheJeu | null): { readonly chiffres: string; readonly etat: string } {
  if (!e) return { chiffres: "Non évalué", etat: libelleMotif("compte-non-demande") };
  const plafond = `plafond ${nombreFr(e.plafond)}`;
  if (e.etat === "non-evaluee") return { chiffres: "Non évalué", etat: libelleMotif(e.motif) };
  const disponibles = e.disponibles === null ? `Plus de ${nombreFr(LIMITES_LECTURE_EMPRISE.objetsMax)} disponibles` : `${nombreFr(e.disponibles)} disponibles`;
  return { chiffres: `${disponibles} · ${plafond}`, etat: e.etat === "prete" ? "Prête" : "Dépassement" };
}

/** Explication d'un dépassement : aucun objet n'est retiré en silence. */
export function texteDepassement(e: Extract<EtatCoucheJeu, { etat: "depassement" }>): string {
  const d = e.disponibles === null ? `plus de ${nombreFr(LIMITES_LECTURE_EMPRISE.objetsMax)}` : nombreFr(e.disponibles);
  return `Dépassement : ${d} objets disponibles pour un plafond de ${nombreFr(e.plafond)}.`;
}

export const LIBELLES_GESTES: Readonly<Record<GesteDepassement, string>> = {
  "reduire-cote": "Réduire le côté", "filtrer-classe": "Filtrer par classe", "relever-plafond": "Relever le plafond",
};
export const ICONES_GESTES: Readonly<Record<GesteDepassement, "ruler-measure" | "filter" | "adjustments-horizontal">> = {
  "reduire-cote": "ruler-measure", "filtrer-classe": "filter", "relever-plafond": "adjustments-horizontal",
};

/** Pourquoi « Relever le plafond » est indisponible, sinon `null`. */
export function refusRelever(e: Extract<EtatCoucheJeu, { etat: "depassement" }>): string | null {
  if (e.gestes.includes("relever-plafond")) return null;
  const limite = nombreFr(LIMITES_LECTURE_EMPRISE.objetsMax);
  return e.plafond >= LIMITES_LECTURE_EMPRISE.objetsMax
    ? `Relever le plafond est impossible : il atteint déjà la limite du serveur, ${limite} objets.`
    : `Relever le plafond ne suffit pas : les objets disponibles dépassent la limite du serveur, ${limite} objets.`;
}

/** Plafond relevé juste au nombre d'objets disponibles (jamais au-delà de la limite du serveur). */
export const plafondReleve = (e: Extract<EtatCoucheJeu, { etat: "depassement" }>): number | null =>
  e.gestes.includes("relever-plafond") && e.disponibles !== null ? Math.min(e.disponibles, LIMITES_LECTURE_EMPRISE.objetsMax) : null;

const accord = (n: number, un: string, plusieurs: string) => `${nombreFr(n)} ${n > 1 ? plusieurs : un}`;
/** Résumé du jeu : « 2 prêtes · 1 en dépassement · 1 non évaluée » ; les parties nulles sont omises. */
export function texteResumeJeu(r: { pretes: number; depassement: number; nonEvaluees: number }): string {
  const parties = [
    r.pretes ? accord(r.pretes, "prête", "prêtes") : "",
    r.depassement ? `${nombreFr(r.depassement)} en dépassement` : "",
    r.nonEvaluees ? accord(r.nonEvaluees, "non évaluée", "non évaluées") : "",
  ].filter(Boolean);
  return parties.length ? parties.join(" · ") : "Aucune couche retenue";
}

/** Centre du bornage selon l'origine choisie ; sans site confirmé, l'emplacement du site est inconnu (`null`). */
export function centreChoisi(origine: OrigineCentre, site: GeometrieSite | null, vue: { lon: number; lat: number }): CentreContexte | null {
  if (origine === "vue") return { repere: "geographic", longitude: vue.lon, latitude: vue.lat };
  if (!site) return null;
  const c = centreSite(site);
  return { repere: "geographic", longitude: c.lon, latitude: c.lat };
}

/** Bornage tracé sur la carte : anneau fermé de l'emprise, ou `null` si le bornage est refusé. */
export function anneauBornage(centre: CentreContexte | null, coteM: number, coteMaxGabaritM: number | null):
  { readonly emprise: EmpriseContexte; readonly anneau: readonly (readonly [number, number])[] } | { readonly motif: string } {
  if (!centre) return { motif: "centre-invalide" };
  const b = bornageCarre(centre, coteM, coteMaxGabaritM);
  if (!b.ok) return { motif: b.motif };
  const [o, s, e, n] = b.emprise;
  return { emprise: b.emprise, anneau: [[o, s], [e, s], [e, n], [o, n], [o, s]] };
}

/** Résumé du bornage : « Carré de 1 000 m centré sur le site ». */
export const resumeBornage = (origine: OrigineCentre, coteM: number): string =>
  `Carré de ${nombreFr(coteM)} m centré sur ${origine === "site" ? "le site" : "la vue"}`;

/** Couches retenues avec leur compte : clé de mise à jour (un compte périmé n'est jamais montré pour un autre bornage). */
export const cleCompte = (c: Pick<CoucheJeu, "coucheId" | "versionId" | "filtre">, emprise: EmpriseContexte): string =>
  JSON.stringify([c.coucheId, c.versionId, c.filtre, emprise]);

/**
 * Filtre saisi (une valeur par ligne : une valeur peut contenir une virgule) → filtre du jeu ; vide → aucun filtre ;
 * invalide ou hors des bornes du modèle → `undefined`.
 */
export function filtreSaisi(propriete: string, valeurs: string): CoucheJeu["filtre"] | undefined {
  const liste = [...new Set(valeurs.split("\n").map((v) => v.trim()).filter(Boolean))];
  if (!propriete.trim() && !liste.length) return null;
  const { valeursMax, longueurMax } = BORNES_FILTRE_CLASSE;
  if (!propriete.trim() || !liste.length || liste.length > valeursMax || liste.some((v) => v.length > longueurMax)) return undefined;
  return { propriete: propriete.trim(), valeurs: liste };
}
