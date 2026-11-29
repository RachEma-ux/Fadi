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

/** Formats de trame décodés : nombre écrit en texte, ou flottant 32 bits petit-boutiste à un décalage donné. */
export const FORMATS_TRAME = ["texte", "float32-le"] as const;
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
  /** Documentation du fabricant d'où vient le profil (exigée). */
  readonly source: string;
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

export type ResultatTir = { readonly ok: true; readonly metres: number } | { readonly ok: false; readonly motif: "trame-courte" | "trame-illisible" | "valeur-invalide" };

/** Décode une trame reçue selon le profil de l'appareil ; la valeur est rendue en mètres. */
export function decoderTir(profil: ProfilTelemetre, trame: Uint8Array): ResultatTir {
  let valeur: number;
  let unite: UniteTrame = profil.unite;
  if (profil.format === "float32-le") {
    if (trame.length < profil.decalage + 4) return { ok: false, motif: "trame-courte" };
    valeur = new DataView(trame.buffer, trame.byteOffset, trame.byteLength).getFloat32(profil.decalage, true);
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
