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
}

export interface BilanExport {
  readonly extraits: readonly BilanExtrait[];
  readonly projets: readonly { readonly code: string; readonly nom: string; readonly fichier: string | null }[];
}

export function sansAcces(ligne: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(ligne).filter(([k]) => !ACCES.test(k)));
}

/** Nom de fichier sûr dans l'archive : ni dossier, ni caractère de contrôle ; le rang évite toute collision. */
export function nomDansArchive(chemin: string, rang: number, nom: string | null | undefined): string {
  const propre = (nom ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f\\/:*?"<>|]+/g, "_").replace(/^\.+/, "").trim();
  const point = propre.lastIndexOf(".");
  const extension = point > 0 ? propre.slice(point).slice(0, 12) : "";
  const base = [...(point > 0 ? propre.slice(0, point) : propre)].slice(0, 80).join("");
  return `fichiers/${chemin}/${String(rang).padStart(4, "0")}-${base || "fichier"}${extension}`;
}

/** Heure suisse, en toutes lettres. */
const heureSuisse = (d: Date) => new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", dateStyle: "long", timeStyle: "short" }).format(d);

export function lisezMoi(b: BilanExport, date: Date): string {
  const pleins = b.extraits.filter((e) => e.lignes > 0);
  const vides = b.extraits.filter((e) => e.lignes === 0);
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
      + (e.manquants ? ` ; ATTENTION, ${e.manquants} fichier(s) n'ont pas pu être relus` : "")),
    ...b.projets.map((p) => p.fichier ? `  ${p.fichier} : projet ${p.code}` : `  ATTENTION, la sauvegarde du projet ${p.code} (${p.nom}) n'a pas pu être jointe ; exportez-la depuis le projet`),
    "",
    "Sans contenu pour votre compte",
    ...(vides.length ? vides.map((e) => `  ${e.titre}`) : ["  Aucun."]),
    "",
    "Ce que l'archive ne contient pas",
    "  Les mots de passe, codes, clés et liens d'accès : ils ouvriraient votre compte ou vos partages à qui lirait ce fichier.",
    "  Le contenu des projets des autres : vous y trouvez vos messages, commentaires et fichiers, pas le projet.",
    "  Les référentiels communs (cartes, prix, bibliothèques), même si vous avez aidé à les tenir.",
    "",
  ];
  return l.join("\r\n");
}
