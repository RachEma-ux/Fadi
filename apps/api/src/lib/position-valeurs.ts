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
import { NOM_MASQUE, originesDuProjet, POSITION_MASQUEE, REPERE_LOCAL, sansPosition } from "./position-projet.js";
import { PROPRIETE_MASQUEE } from "./position-proprietes.js";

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
  if (!estObjet(commande) || !/(?:^|\.)propriete\.definir$/.test(String(commande["toolId"] ?? commande["type"] ?? "")) || !estObjet(commande["params"])) return commande;
  const p = commande["params"];
  const trouver = (document: unknown): unknown => {
    if (!estObjet(document)) return undefined;
    if (Array.isArray(document["proprietes"])) return document["proprietes"].find((x: unknown) => estObjet(x) && x["cibleId"] === p["cibleId"] && x["nom"] === p["nom"]);
    // Atelier : la propriété est rangée par son nom dans l'objet, le groupe ou le calque.
    for (const [famille, id] of [["groupes", p["groupeId"]], ["calques", p["calqueCible"]], ["objets", p["id"]]] as const) {
      const porteur = typeof id === "string" && estObjet(document[famille]) ? document[famille][id] : undefined;
      if (estObjet(porteur) && estObjet(porteur["proprietes"])) return porteur["proprietes"][String(p["nom"])];
    }
    return undefined;
  };
  const mienne = trouver(garde), lue = trouver(servi);
  if (!estObjet(mienne) || !estObjet(lue)) return commande;
  const params = rendreValeurs(p, mienne, lue) as Json;
  // L'unité part et revient avec la valeur.
  return { ...commande, params: params["valeur"] !== p["valeur"] && !("unite" in p) && "unite" in mienne ? { ...params, unite: mienne["unite"] } : params };
}

type Acces = Pick<AccessibleProject, "role" | "canExport">;
/** Textes que la règle écrit à la place d'une valeur. */
const MASQUE = new RegExp(`${[NOM_MASQUE, POSITION_MASQUEE, PROPRIETE_MASQUEE, REPERE_LOCAL].map((t) => t.replace(/[.]/g, "\\.")).join("|")}|Fichier (?:KML|KMZ|GEOJSON|DXF|SHP|GPX|IFC)\\b|"Parcelle"`);
/**
 * Ce que ce compte a pu recevoir de `garde`, sous `cle` dans une réponse de `fichier` ; `null` : la valeur telle que rangée.
 * Le droit d'export peut avoir été rendu pendant qu'un écran restait ouvert : un envoi (`recu`) qui porte encore un texte
 * masqué est comparé lui aussi, quel que soit le droit au moment de l'écriture.
 */
export async function servie(projet: string, compte: string, acces: Acces, fichier: string, cle: string, garde: unknown, recu: unknown): Promise<{ readonly valeur: unknown } | null> {
  if (accessAllows(acces, "export") && !MASQUE.test(JSON.stringify(recu) ?? "")) return null;
  return { valeur: (sansPosition({ [cle]: garde }, await originesDuProjet(projet, compte), FORMES[fichier]) as Json)[cle] };
}

/** `recu`, envoyé par ce compte pour remplacer `garde` ; `fichier` et `cle` : la réponse où il l'a lu. */
export async function garderValeurs<T>(projet: string, compte: string, acces: Acces, recu: T, garde: unknown, fichier: string, cle: string): Promise<T> {
  const s = await servie(projet, compte, acces, fichier, cle, garde, recu);
  return s ? (rendreValeurs(recu, garde, s.valeur) as T) : recu;
}
/** Même règle pour les commandes d'un lot, appliquées à `document` (Studio par défaut). */
export async function garderCommandes<T>(projet: string, compte: string, acces: Acces, commandes: T, document: unknown, fichier = "studio.ts", cle = "document"): Promise<T> {
  const s = await servie(projet, compte, acces, fichier, cle, document, commandes);
  return s ? rendreCommandes(commandes, document, s.valeur) : commandes;
}
