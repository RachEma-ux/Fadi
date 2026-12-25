/**
 * T12-3 · rubrique « Mettre à disposition » de l'onglet Cartes : textes et calculs affichés du jeu de contexte. Logique
 * pure, sans DOM. Les règles (bornage, états, gestes) sont celles du modèle (`jeu-contexte.ts`) ; ici seulement leur mise
 * en mots. Nombres groupés par espaces fines insécables ; un compte inconnu est « Non évalué », jamais zéro.
 */
import {
  blocAnonymise, bornageCarre, bornageZone, BORNES_FILTRE_CLASSE, centreSite, coteMaxAuCentre, empriseDeZone, METRES_PAR_DEGRE, JEUX_CONTEXTE_MAX_PAR_ESPACE, LIMITES_LECTURE_EMPRISE, lireCompteObjets, type CentreContexte, type CompteObjets,
  type CoucheJeu, type EmpriseContexte, type EtatCoucheJeu, type GabaritContexte, type GeometrieContexte, type GesteDepassement, type GeometrieSite, type MesureZone, type MotifBornage,
  type OrigineCentre,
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
  "zone-absente": "Choisissez une zone, ou dessinez-en une.",
  "zone-au-dela-du-gabarit": "Zone trop grande : son plus grand côté dépasse le maximum du gabarit.",
  "zone-au-dela-de-la-limite": "Zone trop grande pour une lecture : choisissez ou dessinez une zone plus petite.",
  "site-supprime": "Le site de ce jeu a été supprimé : recentrez le jeu avant de l'enregistrer.",
  "site-introuvable": "Aucun site privé actif : centrez le jeu sur la vue, ou activez un site.",
  "site-change": "Le site actif a changé : recentrez le jeu sur le site actif, ou centrez-le sur la vue.",
  "gabarit-introuvable": "Gabarit introuvable.",
  "gabarit-archive": "Ce gabarit est archivé : il ne prépare plus de nouveau jeu.",
  "couche-en-double": "Une couche est retenue deux fois.",
  "plafond-au-dela-de-la-limite": "Un plafond dépasse la limite du serveur.",
  "saisie-invalide": "Saisie invalide.",
  "filtre-refuse": "Une propriété de filtre n'est pas exposée par sa couche.",
  "plafond-de-jeux": `Vous avez déjà ${JEUX_CONTEXTE_MAX_PAR_ESPACE} jeux de contexte, le maximum : supprimez-en un avant d'en créer un autre.`,
};
export const libelleBornage = (m: string): string => MOTIFS_BORNAGE[m] ?? m;

/**
 * Compte reçu (relu par le modèle : toute forme inattendue est « non évalué ») ou refus d'appel → compte affiché : un 404
 * est « non lisible », un 400 une propriété de filtre refusée, toute autre erreur « non obtenu ».
 */
export function compteDeReponse(r: { ok: true; compte: unknown } | { ok: false; statut: number }): CompteObjets {
  if (r.ok) return lireCompteObjets(r.compte);
  return { etat: "non-evalue", motif: r.statut === 404 ? "couche-non-lisible" : r.statut === 400 ? "filtre-refuse" : "compte-non-obtenu" };
}

/**
 * Comptes à lancer et à annuler (T12-3 r1) : une couche voulue sans compte connu ni requête en vol est lancée ; une
 * requête en vol qui n'est plus voulue (bornage, filtre ou couche changés) est annulée. Une réponse ne relance ni
 * n'annule rien : N couches donnent N requêtes.
 */
export function planComptes<T>(voulues: ReadonlyMap<string, T>, connue: (cle: string) => boolean, enVol: ReadonlySet<string>):
  { readonly lancer: readonly (readonly [string, T])[]; readonly annuler: readonly string[] } {
  return {
    lancer: [...voulues].filter(([k]) => !connue(k) && !enVol.has(k)),
    annuler: [...enVol].filter((k) => !voulues.has(k)),
  };
}

/**
 * « Lire les zones » : blocs entiers de la grille publique OpenStreetMap (3 × 3 mailles) qui contiennent les zones non
 * lues. Seuls ces blocs sont demandés : ni le bornage ni le centre du jeu ne partent, et le serveur n'envoie au
 * fournisseur que des blocs entiers.
 */
export function blocsDesZones(zones: readonly EmpriseContexte[]): readonly EmpriseContexte[] {
  const blocs = new Map<string, EmpriseContexte>();
  for (const z of zones) { const b = blocAnonymise(z).emprise; blocs.set(b.join(","), b); }
  return [...blocs.values()];
}

/** Zones non lues d'une couche non évaluée : « 1 zone non lue », « 2 zones non lues » ; `null` si inconnues. */
export const texteZones = (e: EtatCoucheJeu | null): string | null =>
  e?.etat === "non-evaluee" && e.zones?.length ? (e.zones.length === 1 ? "1 zone non lue" : `${nombreFr(e.zones.length)} zones non lues`) : null;

/** Résumé d'une ligne d'une couche, toujours visible : chiffres puis état. */
export function resumeCouche(e: EtatCoucheJeu | null): { readonly chiffres: string; readonly etat: string } {
  if (!e) return { chiffres: "Non évalué", etat: libelleMotif("compte-non-demande") };
  const plafond = `plafond ${nombreFr(e.plafond)}`;
  if (e.etat === "non-evaluee") return { chiffres: "Non évalué", etat: texteZones(e) ?? libelleMotif(e.motif) };
  const disponibles = e.disponibles === null ? `Disponibles : plus de ${nombreFr(LIMITES_LECTURE_EMPRISE.objetsMax)}` : `${nombreFr(e.disponibles)} ${e.disponibles > 1 ? "disponibles" : "disponible"}`;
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

export const accord = (n: number, un: string, plusieurs: string) => `${nombreFr(n)} ${n > 1 ? plusieurs : un}`;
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

type Anneau = readonly (readonly [number, number])[];
/** Contour d'une zone tracé sur la carte : ses anneaux (contours et trous), l'angle nord-ouest pour l'étiquette, sa mesure. */
export type BornageDeZone =
  | { readonly emprise: EmpriseContexte; readonly anneau: Anneau; readonly anneaux: readonly Anneau[]; readonly coin: readonly [number, number]; readonly mesure: MesureZone }
  | { readonly motif: MotifBornage; readonly mesure: MesureZone | null };

/** GEO-479 · bornage par une zone, jugé par la règle du modèle ; une géométrie absente ou non surfacique est « zone absente ». */
export function tracerZone(contour: { readonly type: string; readonly coordinates: unknown } | null, coteMaxGabaritM: number | null): BornageDeZone {
  const b = bornageZone(empriseDeZone(contour), coteMaxGabaritM);
  if (!b.ok || !contour) return { motif: b.ok ? "zone-absente" : b.motif, mesure: b.mesure };
  const anneaux = (contour.type === "Polygon" ? contour.coordinates : (contour.coordinates as unknown[][]).flat()) as readonly Anneau[];
  const [anneau, ...autres] = anneaux;
  return { emprise: b.emprise, anneau: anneau!, anneaux: autres, coin: [b.emprise[0], b.emprise[3]], mesure: b.mesure };
}

// Espace insécable entre le nombre et son unité : « 3 200 m » ne se coupe jamais en fin de ligne (visa du 25.12.2026).
const metres = (n: number): string => `${nombreFr(n)}\u00a0m`;
/** Rectangle qui entoure la zone, largeur sur hauteur, et la limite d'une lecture à cette latitude. */
export function texteMesureZone(m: MesureZone): string {
  const largeur = coteMaxAuCentre(m.centre.latitude);
  const mesure = `Rectangle autour de la zone : ${metres(Math.ceil(m.largeurM))} sur ${metres(Math.ceil(m.hauteurM))}.`;
  return largeur === null ? mesure : `${mesure} Limite : ${metres(largeur)} sur ${metres(Math.floor(LIMITES_LECTURE_EMPRISE.coteMaxDegres * METRES_PAR_DEGRE))}.`;
}
/** Résumé du bornage par une zone, le nom de la zone affiché à part (donnée, jamais traduite). */
export const resumeZone = (m: MesureZone): string => `Rectangle de ${metres(Math.ceil(m.largeurM))} sur ${metres(Math.ceil(m.hauteurM))}`;

/** Étiquette du bornage sur la carte (maquette v2) : « Bornage · côté 1 000 m ». */
// Espace insécable pleine sur la carte : l'espace fine n'y était pas visible (« côté 1000 m », visa du 22.12.2026).
export const etiquetteBornage = (coteM: number): string => `Bornage · côté ${nombreFr(coteM).replace(/\u202f/g, "\u00a0")} m`;

/** Limite du serveur en mots (visa du 22.12.2026 : « environ 2 km », jamais en mètres), à la latitude du centre. */
export const texteLimiteCote = (coteMaxM: number): string =>
  `Limite du serveur : côté d'environ ${nombreFr(Math.max(1, Math.round(coteMaxM / 1000)))} km au plus.`;

/** Plafond que le gabarit donne à une couche candidate (critère : géométrie et propriété exposée) ; `null` sans critère. */
export function plafondDuGabarit(g: Pick<GabaritContexte, "couches"> | null, k: { geometrie: GeometrieContexte; proprietes: readonly string[] }): number | null {
  return g?.couches.find((c) => c.geometrie === k.geometrie && k.proprietes.includes(c.propriete))?.plafond ?? null;
}

/** Plafond retenu saisi : entier de 1 à la limite du serveur, sinon `null` (la saisie est signalée, jamais ignorée). */
export function plafondSaisi(t: string): number | null {
  const n = Number(t.replace(/[\s\u202f\u00a0]/g, ""));
  return Number.isInteger(n) && n >= 1 && n <= LIMITES_LECTURE_EMPRISE.objetsMax ? n : null;
}

/** Brouillon d'un jeu : modifié par rapport à ce qui a été ouvert ou enregistré ? (avertissement avant de le perdre) */
export const brouillonModifie = (reference: unknown, courant: unknown): boolean => JSON.stringify(reference) !== JSON.stringify(courant);

/** Résumé du bornage : « Carré de 1 000 m centré sur le site ». */
export const resumeBornage = (origine: OrigineCentre, coteM: number): string =>
  `Carré de ${nombreFr(coteM)} m centré sur ${origine === "site" ? "le site" : "la vue"}`;

/** `contour` : version du contour d'une zone (deux zones de même rectangle ont des comptes différents). Couches retenues avec leur compte : clé de mise à jour (un compte périmé n'est jamais montré pour un autre bornage). */
export const cleCompte = (c: Pick<CoucheJeu, "coucheId" | "versionId" | "filtre">, emprise: EmpriseContexte, contour: string | null = null): string =>
  JSON.stringify([c.coucheId, c.versionId, c.filtre, emprise, ...(contour ? [contour] : [])]);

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
