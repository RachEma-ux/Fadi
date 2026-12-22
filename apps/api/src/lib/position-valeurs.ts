/**
 * Écriture d'un membre qui ne lit pas la position du terrain : le Concepteur d'une seule étude ou variante, lecteur du
 * projet sans export. Une commande renvoie souvent un objet entier, tel que l'écran l'a reçu : les textes et les champs que
 * le serveur lui a masqués y sont donc encore. Ils ne remplacent jamais la valeur rangée.
 *
 * La comparaison se fait avec ce que ce membre a reçu, jamais avec le texte affiché : quelqu'un peut écrire ce texte
 * lui-même, et l'écran anglais le traduit. Une valeur que le membre a changée passe telle quelle.
 */
import { isDeepStrictEqual } from "node:util";
import { accessAllows, type AccessibleProject } from "./owned-project.js";
import { FORMES } from "./position-formes.js";
import { originesDuProjet, sansPosition } from "./position-projet.js";

type Json = Record<string, unknown>;
const estObjet = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
/** La date jointe à un type de fichier dépend de la réponse où il est lu : elle ne compte pas. */
const memeTexte = (a: string, b: string) => a.replace(/ du \d\d\.\d\d\.\d{4}/g, "") === b.replace(/ du \d\d\.\d\d\.\d{4}/g, "");
const egal = (a: unknown, b: unknown): boolean => (typeof a === "string" && typeof b === "string" ? memeTexte(a, b) : isDeepStrictEqual(a, b));

/** `recu` tel qu'il doit être rangé : ce qui est resté comme `servi` reprend la valeur de `garde`. */
export function rendreValeurs(recu: unknown, garde: unknown, servi: unknown): unknown {
  if (isDeepStrictEqual(garde, servi)) return recu;
  if (egal(recu, servi)) return garde;
  if (Array.isArray(recu) && Array.isArray(garde) && Array.isArray(servi)) return rendreListe(recu, garde, servi);
  if (!estObjet(recu) || !estObjet(garde) || !estObjet(servi)) return recu;
  const r: Json = Object.fromEntries(Object.entries(recu).map(([k, v]) => [k, k in garde ? rendreValeurs(v, garde[k], servi[k]) : v]));
  // Champ qui n'est pas servi à ce membre : il manque à un objet renvoyé entier sans que personne l'ait retiré.
  if (Object.keys(servi).every((k) => k in recu)) for (const [k, v] of Object.entries(garde)) if (!(k in servi) && !(k in recu)) r[k] = v;
  return r;
}

/** Éléments retrouvés par leur identifiant, sinon par leur rang ; un texte masqué déplacé se retrouve s'il est seul. */
function rendreListe(recu: readonly unknown[], garde: readonly unknown[], servi: readonly unknown[]): unknown[] {
  const id = (v: unknown) => (estObjet(v) && typeof v["id"] === "string" ? v["id"] : null);
  return recu.map((v, i) => {
    const mien = id(v);
    if (mien !== null) {
      const j = garde.findIndex((g) => id(g) === mien);
      return j < 0 ? v : rendreValeurs(v, garde[j], servi[j]);
    }
    if (recu.length === garde.length) return rendreValeurs(v, garde[i], servi[i]);
    const j = servi.flatMap((s, k) => (egal(v, s) && !isDeepStrictEqual(s, garde[k]) ? [k] : []));
    return j.length === 1 ? garde[j[0]!] : v;
  });
}

/** Objets d'un document, par identifiant : la valeur rangée et celle qui a été servie. */
function releverObjets(garde: unknown, servi: unknown, par = new Map<string, readonly [Json, Json]>()): Map<string, readonly [Json, Json]> {
  if (Array.isArray(garde) && Array.isArray(servi)) garde.forEach((g, i) => releverObjets(g, servi[i], par));
  else if (estObjet(garde) && estObjet(servi)) {
    if (typeof garde["id"] === "string" && !par.has(garde["id"])) par.set(garde["id"], [garde, servi]);
    for (const [k, g] of Object.entries(garde)) releverObjets(g, servi[k], par);
  }
  return par;
}

/** Commandes d'un lot : chaque objet cité, par son `id` ou par une référence (`{ ouvrageId, nom }`), garde ses valeurs. */
export function rendreCommandes<T>(commandes: T, garde: unknown, servi: unknown): T {
  const objets = releverObjets(garde, servi);
  const visiter = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(visiter);
    if (!estObjet(v)) return v;
    const profond = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, visiter(x)]));
    const cites = [v["id"], ...Object.values(v)].flatMap((x) => { const o = typeof x === "string" ? objets.get(x) : undefined; return o ? [o] : []; });
    return [...new Set(cites)].reduce<unknown>((r, [g, s]) => rendreValeurs(r, g, s), profond);
  };
  return (Array.isArray(commandes) ? commandes.map((c) => visiter(proprieteRendue(c, garde, servi))) : visiter(commandes)) as T;
}

/** Une propriété n'a pas d'identifiant : elle se retrouve par l'objet qu'elle vise et par son nom. */
function proprieteRendue(commande: unknown, garde: unknown, servi: unknown): unknown {
  if (!estObjet(commande) || commande["toolId"] !== "studio.propriete.definir" || !estObjet(commande["params"]) || !estObjet(garde) || !estObjet(servi)) return commande;
  const p = commande["params"], liste = garde["proprietes"], lues = servi["proprietes"];
  const i = Array.isArray(liste) ? liste.findIndex((x: unknown) => estObjet(x) && x["cibleId"] === p["cibleId"] && x["nom"] === p["nom"]) : -1;
  return i < 0 || !Array.isArray(liste) || !Array.isArray(lues) ? commande : { ...commande, params: rendreValeurs(p, liste[i], lues[i]) };
}

type Acces = Pick<AccessibleProject, "role" | "canExport">;
/** Ce que ce compte a reçu de `garde`, sous `cle` dans une réponse de `fichier` ; `null` : la valeur telle que rangée. */
export async function servie(projet: string, compte: string, acces: Acces, fichier: string, cle: string, garde: unknown): Promise<{ readonly valeur: unknown } | null> {
  if (accessAllows(acces, "export")) return null;
  return { valeur: (sansPosition({ [cle]: garde }, await originesDuProjet(projet, compte), FORMES[fichier]) as Json)[cle] };
}

/** `recu`, envoyé par ce compte pour remplacer `garde` ; `fichier` et `cle` : la réponse où il l'a lu. */
export async function garderValeurs<T>(projet: string, compte: string, acces: Acces, recu: T, garde: unknown, fichier: string, cle: string): Promise<T> {
  const s = await servie(projet, compte, acces, fichier, cle, garde);
  return s ? (rendreValeurs(recu, garde, s.valeur) as T) : recu;
}
/** Même règle pour les commandes d'un lot Studio, appliquées à `document`. */
export async function garderCommandes<T>(projet: string, compte: string, acces: Acces, commandes: T, document: unknown): Promise<T> {
  const s = await servie(projet, compte, acces, "studio.ts", "document", document);
  return s ? rendreCommandes(commandes, document, s.valeur) : commandes;
}
