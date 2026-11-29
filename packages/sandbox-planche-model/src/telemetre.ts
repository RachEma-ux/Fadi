/**
 * Télémètre laser (cas 4 du catalogue, lot C1, étape 3 : D1-F19-028 ; maquettes
 * `analyses/catalogue-extensions/cas-4/maquettes/c1-etape-3a-telemetre-appairage.png` et `c1-etape-3b-telemetre-mesure.png`,
 * validées le 28.11.2026). Pur : ni React, ni DOM, ni Bluetooth.
 *
 * Interface ≠ base de données : un profil d'appareil (identifiants Bluetooth, format de la trame, unité) est une donnée,
 * lue en base par l'API et alimentée seulement depuis la documentation publiée par le fabricant (sa source est exigée).
 * Aucun profil n'est écrit ici : ce module ne fait que valider un profil reçu et décoder une trame selon lui.
 *
 * Provenance : l'arête validée depuis un tir garde la longueur relevée (`Arete.mesureeTelemetre`) ; elle est « mesurée au
 * télémètre » tant qu'elle garde cette longueur, « saisie » dès qu'elle a été retouchée à la main.
 */
import type { Contexte, Id, Modele } from "./geometrie-libre.js";
import { dist } from "./vecteur.js";

/**
 * Formats de trame décodés : nombre écrit en texte, ou nombre binaire à un décalage donné (flottant 32 bits, entier non
 * signé 16 ou 32 bits), petit-boutiste (`-le`) ou gros-boutiste (`-be`). Toute marque : le format d'un appareil sans
 * profil publié s'apprend sur deux tirs (`chercherLectures`, `departager`) ou se saisit depuis sa notice.
 */
export const FORMATS_TRAME = ["texte", "float32-le", "float32-be", "uint16-le", "uint16-be", "uint32-le", "uint32-be"] as const;
export type FormatTrame = (typeof FORMATS_TRAME)[number];
/** Unités d'une trame et leur valeur en mètres (définitions des unités, pas des données d'appareil). */
export const UNITES_TRAME = { m: 1, cm: 0.01, mm: 0.001, ft: 0.3048, in: 0.0254 } as const;
export type UniteTrame = keyof typeof UNITES_TRAME;

export interface ProfilTelemetre {
  readonly id: string;
  readonly fabricant: string;
  readonly modele: string;
  /** Début du nom annoncé par l'appareil (filtre de la fenêtre d'association du navigateur). */
  readonly prefixeNom: string;
  /** Service et caractéristique Bluetooth qui portent la mesure (UUID en minuscules). */
  readonly service: string;
  readonly caracteristique: string;
  readonly format: FormatTrame;
  /** Octet où commence la valeur (format binaire) ; 0 pour le texte. */
  readonly decalage: number;
  readonly unite: UniteTrame;
  /** Documentation du fabricant d'où vient le profil, ou apprentissage / saisie datés (exigée). */
  readonly source: string;
  /** Origine du profil (absente : profil du fabricant). */
  readonly origine?: OrigineProfil;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const texte = (v: unknown, max: number): v is string => typeof v === "string" && v.trim().length > 0 && v.length <= max;

/** Profil reçu de l'API conforme ; un profil incomplet ou sans source est écarté. */
export function estProfilTelemetre(v: unknown): v is ProfilTelemetre {
  if (typeof v !== "object" || v === null) return false;
  const p = v as Record<string, unknown>;
  return (
    texte(p["id"], 100) &&
    texte(p["fabricant"], 100) &&
    texte(p["modele"], 100) &&
    texte(p["prefixeNom"], 100) &&
    typeof p["service"] === "string" &&
    UUID.test(p["service"]) &&
    typeof p["caracteristique"] === "string" &&
    UUID.test(p["caracteristique"]) &&
    (FORMATS_TRAME as readonly unknown[]).includes(p["format"]) &&
    Number.isInteger(p["decalage"]) &&
    (p["decalage"] as number) >= 0 &&
    (p["decalage"] as number) <= 512 &&
    typeof p["unite"] === "string" &&
    Object.hasOwn(UNITES_TRAME, p["unite"]) &&
    texte(p["source"], 500)
  );
}

/** Origine d'un profil : documentation du fabricant, appris sur l'appareil (deux tirs), ou saisi depuis sa notice. */
export const ORIGINES_PROFIL = ["fabricant", "appris", "saisi"] as const;
export type OrigineProfil = (typeof ORIGINES_PROFIL)[number];

export type ResultatTir = { readonly ok: true; readonly metres: number } | { readonly ok: false; readonly motif: "trame-courte" | "trame-illisible" | "valeur-invalide" };

/** Décode une trame reçue selon le profil de l'appareil ; la valeur est rendue en mètres. */
export function decoderTir(profil: ProfilTelemetre, trame: Uint8Array): ResultatTir {
  let valeur: number;
  let unite: UniteTrame = profil.unite;
  if (profil.format !== "texte") {
    const lu = lireBinaire(profil.format, trame, profil.decalage);
    if (lu === null) return { ok: false, motif: "trame-courte" };
    valeur = lu;
  } else {
    const t = new TextDecoder("utf-8", { fatal: false }).decode(trame.subarray(profil.decalage));
    // La trame entière doit être une valeur, suivie au plus d'une unité et de fins de ligne ou d'octets nuls : un message
    // d'erreur (« ERR 201 ») ou une valeur tronquée (« 3, », « .5 m ») n'est jamais pris pour une mesure.
    const r = /^\s*([-+]?\d+(?:[.,]\d+)?)\s*(mm|cm|m|ft|in)?[\s\0]*$/.exec(t);
    if (!r) return { ok: false, motif: "trame-illisible" };
    valeur = Number(r[1]!.replace(",", "."));
    if (r[2]) unite = r[2] as UniteTrame;
  }
  const metres = valeur * UNITES_TRAME[unite];
  if (!Number.isFinite(metres) || metres <= 0) return { ok: false, motif: "valeur-invalide" };
  return { ok: true, metres };
}

const TAILLE_BINAIRE: Record<Exclude<FormatTrame, "texte">, number> = { "float32-le": 4, "float32-be": 4, "uint16-le": 2, "uint16-be": 2, "uint32-le": 4, "uint32-be": 4 };

/** Nombre binaire lu à un décalage ; `null` si la trame est trop courte. */
function lireBinaire(format: Exclude<FormatTrame, "texte">, trame: Uint8Array, decalage: number): number | null {
  if (trame.length < decalage + TAILLE_BINAIRE[format]) return null;
  const v = new DataView(trame.buffer, trame.byteOffset, trame.byteLength);
  const le = format.endsWith("-le");
  if (format.startsWith("float32")) return v.getFloat32(decalage, le);
  if (format.startsWith("uint16")) return v.getUint16(decalage, le);
  return v.getUint32(decalage, le);
}

/** Lecture d'une trame : format, octet de départ, unité. */
export interface LectureTrame {
  readonly format: FormatTrame;
  readonly decalage: number;
  readonly unite: UniteTrame;
}
/** Écart admis entre une lecture et la valeur tapée par la personne (m) : la valeur affichée par l'appareil au mm. */
export const ECART_LECTURE = 0.0005;
/** Octets explorés au plus (trames de télémètre : quelques dizaines d'octets). */
const OCTETS_EXPLORES = 64;
/** Lectures gardées au plus après un tir (au-delà, le second tir départage). */
const LECTURES_MAX = 50;

/**
 * Apprentissage sur un tir : toutes les lectures de la trame (format, octet, unité) qui redonnent la valeur affichée par
 * l'appareil et tapée par la personne (en mètres). Aucune lecture : le format n'est pas reconnu, la saisie reste possible.
 */
export function chercherLectures(trame: Uint8Array, metres: number): LectureTrame[] {
  if (!(Number.isFinite(metres) && metres > 0)) return [];
  const sortie: LectureTrame[] = [];
  const unites = Object.keys(UNITES_TRAME) as UniteTrame[];
  const n = Math.min(trame.length, OCTETS_EXPLORES);
  for (const format of FORMATS_TRAME) {
    for (let decalage = 0; decalage < n; decalage++) {
      for (const unite of unites) {
        const r = decoderTir({ format, decalage, unite } as ProfilTelemetre, trame.subarray(0, n));
        if (r.ok && Math.abs(r.metres - metres) <= ECART_LECTURE) {
          // Une trame texte qui porte son unité donne la même lecture pour chaque unité par défaut : gardée une fois.
          if (!(format === "texte" && sortie.some((l) => l.format === "texte" && l.decalage === decalage))) sortie.push({ format, decalage, unite });
          if (sortie.length >= LECTURES_MAX) return sortie;
        }
      }
    }
  }
  return sortie;
}

/** Second tir : ne garde que les lectures qui redonnent aussi la nouvelle valeur tapée. */
export function departager(lectures: readonly LectureTrame[], trame: Uint8Array, metres: number): LectureTrame[] {
  return lectures.filter((l) => {
    const r = decoderTir(l as ProfilTelemetre, trame);
    return r.ok && Math.abs(r.metres - metres) <= ECART_LECTURE;
  });
}

/**
 * Lecture retenue quand plusieurs redonnent les deux valeurs (un entier 16 bits et un entier 32 bits aux mêmes octets, par
 * exemple) : la plus large d'abord (elle couvre aussi les grandes distances), puis la première de la liste des formats,
 * puis l'octet le plus bas. `null` s'il n'en reste aucune.
 */
export function choisirLecture(lectures: readonly LectureTrame[]): LectureTrame | null {
  const taille = (l: LectureTrame) => (l.format === "texte" ? 0 : TAILLE_BINAIRE[l.format]);
  return [...lectures].sort((a, b) => taille(b) - taille(a) || FORMATS_TRAME.indexOf(a.format) - FORMATS_TRAME.indexOf(b.format) || a.decalage - b.decalage)[0] ?? null;
}

/** Écart admis entre la longueur d'une arête et la longueur relevée (m) : arrondi de calcul seulement. */
const TOLERANCE = 1e-6;

const longueur = (c: Contexte, a: { readonly a: Id; readonly b: Id }): number => {
  const p = c.sommets[a.a];
  const q = c.sommets[a.b];
  return p && q ? dist(p.position, q.position) : Number.NaN;
};

function marquerContexte(avant: Contexte | undefined, c: Contexte, longueurRelevee: number): Contexte {
  let aretes: Record<Id, Contexte["aretes"][Id]> | null = null;
  for (const a of Object.values(c.aretes)) {
    if (avant?.aretes[a.id] || Math.abs(longueur(c, a) - longueurRelevee) > TOLERANCE) continue;
    aretes ??= { ...c.aretes };
    aretes[a.id] = { ...a, mesureeTelemetre: longueurRelevee };
  }
  return aretes ? { ...c, aretes } : c;
}

/**
 * Après une saisie validée depuis un tir : les arêtes créées par cette saisie (absentes avant) et longues de la valeur
 * relevée reçoivent la provenance « mesurée ». Le résultat remplace le modèle de la même opération (un seul pas).
 */
export function marquerAretesMesurees(avant: Modele, apres: Modele, longueurRelevee: number): Modele {
  if (!(longueurRelevee > 0)) return apres;
  const racine = marquerContexte(avant.racine, apres.racine, longueurRelevee);
  let definitions: Record<Id, Modele["definitions"][Id]> | null = null;
  for (const d of Object.values(apres.definitions)) {
    const contenu = marquerContexte(avant.definitions[d.id]?.contenu, d.contenu, longueurRelevee);
    if (contenu === d.contenu) continue;
    definitions ??= { ...apres.definitions };
    definitions[d.id] = { ...d, contenu };
  }
  if (racine === apres.racine && !definitions) return apres;
  return { ...apres, racine, ...(definitions ? { definitions } : {}) };
}

/** Provenance d'une arête : « telemetre » tant qu'elle garde la longueur relevée, « saisie » sinon ; `null` si jamais relevée. */
export function provenanceArete(c: Contexte, id: Id): "telemetre" | "saisie" | null {
  const a = c.aretes[id];
  if (!a || a.mesureeTelemetre === undefined) return null;
  return Math.abs(longueur(c, a) - a.mesureeTelemetre) <= TOLERANCE ? "telemetre" : "saisie";
}
