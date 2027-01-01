/**
 * PLA-110 : contexte posé sur le relief relié. La demande ne porte que la version et la zone ; le serveur relit lui-même les
 * relevés indépendants archivés, puis chaque objet passe par le placement G10-f (fiches, empreintes, droits, repère,
 * référence verticale, altitude à l'ancre). Un objet dont une preuve manque est rendu sans position, avec son motif.
 */
import {
  espacementMetrique, FORMAT_CONTEXTE_SURFACE, PLAFOND_OBJETS_CONTEXTE, THEMES_CONTEXTE,
  type DemandeContexte, type ObjetContexte, type RecuContexte, type ThemeContexte, type VolumeContexte,
} from "@parcours/geodata-model";
import type { z } from "zod";
import { requete, VERSION_CONSULTABLE } from "./acces.js";
import { placerAvecProfil } from "./contexte-3d.js";
import { transformer, verifierVersionProfil, type Executeur } from "./terrain/services.js";
import type { StockageTerrain } from "./terrain/stockage.js";
import { archive, sqlInventaire } from "./visibilite.js";

type Releve = z.infer<typeof archive>;
type Repere = Releve["visibilite"]["repere"];

const nombreEntre = (cle: "lon" | "lat", min: string, max: string) =>
  `CASE WHEN jsonb_typeof(visibilite->'objet'->'ancre'->'${cle}') = 'number' THEN (visibilite->'objet'->'ancre'->>'${cle}')::float8 BETWEEN ${min} AND ${max} ELSE false END`;
const SQL_RELEVES = `WITH selection AS (SELECT $1::text AS mnt)
  ${sqlInventaire(`${nombreEntre("lon", "$2", "$4")} AND ${nombreEntre("lat", "$3", "$5")}`, PLAFOND_OBJETS_CONTEXTE + 1)}`;

/** Repère local du relevé → WGS 84 : inverse exact du plan tangent de `contexte-3d.ts`. */
export function versGeographique(r: Pick<Repere, "origine" | "nord">, p: { readonly x: number; readonly y: number }): [number, number] {
  const a = r.nord * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  const { pasX, pasY } = espacementMetrique(r.origine.lat, 1, 1);
  return [r.origine.lon + (p.x * cos - p.y * sin) / pasX, r.origine.lat + (p.x * sin + p.y * cos) / pasY];
}

/** Identité lisible d'un relevé qui ne se lit pas entièrement : jamais complétée. */
function identite(x: unknown): Pick<ObjetContexte, "theme" | "code"> {
  const o = ((x as { visibilite?: { objet?: Record<string, unknown> } } | null)?.visibilite?.objet) ?? {};
  return {
    theme: THEMES_CONTEXTE.includes(o["theme"] as ThemeContexte) ? (o["theme"] as ThemeContexte) : null,
    code: typeof o["code"] === "string" && o["code"].trim() ? o["code"].slice(0, 200) : null,
  };
}

async function lireObjet(ex: Executeur, stockage: StockageTerrain | null, brut: unknown, d: DemandeContexte, srid: number): Promise<ObjetContexte> {
  const qui = identite(brut);
  const refuser = (motif: Extract<ObjetContexte, { etat: "non-place" }>["motif"], detail: string | null = null): ObjetContexte => ({ ...qui, etat: "non-place", motif, detail });
  const lu = archive.safeParse(brut);
  if (!lu.success) return refuser("releve");
  const { visibilite: v, chemin, empreinte, fiche, controles, version } = lu.data;
  if (v.terrain.versionId !== d.versionId || v.terrain.empreinte !== d.empreinte) return refuser("relief");
  if (v.volumes.reduce((n, x) => n + x.contour.length, 0) > 256) return refuser("budget");
  const p = await placerAvecProfil(ex, stockage, { objet: v.objet, terrain: v.terrain, repere: { ...v.repere, controles, releve: { chemin, empreinte, fiche } } });
  if (!p.valeur) return refuser("placement", p.motif);
  if (p.ligne.edition_mesure !== version) return refuser("releve");
  const points: [number, number][] = [[v.objet.ancre.lon, v.objet.ancre.lat], ...v.volumes.flatMap((x) => x.contour.map((q) => versGeographique(v.repere, q)))];
  const natifs = srid === 4326 ? points : await transformer(ex, points, 4326, srid);
  let i = 1;
  const volumes: VolumeContexte[] = v.volumes.map((x) => ({
    id: x.id, contour: x.contour.map(() => { const [a, b] = natifs[i++]!; return [a, b] as const; }),
    bas: x.bas === null ? null : x.bas + v.repere.zero, haut: x.haut === null ? null : x.haut + v.repere.zero,
  }));
  return { ...qui, etat: "place", position: [natifs[0]![0], natifs[0]![1]], altitude: p.valeur.altitude, volumes, attribution: p.objet.attribution, licence: p.objet.licence };
}

const sqlConsultables = () => `
  SELECT d.source, d.version_id, d.code FROM unnest($1::text[], $2::text[], $3::text[]) AS d(source, version_id, code)
   WHERE EXISTS (SELECT 1 FROM geodata_versions v JOIN geodata_sources s ON s.id = v.source_id JOIN geodata_couches c ON c.version_id = v.id JOIN geodata_objets g ON g.couche_id = c.id
     WHERE v.id = d.version_id AND s.cle = d.source AND g.code = d.code AND v.espace_id IS NULL AND v.retiree_le IS NULL AND ${VERSION_CONSULTABLE("v", "NULL")})`;

const cleObjet = (o: { source: unknown; versionId: unknown; code: unknown }) => JSON.stringify([o.source, o.versionId, o.code]);

/**
 * Un objet refusé ne garde son code que si sa source le publie encore et permet de le consulter : un relevé archivé
 * survit au retrait d'une version et à la perte d'un droit, pas le nom de ce qu'il décrit. Relu après les objets.
 */
async function tairePerdus(ex: Executeur, objets: readonly ObjetContexte[], bruts: readonly unknown[]): Promise<ObjetContexte[]> {
  const origine = (i: number) => {
    const o = (bruts[i] as { visibilite?: { objet?: Record<string, unknown> } } | null)?.visibilite?.objet;
    return { source: o?.["source"], versionId: o?.["versionId"], code: o?.["code"] };
  };
  const demandes = objets.flatMap((x, i) => (x.etat === "non-place" && x.code !== null ? [origine(i)] : [])).filter((o) => Object.values(o).every((v) => typeof v === "string"));
  const lisibles = new Set(!demandes.length ? [] : (await requete(sqlConsultables(),
    [demandes.map((o) => o.source), demandes.map((o) => o.versionId), demandes.map((o) => o.code)], ex)).map((r) => cleObjet({ source: r["source"], versionId: r["version_id"], code: r["code"] })));
  return objets.map((x, i) => (x.etat === "non-place" && x.code !== null && !lisibles.has(cleObjet(origine(i))) ? { ...x, code: null } : x));
}

export async function contexteRelief(ex: Executeur, stockage: StockageTerrain | null, d: DemandeContexte, signal?: AbortSignal): Promise<RecuContexte> {
  // Un objet ne se pose que sur un MNT : sur un MNS, sa hauteur serait déjà dans le relief.
  const s = await verifierVersionProfil(ex, d, "MNT");
  const { rows } = await ex.query(SQL_RELEVES, [d.versionId, ...d.emprise]);
  const objets: ObjetContexte[] = [];
  for (const r of rows.slice(0, PLAFOND_OBJETS_CONTEXTE)) {
    if (signal?.aborted) break;
    objets.push(await lireObjet(ex, stockage, r, d, s.srid));
  }
  const dits = await tairePerdus(ex, objets, rows);
  await verifierVersionProfil(ex, d, "MNT");
  return { format: FORMAT_CONTEXTE_SURFACE, versionId: s.id, empreinte: d.empreinte, srid: s.srid, objets: dits, tronque: rows.length > PLAFOND_OBJETS_CONTEXTE };
}
