/** Contenu de l'export personnel : noms, colonnes retirées et LISEZMOI. Pur : ni base, ni disque. */

export const FORMAT_EXPORT_COMPLET = "fadi-export-donnees-personnelles/2";

/** Seconde protection, si une colonne d'accès échappait à la liste d'un extrait. */
const ACCES = /password|token_hash|code_hash|key_digest|^jeton$|^jeton_courant$|bail_jeton|_secret|_enc$/;

export interface BilanExtrait {
  readonly chemin: string;
  readonly titre: string;
  readonly lignes: number;
  readonly fichiers: number;
  /** Fichiers cités dont le contenu n'a pas pu être relu. */
  readonly manquants: number;
  /** Éléments d'un projet que le compte n'a plus le droit d'exporter : ils ne sont pas joints. */
  readonly retenus: number;
}

export interface BilanExport {
  readonly extraits: readonly BilanExtrait[];
  readonly projets: readonly { readonly code: string; readonly nom: string; readonly fichier: string | null }[];
}

export function sansAcces(ligne: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(ligne).filter(([k]) => !ACCES.test(k)));
}

/** Début du texte qui tient dans `octets` octets UTF-8, sans couper un caractère ; la coupe ne laisse ni espace ni point final. */
function tronque(texte: string, octets: number): string {
  let pris = "";
  let n = 0;
  for (const c of texte) {
    n += Buffer.byteLength(c);
    if (n > octets) return pris.replace(/[.\s]+$/u, "");
    pris += c;
  }
  return pris;
}

/**
 * Nom de fichier sûr dans l'archive : ni dossier, ni caractère de contrôle ou de sens d'écriture, ni point final (refusé par
 * Windows), et moins de 255 octets ; le rang évite toute collision.
 */
export function nomDansArchive(chemin: string, rang: number, nom: string | null | undefined): string {
  const propre = (nom ?? "").normalize("NFC").replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}\\/:*?"<>|]+/gu, "_").replace(/^[.\s]+|[.\s]+$/gu, "");
  const point = propre.lastIndexOf(".");
  const extension = point > 0 ? tronque(propre.slice(point), 24) : "";
  const base = tronque(point > 0 ? propre.slice(0, point) : propre, 180);
  return `fichiers/${chemin}/${String(rang).padStart(4, "0")}-${base || "fichier"}${extension}`;
}

/** Heure suisse, en toutes lettres. */
const heureSuisse = (d: Date) => new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", dateStyle: "long", timeStyle: "short" }).format(d);

export function lisezMoi(b: BilanExport, date: Date): string {
  const pleins = b.extraits.filter((e) => e.lignes > 0);
  const vides = b.extraits.filter((e) => e.lignes === 0 && e.retenus === 0);
  const retenus = b.extraits.filter((e) => e.retenus > 0);
  const l = [
    "FADI : EXPORT DE VOS DONNÉES PERSONNELLES",
    `Établi le ${heureSuisse(date)} (heure suisse). Format ${FORMAT_EXPORT_COMPLET}.`,
    "",
    "Dossiers",
    "  donnees/   une liste JSON par contenu",
    "  fichiers/  vos fichiers, cités par le champ « fichier » des listes",
    "  projets/   la sauvegarde de chaque projet dont vous êtes propriétaire ; Fadi sait la réimporter",
    "",
    "Contenu",
    ...pleins.map((e) => `  donnees/${e.chemin}.json : ${e.titre} (${e.lignes})`
      + (e.manquants ? ` ; ATTENTION, ${e.manquants} ${e.manquants > 1 ? "fichiers n'ont pas pu être relus" : "fichier n'a pas pu être relu"}` : "")),
    ...b.projets.map((p) => p.fichier ? `  ${p.fichier} : projet ${p.code}` : `  ATTENTION, la sauvegarde du projet ${p.code} (${p.nom}) n'a pas pu être jointe ; exportez-la depuis le projet`),
    "",
    ...(retenus.length ? [
      "Non joint : vous n'avez pas, ou plus, le droit d'exporter le contenu de ces projets",
      ...retenus.map((e) => `  ${e.titre} (${e.retenus})`),
      "  Vos messages et vos commentaires dans ces projets sont joints.",
      "",
    ] : []),
    "Sans contenu pour votre compte",
    ...(vides.length ? vides.map((e) => `  ${e.titre}`) : ["  Aucun."]),
    "",
    "Ce que l'archive ne contient pas",
    "  Les mots de passe, codes, clés et liens d'accès : ils ouvriraient votre compte ou vos partages à qui lirait ce fichier.",
    "  Le contenu des projets des autres : vous y trouvez vos messages, commentaires et fichiers, pas le projet.",
    "  Les courriels envoyés à une ancienne adresse du compte.",
    "  Les référentiels communs (cartes, prix, bibliothèques), même si vous avez aidé à les tenir.",
    "",
    "À savoir avant de transmettre cette archive",
    "  Vos études et vos feuilles transmises y figurent même si leur projet ne vous est plus ouvert : elles sont votre travail.",
    "  Un message partagé recopie les messages d'autres personnes. Un motif de décision ou une délégation peut les nommer.",
    "",
  ];
  return l.join("\r\n");
}
