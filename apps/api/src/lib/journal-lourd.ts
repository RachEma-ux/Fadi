/**
 * Entrées lourdes du journal de l'Atelier. Annuler une suppression rend tout ce qu'elle a retiré : l'inverse d'une grosse
 * suppression porte donc la géométrie entière, et la base n'admet pas plus de 256 Mo dans une valeur jsonb. Au-delà d'un
 * seuil, l'instantané d'une restauration est rangé par morceaux compressés, dans la même ligne du journal : l'entrée
 * reste une, s'annule en une fois, et se relit à l'identique (`deballerCommande`). En dessous, rien ne change.
 */
import { promisify } from "node:util";
import { gunzip, gzip } from "node:zlib";
import { TYPE_RESTAURER, type Commande, type InstantaneDiff } from "@parcours/atelier-model";
import { cadence } from "./rendre-la-main.js";

const compresser = promisify(gzip), ouvrir = promisify(gunzip);

/** Texte JSON (Mo) : au-delà du premier, compressé ; au-delà du second, refusé, la valeur jsonb dépasserait sa borne. */
const SEUIL_MO = 32, JSONB_MAX_MO = 100, COMPRESSE_MAX_MO = 240;
/** Texte d'un morceau (octets) : son écriture et sa lecture restent courtes. */
const MORCEAU = 4_000_000;
/** Écriture moyenne d'un nombre de géométrie, séparateur compris. */
const NOMBRE = 9;

/** Modification trop lourde pour une seule entrée du journal : rien n'est écrit, le message se lit tel quel. */
export class EntreeTropLourde extends Error {
  constructor(mo: number) {
    super(`Cette modification porte sur ${Math.round(mo)} Mo de géométrie : c'est trop pour une seule fois. Rien n'a été enregistré. Refaites-la en plusieurs fois, sur moins d'objets à chaque fois.`);
  }
}

/** Taille (Mo) du texte JSON d'une valeur, sans l'écrire ; une liste de nombres se compte à sa longueur. */
export function poidsJson(valeur: unknown): number {
  let octets = 0;
  const pile: unknown[] = [valeur];
  while (pile.length) {
    const v = pile.pop();
    if (typeof v === "string") octets += v.length + 3;
    else if (typeof v !== "object" || v === null) octets += NOMBRE;
    else if (Array.isArray(v)) {
      if (typeof v[0] === "number" && typeof v[v.length - 1] === "number") octets += v.length * NOMBRE;
      else for (const x of v) pile.push(x);
    } else for (const [k, x] of Object.entries(v)) {
      octets += k.length + 4;
      pile.push(x);
    }
  }
  return octets / 1e6;
}

type Ligne = readonly [table: string, id: string, valeur: unknown];
interface DiffRange extends Omit<InstantaneDiff, "avant"> { readonly avant: Record<string, never>; readonly morceaux: readonly string[] }

const diffDe = (c: Commande) => (c.type === TYPE_RESTAURER ? (c.params["diff"] as (InstantaneDiff & Partial<Pick<DiffRange, "morceaux">>) | undefined) : undefined);

async function peser(valeurs: Iterable<unknown>): Promise<number> {
  const pause = cadence();
  let mo = 0;
  for (const v of valeurs) {
    mo += poidsJson(v);
    await pause();
  }
  return mo;
}

/** La commande telle qu'elle se range au journal ; `EntreeTropLourde` si aucune forme ne tient. */
export async function emballerCommande(c: Commande, seuilMo: number = SEUIL_MO): Promise<Commande> {
  const diff = diffDe(c);
  if (!diff) {
    const mo = poidsJson(c.params);
    if (mo > JSONB_MAX_MO) throw new EntreeTropLourde(mo);
    return c;
  }
  const lignes = Object.entries(diff.avant).flatMap(([table, t]) => Object.entries(t ?? {}).map(([id, v]): Ligne => [table, id, v]));
  const mo = await peser(lignes);
  if (mo <= seuilMo) return c;
  const pause = cadence(), morceaux: string[] = [];
  let textes: string[] = [], taille = 0, range = 0;
  const fermer = async () => {
    if (!textes.length) return;
    const m = (await compresser(`[${textes.join(",")}]`, { level: 1 })).toString("base64");
    if ((range += m.length) > COMPRESSE_MAX_MO * 1e6) throw new EntreeTropLourde(mo);
    morceaux.push(m);
    textes = [];
    taille = 0;
  };
  for (const l of lignes) {
    const texte = JSON.stringify(l);
    textes.push(texte);
    if ((taille += texte.length) > MORCEAU) await fermer();
    await pause();
  }
  await fermer();
  const { avant: _, ...reste } = diff;
  return { ...c, params: { ...c.params, diff: { ...reste, avant: {}, morceaux } satisfies DiffRange } };
}

/** L'inverse exact d'`emballerCommande` ; une entrée ordinaire revient telle quelle. */
export async function deballerCommande(c: Commande): Promise<Commande> {
  const diff = diffDe(c);
  if (!diff?.morceaux) return c;
  const pause = cadence(), avant: Record<string, Record<string, unknown>> = {};
  for (const m of diff.morceaux) {
    for (const [table, id, valeur] of JSON.parse((await ouvrir(Buffer.from(m, "base64"))).toString()) as Ligne[]) (avant[table] ??= {})[id] = valeur;
    await pause();
  }
  const { morceaux: _, ...reste } = diff;
  return { ...c, params: { ...c.params, diff: { ...reste, avant } } };
}
