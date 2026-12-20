/** G04. Prétraitement des collections vectorielles qualifiées, indépendant de l'import personnel RFC 7946. */
import { createHash } from "node:crypto";
import proj4 from "proj4";
import { LIMITES_IMPORT, validerGeoJSON, type DroitsVersion, type ObjetImporte, type Primitive } from "@parcours/geodata-model";
import type { ServiceConnecteurs } from "./execution.js";
import { ecrireVersion, type VersionAEcrire } from "../versions.js";
import { provenance } from "./plans.js";
import type { Executeur } from "../archive-fichiers.js";

type Unite = "mm" | "cm" | "m" | "km" | "m2" | "ha" | "km2";
export interface Parametres {
  readonly crs: "EPSG:4326" | "EPSG:3857" | "OGC:CRS84";
  readonly axes: "xy" | "yx";
  readonly identifiant: string;
  readonly unites: Readonly<Record<string, Unite>>;
}
export interface Tuile { z: number; x: number; y: number }
const facteurs: Record<Unite, number> = { mm: 0.001, cm: 0.01, m: 1, km: 1000, m2: 1, ha: 10000, km2: 1e6 };
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const encoder = (x: unknown) => Buffer.from(JSON.stringify(x));

function projeter(c: unknown, p: Parametres, profondeur = 0): unknown {
  if (!Array.isArray(c) || !c.length || profondeur > 3) throw new Error("Coordonnées invalides.");
  if (Array.isArray(c[0])) return c.map(v => projeter(v, p, profondeur + 1));
  if (c.length !== 2 || !c.every(Number.isFinite)) throw new Error("Position 2D finie exigée.");
  const [x, y] = p.axes === "xy" ? c : [c[1], c[0]];
  if (p.crs !== "EPSG:3857") return [x, y];
  if (Math.max(Math.abs(x), Math.abs(y)) > Math.PI * 6378137) throw new Error("Position hors du domaine Web Mercator.");
  return proj4("EPSG:3857", "EPSG:4326", [x, y]);
}

function convertir(brut: unknown, p: Parametres) {
  if (!objet(brut) || !objet(brut.geometry) || !objet(brut.properties) || brut.type !== "Feature")
    throw new Error("Entité incomplète.");
  if ("crs" in brut || "crs" in brut.geometry) throw new Error("Référentiel local ambigu.");
  const properties: Record<string, Primitive> = Object.create(null);
  for (const k of Object.keys(brut.properties).sort()) {
    const v = brut.properties[k];
    if (k === "__proto__" || k.length > 64 || (typeof v === "string" && v.length > LIMITES_IMPORT.longueurTexte))
      throw new Error("Attribut non représentable sans perte.");
    if (v === null) properties[k] = null;
    else if (Object.hasOwn(p.unites, k)) {
      const facteur = facteurs[p.unites[k]!];
      if (typeof v !== "number" || !Number.isFinite(v * facteur)) throw new Error("Mesure non numérique.");
      properties[k] = v * facteur;
    } else if (typeof v === "string" || typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v))) properties[k] = v;
    else throw new Error("Attribut non primitif.");
  }
  const id = properties[p.identifiant];
  if ((typeof id !== "string" || !id.trim()) && (typeof id !== "number" || !Number.isSafeInteger(id)))
    throw new Error("Identifiant absent ou imprécis.");
  const geometry = { type: brut.geometry.type, coordinates: projeter(brut.geometry.coordinates, p) };
  const validation = validerGeoJSON({ type: "Feature", geometry, properties });
  if (!validation.ok || validation.rapport.diagnostics.length) throw new Error("Géométrie ou attributs non conformes.");
  return { cle: String(id).trim(), valeur: validation.objets[0]! };
}

export function normaliser(pages: readonly unknown[], p: Parametres) {
  if (!["EPSG:4326", "OGC:CRS84", "EPSG:3857"].includes(p.crs) || !["xy", "yx"].includes(p.axes)
    || (p.crs === "OGC:CRS84" && p.axes !== "xy")) throw new Error("CRS ou ordre des axes non qualifié.");
  if (!p.identifiant?.trim() || !objet(p.unites) || Object.hasOwn(p.unites, p.identifiant)
    || Object.values(p.unites).some(u => !Object.hasOwn(facteurs, u))) throw new Error("Unité ou identifiant non qualifié.");
  const retenus = new Map<string, { objet: ObjetImporte; empreinte: string; indices: number[] }>();
  const quarantaine: { indice: number; motif: string }[] = [];
  const conflits = new Set<string>();
  let indice = 0;
  for (const page of pages) {
    if (!objet(page) || page.type !== "FeatureCollection" || !Array.isArray(page.features)) throw new Error("Collection attendue.");
    if (page.crs !== undefined && (!objet(page.crs) || !objet(page.crs.properties) || page.crs.properties.name !== p.crs))
      throw new Error("CRS contradictoire.");
    for (const brut of page.features) {
      if (++indice > LIMITES_IMPORT.objets) throw new Error("Trop d'entités.");
      try {
        const { cle, valeur } = convertir(brut, p);
        const empreinte = sha(encoder(valeur));
        const avant = retenus.get(cle);
        if (!avant) retenus.set(cle, { objet: valeur, empreinte, indices: [indice] });
        else {
          avant.indices.push(indice);
          if (empreinte !== avant.empreinte) conflits.add(cle);
        }
      } catch (e) {
        quarantaine.push({ indice, motif: e instanceof Error ? e.message : "Entité illisible." });
      }
    }
  }
  for (const cle of conflits) {
    for (const i of retenus.get(cle)!.indices) quarantaine.push({ indice: i, motif: "Identifiant en conflit." });
    retenus.delete(cle);
  }
  const lignes = [...retenus.keys()].sort().map(k => retenus.get(k)!);
  const features = lignes.map(({ objet: o }) => ({ type: "Feature", geometry: o.geometrie, properties: o.proprietes }));
  const collection = { type: "FeatureCollection", features };
  if (features.length && !validerGeoJSON(collection).ok) throw new Error("Limites de la couche dépassées.");
  const unites = Object.fromEntries(Object.entries(p.unites).map(([k, u]) => [k, ["m2", "ha", "km2"].includes(u) ? "m2" : "m"]));
  return { collection, unites, quarantaine: quarantaine.sort((a,b) => a.indice - b.indice),
    doublons: lignes.reduce((n, l) => n + l.indices.length - 1, 0) };
}

/** Transaction du travailleur. Relit les archives G03 et les droits, puis range chaque dérivé
 * sous un chemin immuable propre au traitement. Aucune publication automatique. */
export async function preparerDerives(ex: Executeur, demande: {
  source: string; originaux: readonly string[]; parametres: Parametres; tuiles: readonly Tuile[];
  verifier: () => Promise<DroitsVersion>;
}) {
  const { source, originaux, parametres, tuiles } = demande;
  const verifier = async () => {
    const droits = await demande.verifier();
    if ([droits.consultation, droits.calcul, droits.stockage, droits.commercial].some(d => d !== "autorise")
      || (tuiles.length && droits.tuiles !== "autorise")) throw new Error("Droits insuffisants pour les dérivés.");
  };
  await verifier();
  if (!source.trim() || !originaux.length || new Set(originaux).size !== originaux.length) throw new Error("Origine ambiguë.");
  const pages: unknown[] = [];
  let octets = 0;
  for (const chemin of originaux) {
    if (!/^acquisitions\/[0-9a-f]{64}$/.test(chemin)) throw new Error("Original G03 attendu.");
    const [r] = (await ex.query<{ contenu: Buffer }>(
      "SELECT contenu FROM geodata_fichiers WHERE chemin = $1 AND role = 'donnees' AND retire_le IS NULL AND taille <= $2 FOR SHARE",
      [chemin, LIMITES_IMPORT.octets - octets])).rows;
    if (!r || "acquisitions/" + sha(r.contenu) !== chemin) throw new Error("Original absent, altéré ou trop volumineux.");
    octets += r.contenu.length;
    const page: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(r.contenu));
    pages.push(objet(page) && !page.type && Array.isArray(page.items)
      ? { type: "FeatureCollection", features: page.items, crs: page.crs } : page);
  }
  const resultat = normaliser(pages, parametres);
  const { collection, quarantaine } = resultat;
  if (quarantaine.length || !collection.features.length) return { etat: "quarantaine" as const, quarantaine, motif: "Lot incomplet ou vide." };
  const geometries = JSON.stringify(collection.features);
  const invalides = (await ex.query<{ indice: number; motif: string }>(
    `WITH entree AS (SELECT n::int AS indice, ST_SetSRID(ST_GeomFromGeoJSON(f->>'geometry'),4326) AS g
       FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS a(f,n))
     SELECT indice, ST_IsValidReason(g) AS motif FROM entree WHERE NOT ST_IsValid(g) OR ST_IsEmpty(g) ORDER BY indice`,
    [geometries])).rows;
  if (invalides.length) return { etat: "quarantaine" as const, quarantaine: invalides, motif: "Topologie non valide après normalisation." };
  if (tuiles.length && collection.features.some(f => {
    const r = validerGeoJSON(f);
    const b = r.rapport.emprise;
    return !b || Math.max(Math.abs(b[1]), Math.abs(b[3])) > 85.0511287798066;
  })) throw new Error("Latitude hors domaine de tuilage Web Mercator.");
  const sorties: { nom: string; contenu: Buffer; media: string }[] = [
    { nom: "couche.geojson", contenu: encoder(collection), media: "application/geo+json" },
  ];
  const vues = new Set<string>();
  for (const { z, x, y } of tuiles) {
    if (![z,x,y].every(Number.isInteger) || z < 0 || z > 22 || x < 0 || y < 0 || x >= 2 ** z || y >= 2 ** z)
      throw new Error("Tuile XYZ hors domaine.");
    const nom = z + "/" + x + "/" + y + ".mvt";
    if (vues.has(nom)) continue;
    vues.add(nom);
    const [t] = (await ex.query<{ tuile: Buffer }>(
      `WITH b AS (SELECT ST_TileEnvelope($2, $3, $4) AS cadre),
       objets AS (SELECT n, f->'properties' AS attributs,
         ST_AsMVTGeom(ST_Transform(ST_SetSRID(ST_GeomFromGeoJSON(f->>'geometry'),4326),3857),cadre,4096,64,true) AS geom
         FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY AS a(f,n) CROSS JOIN b)
       SELECT ST_AsMVT(o.*, 'donnees', 4096, 'geom' ORDER BY n) AS tuile FROM objets o WHERE geom IS NOT NULL`,
      [geometries, z, x, y])).rows;
    if (!t) throw new Error("Tuile non calculée.");
    sorties.push({ nom, contenu: t.tuile, media: "application/vnd.mapbox-vector-tile" });
  }
  const manifeste = {
    traitement: "geodata-normalisation/1", source, originaux, parametres, destination: "OGC:CRS84",
    unites: resultat.unites, doublons: resultat.doublons,
    sorties: sorties.map(s => ({ nom: s.nom, empreinte: sha(s.contenu), taille: s.contenu.length })),
  };
  const contenu = encoder(manifeste);
  const prefixe = "acquisitions/derives/" + sha(contenu) + "/";
  await verifier();
  for (const s of [...sorties, { nom: "manifeste.json", contenu, media: "application/json" }]) {
    const chemin = prefixe + s.nom;
    const empreinte = sha(s.contenu);
    await ex.query(
      `INSERT INTO geodata_fichiers (chemin, role, source_cle, type_media, taille, empreinte, contenu)
       VALUES ($1, 'donnees', $2, $3, $4, $5, $6) ON CONFLICT (chemin) DO NOTHING`,
      [chemin, source, s.media, s.contenu.length, empreinte, s.contenu]);
    const archive = await ex.query(
      "SELECT chemin FROM geodata_fichiers WHERE chemin = $1 AND empreinte = $2 AND encode(sha256(contenu), 'hex') = $2 AND retire_le IS NULL",
      [chemin, empreinte]);
    if (!archive.rowCount) throw new Error("Archive dérivée incohérente.");
  }
  return { etat: "prepare" as const, prefixe, manifeste, objets: collection.features.map(f => ({ geometrie: f.geometry, proprietes: f.properties })) };
}

/** Raccord de préparation G03. La configuration est fournie par le travailleur à partir de
 * la fiche qualifiée, jamais par le client. Une version publiée n'est jamais modifiée. */
export function preparateurVectoriel(config: {
  source: VersionAEcrire["source"];
  couche: VersionAEcrire["couche"];
  edition: Pick<VersionAEcrire["version"], "libelle" | "licence" | "attribution" | "periode" | "synthetique" | "precision">;
  versionRef: string;
  parametres: Parametres;
  tuiles: readonly Tuile[];
  verifier: () => Promise<DroitsVersion>;
}): ServiceConnecteurs["preparer"] {
  return async ({ client, fiche, plan, execution, lanceur }, chemins) => {
    if (config.versionRef !== fiche.versionRef || config.source.cle !== plan.cible_fiche
      || !config.edition.licence.trim() || !config.edition.attribution.trim()
      || config.couche.champCode !== config.parametres.identifiant || !lanceur.id || !execution.jeton)
      throw new Error("Édition, auteur ou identité de source non qualifiés.");
    let termine = false;
    await client.query("BEGIN");
    try {
      const verifier = async () => {
        const actif = await client.query(
          `SELECT e.id FROM geodata_acquisitions_executions e JOIN geodata_acquisitions_plans p ON p.id = e.plan_id
           WHERE e.id = $1 AND p.id = $2 AND e.bail_jeton = $3 AND e.etat = 'en-cours'
             AND e.bail_expire_le > clock_timestamp() AND p.etat = 'en-cours' AND p.portee = 'commune'`,
          [execution.id, plan.id, execution.jeton]);
        if (!actif.rowCount) throw new Error("Plan ou bail inactif.");
        const droits = await config.verifier();
        for (const usage of Object.keys(droits) as (keyof DroitsVersion)[]) {
          if (droits[usage] === "autorise" && fiche.droits[usage] !== "autorise")
            throw new Error("Extension des droits de la fiche interdite.");
        }
        return droits;
      };
      await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["normalisation:" + config.source.cle]);
      const r = await preparerDerives(client, { source: config.source.cle, originaux: chemins,
        parametres: config.parametres, tuiles: config.tuiles, verifier });
      if (r.etat === "quarantaine") {
        await provenance(client, plan.id, "normalisation.quarantaine", lanceur.id,
          { executionId: execution.id, fiche: plan.cible_fiche, details: { ...r, originaux: chemins } });
        await client.query("COMMIT");
        termine = true;
        throw new Error(r.motif);
      }
      const fichier = r.manifeste.sorties[0]!;
      const droits = await verifier();
      const empreinte = sha(encoder({ manifeste: r.manifeste, versionRef: config.versionRef, droits }));
      const [deja] = (await client.query<{ id: string; etat: string }>(
        `SELECT v.id, v.etat FROM geodata_versions v JOIN geodata_sources s ON s.id = v.source_id
         WHERE s.cle = $1 AND s.espace_id IS NULL AND v.espace_id IS NULL AND v.empreinte = $2`,
        [config.source.cle, empreinte])).rows;
      if (deja?.etat === "retiree") throw new Error("Version retirée.");
      const id = deja?.id ?? (await ecrireVersion(client, {
        source: config.source, espaceId: null, preparePar: lanceur.id, couche: config.couche, objets: r.objets,
        indicateurs: [], superficie: false,
        version: { ...config.edition, droits, empreinte, fichierNom: r.prefixe + fichier.nom, fichierTaille: fichier.taille,
          urlSource: null, recupereLe: null, crsSource: config.parametres.crs,
          transformations: [r.manifeste.traitement, config.parametres.crs + " → OGC:CRS84"],
          controles: { manifeste: r.prefixe + "manifeste.json", doublons: r.manifeste.doublons, unites: r.manifeste.unites } },
      })).versionId;
      const fin = await verifier();
      if (Object.keys(droits).some(k => fin[k as keyof DroitsVersion] !== droits[k as keyof DroitsVersion]))
        throw new Error("Droits modifiés en cours de préparation.");
      await client.query("COMMIT");
      return id;
    } catch (e) {
      if (!termine) await client.query("ROLLBACK").catch(() => undefined);
      throw e;
    }
  };
}
