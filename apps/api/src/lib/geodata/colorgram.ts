/**
 * Colorgram, lot CG-C (contrat d'intégration V1, #692) : contrôles serveur et chargement du catalogue.
 *
 * Contrôles (purs, sans base) : toute valeur reçue est validée par le modèle pur (`validateColorgramSession`,
 * `validatePalette`, `resolvePalette` de `@parcours/geodata-model`) puis **reconstruite** champ par champ : un champ
 * inconnu (clé de fournisseur, adresse de tuiles, fond…) n'est jamais rangé ni renvoyé. Tailles et nombres bornés.
 *
 * Catalogue (D-GD-29, interface ≠ base) : les paramètres des ambiances et les palettes de démonstration sont des DONNÉES,
 * livrées dans `colorgram/ambiances.json` et `colorgram/palettes-demonstration.json` du dossier des sources, archivées
 * telles quelles (`geodata_fichiers`, rôle `colorgram`) et chargées dans `geodata_colorgram_ambiances` et
 * `geodata_colorgram_palettes_demo` par la chaîne d'import (`geodata-reference --archiver`). Idempotent par empreinte
 * SHA-256 ; un fichier invalide ne charge rien ; une ligne absente d'un nouveau fichier est marquée retirée, jamais
 * effacée. Ce module n'ouvre aucun pool (BD-8.2).
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  COLORGRAM_DEFAULT_PROFILE, COLORGRAM_MOODS, resolvePalette, validateColorgramSession, validatePalette,
  type MoodParameters, type PaletteV1, type SessionColorgram, type StyleApplique, accord } from "@parcours/geodata-model";
import type { Executeur, SourceConnexions } from "./archive-fichiers.js";

// ---------------------------------------------------------------------------------------------------------------------
// Limites
// ---------------------------------------------------------------------------------------------------------------------

/** Taille maximale d'une session sérialisée (80 instantanés de 10 couleurs tiennent largement en dessous). */
export const COLORGRAM_SESSION_OCTETS_MAX = 200_000;
/** Brouillons conservés par compte (un par carte). */
export const COLORGRAM_BROUILLONS_MAX = 500;
/** Palettes privées par compte. */
export const COLORGRAM_PALETTES_MAX = 200;
/** Favoris par compte. */
export const COLORGRAM_FAVORIS_MAX = 500;
export const COLORGRAM_NOM_MAX = 80;
/** Palettes de démonstration admises dans un fichier du catalogue. */
export const COLORGRAM_CATALOGUE_PALETTES_MAX = 500;

/** Identifiant de carte d'un brouillon : carte enregistrée ou identifiant temporaire d'une carte non enregistrée. */
export const CLE_CARTE = /^[A-Za-z0-9_.:-]{1,100}$/;
/** Identifiant d'une palette (démonstration ou privée) dans les favoris. */
export const ID_PALETTE = /^[A-Za-z0-9_.-]{1,100}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const estUuid = (x: unknown): x is string => typeof x === "string" && UUID.test(x);

export type Controle<T> = { ok: true; valeur: T } | { ok: false; champ: string; detail: string };
const refus = (champ: string, detail: string): Controle<never> => ({ ok: false, champ, detail });

const octets = (x: unknown) => Buffer.byteLength(JSON.stringify(x), "utf8");

// ---------------------------------------------------------------------------------------------------------------------
// Brouillon, palette privée, style de carte
// ---------------------------------------------------------------------------------------------------------------------

/** Session reçue pour la carte `carte` : validée par le modèle, même carte, taille bornée ; forme reconstruite. */
export function controlerSession(carte: string, brute: unknown): Controle<SessionColorgram> {
  if (!CLE_CARTE.test(carte)) return refus("carte", "identifiant de carte invalide");
  if (brute === null || typeof brute !== "object" || Array.isArray(brute)) return refus("session", "objet attendu");
  // Borne de taille avant la validation complète (entrée hostile volumineuse).
  if (octets(brute) > COLORGRAM_SESSION_OCTETS_MAX) return refus("session", "session trop volumineuse");
  const v = validateColorgramSession(brute);
  if (!v.ok) return refus("session", v.path);
  if (v.value.mapId !== carte) return refus("session", "mapId");
  return { ok: true, valeur: v.value };
}

export function controlerNom(nom: unknown): Controle<string> {
  if (typeof nom !== "string") return refus("nom", "texte attendu");
  const n = nom.trim();
  if (n.length < 1 || n.length > COLORGRAM_NOM_MAX || /[\u0000-\u001f\u007f]/.test(n)) return refus("nom", `1 à ${COLORGRAM_NOM_MAX} caractères, sans caractère de contrôle`);
  return { ok: true, valeur: n };
}

export function controlerPalette(brute: unknown, champ = "palette"): Controle<PaletteV1> {
  if (brute === null || typeof brute !== "object" || Array.isArray(brute)) return refus(champ, "objet attendu");
  if (octets(brute) > 20_000) return refus(champ, "palette trop volumineuse");
  const v = validatePalette(brute);
  return v.ok ? { ok: true, valeur: v.value } : refus(champ, v.path);
}

/** Style appliqué enregistré avec une carte : palette appliquée et style résolu par le serveur (profil natif versionné). */
export interface StyleCarteColorgram {
  readonly schemaVersion: 1;
  readonly palette: PaletteV1;
  readonly style: StyleApplique;
}

/**
 * `colorgram` reçu avec « Enregistrer la carte » : `{ palette, styleRevision? }`. Le serveur résout lui-même le style
 * (défauts natifs versionnés) ; une `styleRevision` fournie qui ne correspond pas est refusée (le navigateur et le
 * serveur afficheraient deux styles différents). `null` = revenir aux défauts natifs.
 */
export function controlerStyleCarte(brut: unknown): Controle<StyleCarteColorgram | null> {
  if (brut === null) return { ok: true, valeur: null };
  if (typeof brut !== "object" || Array.isArray(brut)) return refus("colorgram", "objet ou null attendu");
  const corps = brut as Record<string, unknown>;
  const p = controlerPalette(corps["palette"], "colorgram.palette");
  if (!p.ok) return p;
  const style = resolvePalette(p.valeur, COLORGRAM_DEFAULT_PROFILE);
  if (corps["styleRevision"] !== undefined && corps["styleRevision"] !== style.styleRevision) return refus("colorgram.styleRevision", "style résolu différent");
  return { ok: true, valeur: { schemaVersion: 1, palette: p.valeur, style } };
}

/**
 * Lecture d'un style rangé : revalidé et reconstruit (une ligne écrite à la main ou par une version future du schéma
 * n'est pas renvoyée telle quelle). Invalide ou absent → null : la carte reçoit les défauts natifs.
 */
export function lireStyleCarte(stocke: unknown): StyleCarteColorgram | null {
  if (stocke === null || typeof stocke !== "object" || (stocke as Record<string, unknown>)["schemaVersion"] !== 1) return null;
  const v = controlerStyleCarte({ palette: (stocke as Record<string, unknown>)["palette"] });
  return v.ok ? v.valeur : null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Catalogue : format des fichiers livrés
// ---------------------------------------------------------------------------------------------------------------------

export const CHEMIN_AMBIANCES = "colorgram/ambiances.json";
export const CHEMIN_PALETTES_DEMO = "colorgram/palettes-demonstration.json";
export const SCHEMA_AMBIANCES = "fadi.geodata.colorgram.ambiances/1";
export const SCHEMA_PALETTES_DEMO = "fadi.geodata.colorgram.palettes/1";
export const VERROU_CATALOGUE_COLORGRAM = "geodata_colorgram_catalogue";

export interface AmbianceCatalogue extends MoodParameters { readonly id: string }
export interface PaletteDemonstration { readonly id: string; readonly nom: string; readonly publieeLe: string | null; readonly palette: PaletteV1 }
interface Entete { readonly version: string; readonly source: { readonly libelle: string; readonly licence: string | null } }

function lireEntete(x: Record<string, unknown>, schema: string): Controle<Entete> {
  if (x["schema"] !== schema) return refus("schema", `« ${schema} » attendu`);
  const version = x["version"];
  if (typeof version !== "string" || !version.trim() || version.length > 40) return refus("version", "texte de 1 à 40 caractères");
  const s = x["source"];
  if (!s || typeof s !== "object" || Array.isArray(s)) return refus("source", "objet attendu");
  const libelle = (s as Record<string, unknown>)["libelle"];
  const licence = (s as Record<string, unknown>)["licence"] ?? null;
  if (typeof libelle !== "string" || !libelle.trim() || libelle.length > 300) return refus("source.libelle", "texte de 1 à 300 caractères");
  if (licence !== null && (typeof licence !== "string" || licence.length > 300)) return refus("source.licence", "texte ou null");
  return { ok: true, valeur: { version, source: { libelle, licence } } };
}

/** Fichier des paramètres d'ambiance : identifiants de la liste fermée du modèle, sans doublon, paramètres bornés. */
export function lireFichierAmbiances(x: unknown): Controle<Entete & { ambiances: AmbianceCatalogue[] }> {
  if (!x || typeof x !== "object" || Array.isArray(x)) return refus("fichier", "objet attendu");
  const o = x as Record<string, unknown>;
  const e = lireEntete(o, SCHEMA_AMBIANCES);
  if (!e.ok) return e;
  const liste = o["ambiances"];
  if (!Array.isArray(liste) || liste.length > COLORGRAM_MOODS.length) return refus("ambiances", `liste de ${COLORGRAM_MOODS.length} éléments au plus`);
  const vus = new Set<string>();
  const ambiances: AmbianceCatalogue[] = [];
  for (const [i, a] of liste.entries()) {
    if (!a || typeof a !== "object") return refus(`ambiances[${i}]`, "objet attendu");
    const { id, hue, saturation, lightness } = a as Record<string, unknown>;
    if (typeof id !== "string" || !COLORGRAM_MOODS.some((m) => m === id) || vus.has(id)) return refus(`ambiances[${i}].id`, "ambiance inconnue ou en double");
    const nb = (n: unknown, min: number, max: number, strict = false) => typeof n === "number" && Number.isFinite(n) && n >= min && (strict ? n < max : n <= max);
    if (!nb(hue, 0, 360, true)) return refus(`ambiances[${i}].hue`, "nombre de 0 à 360 (exclu)");
    if (!nb(saturation, 0, 100)) return refus(`ambiances[${i}].saturation`, "nombre de 0 à 100");
    if (!nb(lightness, 0, 100)) return refus(`ambiances[${i}].lightness`, "nombre de 0 à 100");
    vus.add(id);
    ambiances.push({ id, hue: hue as number, saturation: saturation as number, lightness: lightness as number });
  }
  return { ok: true, valeur: { ...e.valeur, ambiances } };
}

/** Fichier des palettes de démonstration : palettes V1 valides, sans verrou, identifiants uniques. */
export function lireFichierPalettesDemo(x: unknown): Controle<Entete & { palettes: PaletteDemonstration[] }> {
  if (!x || typeof x !== "object" || Array.isArray(x)) return refus("fichier", "objet attendu");
  const o = x as Record<string, unknown>;
  const e = lireEntete(o, SCHEMA_PALETTES_DEMO);
  if (!e.ok) return e;
  const liste = o["palettes"];
  if (!Array.isArray(liste) || liste.length > COLORGRAM_CATALOGUE_PALETTES_MAX) return refus("palettes", `liste de ${COLORGRAM_CATALOGUE_PALETTES_MAX} éléments au plus`);
  const vus = new Set<string>();
  const palettes: PaletteDemonstration[] = [];
  for (const [i, p] of liste.entries()) {
    if (!p || typeof p !== "object") return refus(`palettes[${i}]`, "objet attendu");
    const r = p as Record<string, unknown>;
    if (typeof r["id"] !== "string" || !ID_PALETTE.test(r["id"]) || vus.has(r["id"])) return refus(`palettes[${i}].id`, "identifiant invalide ou en double");
    const nom = controlerNom(r["nom"]);
    if (!nom.ok) return refus(`palettes[${i}].nom`, nom.detail);
    const date = r["publieeLe"] ?? null;
    if (date !== null && (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)))) return refus(`palettes[${i}].publieeLe`, "date AAAA-MM-JJ ou null");
    const pal = controlerPalette(r["palette"], `palettes[${i}].palette`);
    if (!pal.ok) return pal;
    // Une palette de bibliothèque ne porte aucun verrou : charger une palette ne doit jamais en imposer.
    if (pal.valeur.colors.some((c) => c.locked)) return refus(`palettes[${i}].palette`, "aucune couleur verrouillée dans une palette de démonstration");
    vus.add(r["id"]);
    palettes.push({ id: r["id"], nom: nom.valeur, publieeLe: date as string | null, palette: pal.valeur });
  }
  return { ok: true, valeur: { ...e.valeur, palettes } };
}

// ---------------------------------------------------------------------------------------------------------------------
// Catalogue : chargement en base
// ---------------------------------------------------------------------------------------------------------------------

export interface BilanFichierColorgram { readonly etat: "absent" | "inchange" | "charge"; readonly lignes: number; readonly retirees: number }
export interface BilanCatalogueColorgram { readonly ambiances: BilanFichierColorgram; readonly palettes: BilanFichierColorgram }

const ABSENT: BilanFichierColorgram = { etat: "absent", lignes: 0, retirees: 0 };

export const ligneBilanCatalogueColorgram = (b: BilanCatalogueColorgram): string => {
  const l = (nom: string, f: BilanFichierColorgram) => f.etat === "absent" ? `${nom} absent du dossier livré`
    : f.etat === "inchange" ? `${nom} inchangé (${f.lignes})` : `${nom} chargé (${f.lignes}, ${accord(f.retirees, "retirée")})`;
  return `Catalogue Colorgram : ${l("ambiances", b.ambiances)} ; ${l("palettes de démonstration", b.palettes)}.`;
};

async function archiver(ex: Executeur, chemin: string, contenu: Buffer, empreinte: string) {
  await ex.query(
    `INSERT INTO geodata_fichiers (chemin, role, source_cle, type_media, taille, empreinte, contenu, archive_le, retire_le)
     VALUES ($1, 'colorgram', NULL, 'application/json', $2, $3, $4, now(), NULL)
     ON CONFLICT (chemin) DO UPDATE SET role = 'colorgram', taille = EXCLUDED.taille, empreinte = EXCLUDED.empreinte, contenu = EXCLUDED.contenu, archive_le = now(), retire_le = NULL
      WHERE geodata_fichiers.empreinte <> EXCLUDED.empreinte OR geodata_fichiers.retire_le IS NOT NULL OR geodata_fichiers.role <> 'colorgram'`,
    [chemin, contenu.length, empreinte, contenu],
  );
}

/** Contenus déjà lus et contrôlés (tests) ou lus sur disque ; `null` = fichier absent. */
export interface FichiersCatalogue { readonly ambiances: Buffer | null; readonly palettes: Buffer | null }

export function lireFichiersCatalogue(dossier: string): FichiersCatalogue {
  const lire = (c: string) => (existsSync(join(dossier, c)) ? readFileSync(join(dossier, c)) : null);
  return { ambiances: lire(CHEMIN_AMBIANCES), palettes: lire(CHEMIN_PALETTES_DEMO) };
}

/** Écritures du chargement, dans la transaction de l'appelant ; tout est contrôlé avant la première écriture. */
export async function chargerCatalogueDans(ex: Executeur, fichiers: FichiersCatalogue): Promise<BilanCatalogueColorgram> {
  const json = (b: Buffer, nom: string) => { try { return JSON.parse(b.toString("utf8")) as unknown; } catch { throw new Error(`${nom} : JSON illisible.`); } };
  const amb = fichiers.ambiances ? lireFichierAmbiances(json(fichiers.ambiances, CHEMIN_AMBIANCES)) : null;
  if (amb && !amb.ok) throw new Error(`${CHEMIN_AMBIANCES} : ${amb.champ} — ${amb.detail}.`);
  const pal = fichiers.palettes ? lireFichierPalettesDemo(json(fichiers.palettes, CHEMIN_PALETTES_DEMO)) : null;
  if (pal && !pal.ok) throw new Error(`${CHEMIN_PALETTES_DEMO} : ${pal.champ} — ${pal.detail}.`);
  await ex.query("SELECT pg_advisory_xact_lock(hashtext($1))", [VERROU_CATALOGUE_COLORGRAM]);

  let ambiances = ABSENT;
  if (amb?.ok && fichiers.ambiances) {
    const empreinte = createHash("sha256").update(fichiers.ambiances).digest("hex");
    await archiver(ex, CHEMIN_AMBIANCES, fichiers.ambiances, empreinte);
    const ids = amb.valeur.ambiances.map((a) => a.id);
    const [n] = (await ex.query<{ deja: string; autres: string }>(
      `SELECT count(*) FILTER (WHERE id = ANY($1) AND empreinte = $2 AND retire_le IS NULL) AS deja,
              count(*) FILTER (WHERE NOT (id = ANY($1)) AND retire_le IS NULL) AS autres FROM geodata_colorgram_ambiances`, [ids, empreinte])).rows;
    if (Number(n?.deja) === ids.length && Number(n?.autres) === 0) ambiances = { etat: "inchange", lignes: ids.length, retirees: 0 };
    else {
      for (const [i, a] of amb.valeur.ambiances.entries()) {
        await ex.query(
          `INSERT INTO geodata_colorgram_ambiances (id, teinte, saturation, luminosite, ordre, fichier_chemin, empreinte, charge_le, retire_le)
           VALUES ($1, $2, $3, $4, $5, $6, $7, now(), NULL)
           ON CONFLICT (id) DO UPDATE SET teinte = EXCLUDED.teinte, saturation = EXCLUDED.saturation, luminosite = EXCLUDED.luminosite,
             ordre = EXCLUDED.ordre, fichier_chemin = EXCLUDED.fichier_chemin, empreinte = EXCLUDED.empreinte, charge_le = now(), retire_le = NULL`,
          [a.id, a.hue, a.saturation, a.lightness, i + 1, CHEMIN_AMBIANCES, empreinte]);
      }
      const r = await ex.query("UPDATE geodata_colorgram_ambiances SET retire_le = now() WHERE retire_le IS NULL AND NOT (id = ANY($1))", [ids]);
      ambiances = { etat: "charge", lignes: ids.length, retirees: r.rowCount ?? 0 };
    }
  }

  let palettes = ABSENT;
  if (pal?.ok && fichiers.palettes) {
    const empreinte = createHash("sha256").update(fichiers.palettes).digest("hex");
    await archiver(ex, CHEMIN_PALETTES_DEMO, fichiers.palettes, empreinte);
    const ids = pal.valeur.palettes.map((p) => p.id);
    const [n] = (await ex.query<{ deja: string; autres: string }>(
      `SELECT count(*) FILTER (WHERE id = ANY($1) AND empreinte = $2 AND retire_le IS NULL) AS deja,
              count(*) FILTER (WHERE NOT (id = ANY($1)) AND retire_le IS NULL) AS autres FROM geodata_colorgram_palettes_demo`, [ids, empreinte])).rows;
    if (Number(n?.deja) === ids.length && Number(n?.autres) === 0) palettes = { etat: "inchange", lignes: ids.length, retirees: 0 };
    else {
      for (const [i, p] of pal.valeur.palettes.entries()) {
        await ex.query(
          `INSERT INTO geodata_colorgram_palettes_demo (id, nom, palette, publiee_le, ordre, fichier_chemin, empreinte, charge_le, retire_le)
           VALUES ($1, $2, $3, $4, $5, $6, $7, now(), NULL)
           ON CONFLICT (id) DO UPDATE SET nom = EXCLUDED.nom, palette = EXCLUDED.palette, publiee_le = EXCLUDED.publiee_le,
             ordre = EXCLUDED.ordre, fichier_chemin = EXCLUDED.fichier_chemin, empreinte = EXCLUDED.empreinte, charge_le = now(), retire_le = NULL`,
          [p.id, p.nom, JSON.stringify(p.palette), p.publieeLe, i + 1, CHEMIN_PALETTES_DEMO, empreinte]);
      }
      const r = await ex.query("UPDATE geodata_colorgram_palettes_demo SET retire_le = now() WHERE retire_le IS NULL AND NOT (id = ANY($1))", [ids]);
      palettes = { etat: "charge", lignes: ids.length, retirees: r.rowCount ?? 0 };
    }
  }
  return { ambiances, palettes };
}

/** Chargement complet dans une transaction propre (chaîne d'import). */
export async function chargerCatalogueColorgram(source: SourceConnexions, dossier: string): Promise<BilanCatalogueColorgram> {
  const fichiers = lireFichiersCatalogue(dossier);
  if (!fichiers.ambiances && !fichiers.palettes) return { ambiances: ABSENT, palettes: ABSENT };
  const client = await source.connect();
  try {
    await client.query("BEGIN");
    const bilan = await chargerCatalogueDans(client, fichiers);
    await client.query("COMMIT");
    return bilan;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
