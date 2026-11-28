/**
 * Altitude variable (cas 4 du catalogue des extensions, lot C1, étape 1c, deuxième partie : D4-F23-046 ; maquette
 * `c1-etape-1c-etages-repetes.png`, bloc du bas). Pur : ni React, ni DOM.
 *
 * Un niveau existant peut porter une arase relevée (`Niveau.arase`) : des zones nommées, chacune avec la source de son
 * relevé et ses points mesurés (x, y, z ; z relatif au ±0,00), et l'altitude du niveau neuf plan qui s'y raccorde. La
 * plage d'altitude relevée et l'épaisseur de reprise (raccord − arase) sont **calculées** par zone ; sans point, la
 * plage est « non évaluée » ; sans raccord saisi, la reprise l'est aussi. Rien n'est supposé ni corrigé : une arase plus
 * haute que le raccord donne une reprise négative, montrée telle quelle.
 */
import type { AraseRelevee, Niveau, ZoneArase } from "./annotations.js";
import { type Id, type Modele, modifierAnnotations } from "./geometrie-libre.js";

/** Bornes de saisie (choix Fadi : un relevé de zone tient dans un formulaire ; noms courts comme ceux des niveaux). */
export const POINTS_ZONE_MAX = 500;
export const NOM_ZONE_MAX = 60;
export const SOURCE_ZONE_MAX = 120;

export type ErreurArase = "absent" | "nom" | "nom-pris" | "source" | "points" | "raccord" | "zone";
export type ResultatArase = { readonly ok: true; readonly modele: Modele; readonly id: Id } | { readonly ok: false; readonly erreur: ErreurArase };
export interface PointMesure {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

const refus = (erreur: ErreurArase): ResultatArase => ({ ok: false, erreur });
const fini = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const arrondi = (v: number): number => Math.round(v * 1e9) / 1e9;
const nombre = (s: string): number | null => {
  const t = s.trim().replace(/\s/g, "").replace("±", "").replace("−", "-").replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/** Arase reçue (document, delta) : jamais crue sur parole. */
export function estArase(v: unknown): v is AraseRelevee {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return false;
  const a = v as Record<string, unknown>;
  if (a["raccord"] !== undefined && !fini(a["raccord"])) return false;
  const zones = a["zones"];
  if (!Array.isArray(zones)) return false;
  const ids = new Set<string>();
  return zones.every((z: unknown) => {
    if (typeof z !== "object" || z === null) return false;
    const r = z as Record<string, unknown>;
    const ok =
      typeof r["id"] === "string" && r["id"] !== "" && !ids.has(r["id"]) &&
      typeof r["nom"] === "string" && r["nom"].trim() !== "" && r["nom"].length <= NOM_ZONE_MAX &&
      (r["source"] === undefined || (typeof r["source"] === "string" && r["source"].length <= SOURCE_ZONE_MAX)) &&
      Array.isArray(r["points"]) && r["points"].length <= POINTS_ZONE_MAX &&
      (r["points"] as unknown[]).every((p) => typeof p === "object" && p !== null && fini((p as Record<string, unknown>)["x"]) && fini((p as Record<string, unknown>)["y"]) && fini((p as Record<string, unknown>)["z"]));
    if (ok) ids.add(r["id"] as string);
    return ok;
  });
}

/**
 * Points saisis : une ligne par point, « x ; y ; z » (virgule ou point décimal, z relatif au ±0,00). Une ligne vide est
 * ignorée ; toute autre ligne illisible refuse la saisie entière.
 */
export function lirePointsMesures(texte: string): { readonly points: PointMesure[] } | { readonly erreur: ErreurArase } {
  const points: PointMesure[] = [];
  for (const ligne of texte.split(/\r?\n/)) {
    if (ligne.trim() === "") continue;
    const parts = ligne.split(";");
    if (parts.length !== 3) return { erreur: "points" };
    const [x, y, z] = parts.map(nombre);
    if (x === null || y === null || z === null || x === undefined || y === undefined || z === undefined) return { erreur: "points" };
    points.push({ x, y, z });
  }
  return points.length > POINTS_ZONE_MAX ? { erreur: "points" } : { points };
}

/** Saisie du raccord (altitude du niveau neuf) : vide = non saisi (`null`). */
export function lireRaccord(s: string): { readonly raccord: number | null } | { readonly erreur: ErreurArase } {
  if (s.trim() === "") return { raccord: null };
  const n = nombre(s);
  return n === null ? { erreur: "raccord" } : { raccord: n };
}

function ecrire(m: Modele, id: Id, arase: AraseRelevee | null): Modele {
  const n = m.annotations!.niveaux![id]!;
  return modifierAnnotations(m, (a) => {
    const { arase: _a, ...reste } = n;
    a.niveaux[id] = arase === null ? reste : { ...reste, arase };
  }).modele;
}
const vide = (a: AraseRelevee): boolean => a.zones.length === 0 && a.raccord === undefined;

/**
 * Pose (ajoute, ou remplace si `zone` est donné) une zone d'arase relevée sur un niveau : nom unique sur le niveau,
 * source facultative, points mesurés. Un pas.
 */
export function poserZoneArase(m: Modele, niveau: Id, v: { readonly nom: string; readonly source?: string; readonly points: readonly PointMesure[] }, zone?: Id): ResultatArase {
  const n = m.annotations?.niveaux?.[niveau];
  if (!n) return refus("absent");
  const nom = v.nom.trim();
  if (nom === "" || nom.length > NOM_ZONE_MAX) return refus("nom");
  const source = v.source?.trim() ?? "";
  if (source.length > SOURCE_ZONE_MAX) return refus("source");
  if (v.points.length > POINTS_ZONE_MAX || v.points.some((p) => !fini(p.x) || !fini(p.y) || !fini(p.z))) return refus("points");
  const zones = n.arase?.zones ?? [];
  if (zone !== undefined && !zones.some((z) => z.id === zone)) return refus("zone");
  if (zones.some((z) => z.id !== zone && z.nom.toLocaleLowerCase("fr") === nom.toLocaleLowerCase("fr"))) return refus("nom-pris");
  let id = zone;
  if (id === undefined) {
    let k = zones.length + 1;
    while (zones.some((z) => z.id === `z${k}`)) k++;
    id = `z${k}`;
  }
  const nouvelle: ZoneArase = { id, nom, ...(source ? { source } : {}), points: v.points.map((p) => ({ x: p.x, y: p.y, z: p.z })) };
  const liste = zone === undefined ? [...zones, nouvelle] : zones.map((z) => (z.id === zone ? nouvelle : z));
  return { ok: true, modele: ecrire(m, niveau, { ...(n.arase ?? {}), zones: liste }), id };
}

/** Retire une zone (un pas) ; l'arase disparaît quand il ne reste ni zone ni raccord. */
export function retirerZoneArase(m: Modele, niveau: Id, zone: Id): ResultatArase {
  const n = m.annotations?.niveaux?.[niveau];
  if (!n) return refus("absent");
  if (!n.arase?.zones.some((z) => z.id === zone)) return refus("zone");
  const a: AraseRelevee = { ...n.arase, zones: n.arase.zones.filter((z) => z.id !== zone) };
  return { ok: true, modele: ecrire(m, niveau, vide(a) ? null : a), id: zone };
}

/** Règle l'altitude du niveau neuf raccordé (`null` = non saisie). Un pas. */
export function modifierRaccord(m: Modele, niveau: Id, raccord: number | null): ResultatArase {
  const n = m.annotations?.niveaux?.[niveau];
  if (!n) return refus("absent");
  if (raccord !== null && !fini(raccord)) return refus("raccord");
  if ((n.arase?.raccord ?? null) === raccord) return { ok: true, modele: m, id: niveau };
  const { raccord: _r, ...reste } = n.arase ?? { zones: [] };
  const a: AraseRelevee = raccord === null ? reste : { ...reste, raccord };
  return { ok: true, modele: ecrire(m, niveau, vide(a) ? null : a), id: niveau };
}

/** Plage [min, max] ; `null` = non évaluée. */
export type Plage = { readonly min: number; readonly max: number } | null;

export interface MesureZone {
  readonly zone: ZoneArase;
  /** Altitudes relevées (z des points). */
  readonly altitude: Plage;
  /** Épaisseur de reprise jusqu'au niveau neuf (raccord − z) ; `null` sans point ou sans raccord. */
  readonly reprise: Plage;
}

/** Mesures d'une zone d'après ses points et le raccord du niveau. */
export function mesurerZone(z: ZoneArase, raccord: number | null): MesureZone {
  if (z.points.length === 0) return { zone: z, altitude: null, reprise: null };
  const zs = z.points.map((p) => p.z);
  const altitude = { min: arrondi(Math.min(...zs)), max: arrondi(Math.max(...zs)) };
  return { zone: z, altitude, reprise: raccord === null ? null : { min: arrondi(raccord - altitude.max), max: arrondi(raccord - altitude.min) } };
}

/** Plage relevée de tout le niveau (toutes zones) ; `null` = pas d'arase ou aucun point. */
export function plageArase(n: Niveau): Plage {
  const zs = (n.arase?.zones ?? []).flatMap((z) => z.points.map((p) => p.z));
  return zs.length === 0 ? null : { min: arrondi(Math.min(...zs)), max: arrondi(Math.max(...zs)) };
}
