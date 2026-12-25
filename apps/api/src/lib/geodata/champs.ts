/**
 * Source universelle, lot SU-6b (#687) : champs environnementaux versionnés et récits analytiques — contrôles serveur
 * et chargement en base.
 *
 * Contrôles (purs, sans base) : toute couche et tout récit reçus sont **reconstruits** champ par champ (aucun champ
 * inconnu rangé ni renvoyé), puis jugés par le modèle pur (`validerCoucheChamp`, `evaluerRecit`). Le niveau E0–E3 est
 * déduit (`niveauScientifique`), jamais lu dans le fichier. Tailles bornées.
 *
 * Chargement (D-GD-29, interface ≠ base) : les champs et récits sont des DONNÉES livrées dans `champs/*.json` du dossier
 * des sources, archivées telles quelles (`geodata_fichiers`, rôle `champ`) puis chargées dans `geodata_champs` et
 * `geodata_recits` par la chaîne d'import. Une révision chargée est immuable : le même identifiant × révision avec un
 * autre contenu est refusé. Une couche dont une entrée ne cite pas une version publiée, publique, non synthétique, aux
 * droits « consultation », « calcul » et « commercial » autorisés, de source qualifiée (non provisoire), est refusée (décision SU-6b) et dite dans le bilan.
 * Une couche peut aussi être **décrite par sa source** (`couchesDeVersion`, E57) : ses valeurs sont alors lues dans le
 * fichier archivé de la version publiée (`champs-version.ts`), jamais recopiées dans le dépôt.
 * Un fichier invalide ne charge rien. Ce module n'ouvre aucun pool (BD-8.2).
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import {
  lireDroits, niveauScientifique, validerCoucheChamp, verifierUsage,
  type ChampRegulier, type CoucheChamp, type EtapeRecit, type NiveauScientifique, type RecitAnalytique,
  type ReferenceRecit, type ResultatAnalytique, accord } from "@parcours/geodata-model";
import type { Executeur, SourceConnexions } from "./archive-fichiers.js";
import { coucheDepuisVersion, lireDescriptionCouche, referenceVersion, versionPubliee, type DescriptionCouche } from "./champs-version.js";

export const DOSSIER_CHAMPS = "champs";
export const SCHEMA_CHAMPS = "fadi.geodata.champs/1";
export const VERROU_CHAMPS = "geodata_champs";
/** Valeurs d'une couche, tous pas et composantes confondus. */
export const CHAMP_VALEURS_MAX = 1_500_000;
export const CHAMP_PAS_MAX = 500;
export const FICHIER_CHAMPS_OCTETS_MAX = 50_000_000;
export const RECIT_ETAPES_MAX = 100;
export const ID_CHAMP = /^[A-Za-z0-9_.:-]{1,100}$/;
/** Usages exigés de chaque version citée par une couche. */
export const USAGES_EXIGES_CHAMP = ["consultation", "calcul", "commercial"] as const;

export type Controle<T> = { ok: true; valeur: T } | { ok: false; champ: string; detail: string };
const refus = (champ: string, detail: string): Controle<never> => ({ ok: false, champ, detail });
const objet = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const texte = (x: unknown, max = 300): x is string => typeof x === "string" && x.trim().length > 0 && x.length <= max;
const nombre = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

// ---------------------------------------------------------------------------------------------------------------------
// Reconstruction
// ---------------------------------------------------------------------------------------------------------------------

const NATURES = ["observed", "official", "estimated", "modelled", "scenario", "derived"] as const;

function lireResultat(x: unknown, champ: string): Controle<ResultatAnalytique> {
  if (!objet(x)) return refus(champ, "objet attendu");
  const { id, revision, unit, nature, value, inputs, methodologyRef, qualityReportId } = x;
  if (!texte(id, 100) || !texte(revision, 100) || !texte(unit, 40)) return refus(champ, "id, revision et unit attendus");
  if (typeof nature !== "string" || !NATURES.some((n) => n === nature)) return refus(`${champ}.nature`, `une de : ${NATURES.join(", ")}`);
  if (value !== null && !nombre(value)) return refus(`${champ}.value`, "nombre ou null");
  if (!texte(methodologyRef) || !texte(qualityReportId)) return refus(champ, "methodologyRef et qualityReportId attendus");
  if (!Array.isArray(inputs) || !inputs.length || inputs.length > 50) return refus(`${champ}.inputs`, "liste de 1 à 50 entrées");
  const entrees = [];
  for (const [i, e] of inputs.entries()) {
    if (!objet(e) || !texte(e["datasetId"], 100) || !texte(e["versionId"], 100) || !texte(e["artifactId"]) || !Array.isArray(e["rightsDecisionIds"])
      || !e["rightsDecisionIds"].length || !e["rightsDecisionIds"].every((d) => texte(d, 100))) return refus(`${champ}.inputs[${i}]`, "datasetId, versionId, artifactId et rightsDecisionIds attendus");
    entrees.push({ datasetId: e["datasetId"], versionId: e["versionId"], artifactId: e["artifactId"], rightsDecisionIds: [...(e["rightsDecisionIds"] as string[])] });
  }
  return { ok: true, valeur: { id, revision, unit, nature: nature as ResultatAnalytique["nature"], value: value as number | null, inputs: entrees, methodologyRef, qualityReportId } };
}

function lireGrille(x: unknown, champ: string): Controle<ChampRegulier> {
  if (!objet(x)) return refus(champ, "objet attendu");
  const { width, height, x0, y0, dx, dy, values, mask } = x;
  if (![width, height, x0, y0, dx, dy].every(nombre)) return refus(champ, "width, height, x0, y0, dx, dy numériques");
  if (!Array.isArray(values) || !values.every((v) => v === null || nombre(v))) return refus(`${champ}.values`, "nombres ou null (jamais zéro à la place d'une lacune)");
  if (mask !== undefined && (!Array.isArray(mask) || !mask.every((m) => typeof m === "boolean"))) return refus(`${champ}.mask`, "booléens");
  return { ok: true, valeur: { width: width as number, height: height as number, x0: x0 as number, y0: y0 as number, dx: dx as number, dy: dy as number, values: [...values] as (number | null)[], ...(mask ? { mask: [...(mask as boolean[])] } : {}) } };
}

/** Couche reçue → couche reconstruite et jugée recevable par le modèle (sinon motifs). */
export function lireCoucheChamp(x: unknown, champ = "couche"): Controle<CoucheChamp> {
  if (!objet(x)) return refus(champ, "objet attendu");
  if (!texte(x["id"], 100) || !ID_CHAMP.test(x["id"]) || !texte(x["revision"], 100) || !ID_CHAMP.test(x["revision"])) return refus(`${champ}.id`, "id et revision : lettres, chiffres, _ . : - (100 au plus)");
  const repere = x["repere"];
  if (!objet(repere) || !texte(repere["crs"], 40) || repere["axes"] !== "x-est_y-nord") return refus(`${champ}.repere`, "crs et axes « x-est_y-nord » attendus");
  const resultat = lireResultat(x["resultat"], `${champ}.resultat`);
  if (!resultat.ok) return resultat;
  const pas = x["pas"];
  if (!Array.isArray(pas) || !pas.length || pas.length > CHAMP_PAS_MAX) return refus(`${champ}.pas`, `liste de 1 à ${CHAMP_PAS_MAX} pas`);
  if (x["grandeur"] !== undefined && !texte(x["grandeur"], 200)) return refus(`${champ}.grandeur`, "texte de 200 caractères au plus");
  const base = { id: x["id"], revision: x["revision"], ...(texte(x["grandeur"], 200) ? { grandeur: x["grandeur"] } : {}), repere: { crs: repere["crs"], axes: "x-est_y-nord" as const }, resultat: resultat.valeur };
  let valeurs = 0;
  let couche: CoucheChamp;
  if (x["sorte"] === "scalaire") {
    if (!texte(x["unite"], 40)) return refus(`${champ}.unite`, "unité attendue");
    const lus = [];
    for (const [i, p] of pas.entries()) {
      if (!objet(p) || typeof p["instant"] !== "string") return refus(`${champ}.pas[${i}]`, "instant et grille attendus");
      const g = lireGrille(p["grille"], `${champ}.pas[${i}].grille`);
      if (!g.ok) return g;
      valeurs += g.valeur.values.length;
      const periode = p["periode"];
      if (periode !== undefined && (!objet(periode) || !texte(periode["debut"], 10) || !texte(periode["fin"], 10))) return refus(`${champ}.pas[${i}].periode`, "debut et fin AAAA-MM-JJ attendus");
      lus.push({ instant: p["instant"], grille: g.valeur, ...(objet(periode) ? { periode: { debut: periode["debut"] as string, fin: periode["fin"] as string } } : {}) });
    }
    couche = { ...base, sorte: "scalaire", unite: x["unite"], pas: lus };
  } else if (x["sorte"] === "vectoriel") {
    if (x["unite"] !== "m/s" || x["cadre"] !== "east_north") return refus(`${champ}.unite`, "« m/s » et cadre « east_north » attendus");
    const lus = [];
    for (const [i, p] of pas.entries()) {
      if (!objet(p) || typeof p["instant"] !== "string") return refus(`${champ}.pas[${i}]`, "instant, u et v attendus");
      const u = lireGrille(p["u"], `${champ}.pas[${i}].u`);
      if (!u.ok) return u;
      const v = lireGrille(p["v"], `${champ}.pas[${i}].v`);
      if (!v.ok) return v;
      valeurs += u.valeur.values.length + v.valeur.values.length;
      lus.push({ instant: p["instant"], u: u.valeur, v: v.valeur });
    }
    couche = { ...base, sorte: "vectoriel", unite: "m/s", cadre: "east_north", pas: lus };
  } else return refus(`${champ}.sorte`, "« scalaire » ou « vectoriel »");
  if (valeurs > CHAMP_VALEURS_MAX) return refus(`${champ}.pas`, `${CHAMP_VALEURS_MAX} valeurs au plus par couche`);
  const motifs = validerCoucheChamp(couche);
  if (motifs.length) return refus(champ, `couche non recevable : ${motifs.join(", ")}`);
  return { ok: true, valeur: couche };
}

function lireEtape(x: unknown, champ: string): Controle<EtapeRecit> {
  if (!objet(x) || !texte(x["id"], 100) || !texte(x["titre"], 200) || typeof x["texte"] !== "string" || x["texte"].length > 5000) return refus(champ, "id, titre et texte (5 000 caractères au plus) attendus");
  if (!Array.isArray(x["references"]) || x["references"].length > 20) return refus(`${champ}.references`, "liste de 20 références au plus");
  const references: ReferenceRecit[] = [];
  for (const [i, r] of x["references"].entries()) {
    if (!objet(r) || (r["sorte"] !== "champ" && r["sorte"] !== "resultat") || !texte(r["id"], 100) || !texte(r["revision"], 100)) return refus(`${champ}.references[${i}]`, "sorte, id et revision attendus");
    references.push({ sorte: r["sorte"], id: r["id"], revision: r["revision"] });
  }
  const etape: { -readonly [K in keyof EtapeRecit]: EtapeRecit[K] } = { id: x["id"], titre: x["titre"], texte: x["texte"], references };
  if (x["instant"] !== undefined) { if (typeof x["instant"] !== "string") return refus(`${champ}.instant`, "instant ISO 8601"); etape.instant = x["instant"]; }
  if (x["vue"] !== undefined) {
    const v = x["vue"];
    if (!objet(v) || !Array.isArray(v["centre"]) || v["centre"].length !== 2 || !v["centre"].every(nombre) || !nombre(v["zoom"])
      || (v["inclinaison"] !== undefined && !nombre(v["inclinaison"])) || (v["cap"] !== undefined && !nombre(v["cap"]))) return refus(`${champ}.vue`, "centre [lon, lat], zoom, inclinaison et cap numériques");
    etape.vue = { centre: [v["centre"][0] as number, v["centre"][1] as number], zoom: v["zoom"], ...(v["inclinaison"] !== undefined ? { inclinaison: v["inclinaison"] as number } : {}), ...(v["cap"] !== undefined ? { cap: v["cap"] as number } : {}) };
  }
  return { ok: true, valeur: etape };
}

export function lireRecit(x: unknown, champ = "recit"): Controle<RecitAnalytique> {
  if (!objet(x) || !texte(x["id"], 100) || !ID_CHAMP.test(x["id"]) || !texte(x["revision"], 100) || !ID_CHAMP.test(x["revision"]) || !texte(x["titre"], 200)) return refus(champ, "id, revision et titre attendus");
  if (!Array.isArray(x["etapes"]) || !x["etapes"].length || x["etapes"].length > RECIT_ETAPES_MAX) return refus(`${champ}.etapes`, `liste de 1 à ${RECIT_ETAPES_MAX} étapes`);
  const etapes: EtapeRecit[] = [];
  for (const [i, e] of x["etapes"].entries()) {
    const r = lireEtape(e, `${champ}.etapes[${i}]`);
    if (!r.ok) return r;
    etapes.push(r.valeur);
  }
  return { ok: true, valeur: { id: x["id"], revision: x["revision"], titre: x["titre"], etapes } };
}

export interface FichierChamps { readonly version: string; readonly couches: readonly CoucheChamp[]; readonly couchesDeVersion: readonly DescriptionCouche[]; readonly recits: readonly RecitAnalytique[] }

/** Fichier `champs/*.json` : en-tête, couches et récits reconstruits ; identifiants uniques dans le fichier. */
export function lireFichierChamps(x: unknown): Controle<FichierChamps> {
  if (!objet(x)) return refus("fichier", "objet attendu");
  if (x["schema"] !== SCHEMA_CHAMPS) return refus("schema", `« ${SCHEMA_CHAMPS} » attendu`);
  if (!texte(x["version"], 40)) return refus("version", "texte de 1 à 40 caractères");
  const couchesBrutes = x["couches"] ?? [];
  const recitsBruts = x["recits"] ?? [];
  const decritesBrutes = x["couchesDeVersion"] ?? [];
  if (!Array.isArray(couchesBrutes) || !Array.isArray(recitsBruts) || !Array.isArray(decritesBrutes)) return refus("fichier", "couches, couchesDeVersion et recits : listes");
  const couches: CoucheChamp[] = [];
  for (const [i, c] of couchesBrutes.entries()) {
    const r = lireCoucheChamp(c, `couches[${i}]`);
    if (!r.ok) return r;
    if (couches.some((d) => d.id === r.valeur.id)) return refus(`couches[${i}].id`, "identifiant en double");
    couches.push(r.valeur);
  }
  const couchesDeVersion: DescriptionCouche[] = [];
  for (const [i, c] of decritesBrutes.entries()) {
    const r = lireDescriptionCouche(c, `couchesDeVersion[${i}]`);
    if (!r.ok) return r;
    if ([...couches, ...couchesDeVersion].some((d) => d.id === r.valeur.id)) return refus(`couchesDeVersion[${i}].id`, "identifiant en double");
    couchesDeVersion.push(r.valeur);
  }
  const recits: RecitAnalytique[] = [];
  for (const [i, c] of recitsBruts.entries()) {
    const r = lireRecit(c, `recits[${i}]`);
    if (!r.ok) return r;
    if (recits.some((d) => d.id === r.valeur.id)) return refus(`recits[${i}].id`, "identifiant en double");
    recits.push(r.valeur);
  }
  return { ok: true, valeur: { version: x["version"], couches, couchesDeVersion, recits } };
}

/** Empreinte du contenu reconstruit (immutabilité d'une révision, indépendante de la mise en forme du fichier). */
export const empreinteContenu = (x: unknown): string => createHash("sha256").update(JSON.stringify(x)).digest("hex");

export const instantsDe = (c: CoucheChamp): string[] => c.pas.map((p) => p.instant);
export const niveauDeCouche = (c: CoucheChamp): NiveauScientifique => niveauScientifique(c.resultat);

// ---------------------------------------------------------------------------------------------------------------------
// Qualification des entrées
// ---------------------------------------------------------------------------------------------------------------------

export interface VersionCitee { readonly id: string; readonly sourceId: string; readonly etat: string; readonly qualification: string; readonly public: boolean; readonly synthetique: boolean; readonly droits: unknown }

/** Motifs de refus d'une couche au vu des versions citées (vide = qualifiée). */
export function motifsQualification(c: { readonly resultat: Pick<ResultatAnalytique, "inputs"> }, versions: ReadonlyMap<string, VersionCitee>): string[] {
  const motifs: string[] = [];
  for (const e of c.resultat.inputs) {
    const v = versions.get(e.versionId);
    if (!v) { motifs.push(`${e.versionId} : version inconnue`); continue; }
    if (v.sourceId !== e.datasetId) motifs.push(`${e.versionId} : n'appartient pas à ${e.datasetId}`);
    if (v.etat !== "publiee") motifs.push(`${e.versionId} : version non publiée`);
    if (!v.public) motifs.push(`${e.versionId} : version privée`);
    if (v.synthetique) motifs.push(`${e.versionId} : version synthétique`);
    if (v.qualification !== "qualifiee") motifs.push(`${e.versionId} : source non qualifiée (${v.qualification})`);
    const droits = lireDroits(v.droits);
    for (const u of USAGES_EXIGES_CHAMP) { const d = verifierUsage(droits, u); if (!d.ok) motifs.push(`${e.versionId} : ${d.motif}`); }
  }
  return motifs;
}

/** État actuel des versions citées par des couches (lu une fois). Sert au chargement ET à chaque lecture. */
export async function versionsCitees(ex: Executeur, couches: readonly { readonly resultat: Pick<ResultatAnalytique, "inputs"> }[]): Promise<Map<string, VersionCitee>> {
  const ids = [...new Set(couches.flatMap((c) => c.resultat.inputs.map((e) => e.versionId)))];
  const versions = new Map<string, VersionCitee>();
  if (!ids.length) return versions;
  const r = await ex.query<{ id: string; source_id: string; etat: string; qualification: string; espace_id: string | null; synthetique: boolean; droits: unknown }>(
    "SELECT id, source_id, etat, qualification, espace_id, synthetique, droits FROM geodata_versions WHERE id = ANY($1)", [ids]);
  for (const v of r.rows) versions.set(v.id, { id: v.id, sourceId: v.source_id, etat: v.etat, qualification: v.qualification, public: v.espace_id === null, synthetique: v.synthetique, droits: v.droits });
  return versions;
}

// ---------------------------------------------------------------------------------------------------------------------
// Chargement
// ---------------------------------------------------------------------------------------------------------------------

export interface FichierChampsLivre { readonly chemin: string; readonly contenu: Buffer }
export interface BilanChamps {
  readonly fichiers: number;
  readonly couches: { readonly chargees: number; readonly inchangees: number; readonly retirees: number; readonly refusees: readonly { readonly id: string; readonly motifs: readonly string[] }[] };
  readonly recits: { readonly charges: number; readonly inchanges: number; readonly retires: number };
}

export function lireFichiersChamps(dossier: string): FichierChampsLivre[] {
  const d = join(dossier, DOSSIER_CHAMPS);
  if (!existsSync(d)) return [];
  return readdirSync(d).filter((n) => n.endsWith(".json")).sort().map((n) => ({ chemin: `${DOSSIER_CHAMPS}/${n}`, contenu: readFileSync(join(d, n)) }));
}

export const ligneBilanChamps = (b: BilanChamps): string =>
  `Champs (SU-6b) : ${accord(b.fichiers, "fichier")} ; couches ${accord(b.couches.chargees, "chargée")}, ${accord(b.couches.inchangees, "inchangée")}, ${accord(b.couches.retirees, "retirée")}, `
  + `${accord(b.couches.refusees.length, "refusée")}${b.couches.refusees.length ? ` (${b.couches.refusees.map((r) => `${r.id} — ${r.motifs.join(" ; ")}`).join(" | ")})` : ""} ; `
  + `récits ${accord(b.recits.charges, "chargé")}, ${accord(b.recits.inchanges, "inchangé")}, ${accord(b.recits.retires, "retiré")}.`;

async function archiver(ex: Executeur, chemin: string, contenu: Buffer) {
  const empreinte = createHash("sha256").update(contenu).digest("hex");
  await ex.query(
    `INSERT INTO geodata_fichiers (chemin, role, source_cle, type_media, taille, empreinte, contenu, archive_le, retire_le)
     VALUES ($1, 'champ', NULL, 'application/json', $2, $3, $4, now(), NULL)
     ON CONFLICT (chemin) DO UPDATE SET role = 'champ', taille = EXCLUDED.taille, empreinte = EXCLUDED.empreinte, contenu = EXCLUDED.contenu, archive_le = now(), retire_le = NULL
      WHERE geodata_fichiers.empreinte <> EXCLUDED.empreinte OR geodata_fichiers.retire_le IS NOT NULL OR geodata_fichiers.role <> 'champ'`,
    [chemin, contenu.length, empreinte, contenu],
  );
}

/** Écritures du chargement, dans la transaction de l'appelant ; tous les fichiers sont contrôlés avant la première écriture. */
export async function chargerChampsDans(ex: Executeur, fichiers: readonly FichierChampsLivre[]): Promise<BilanChamps> {
  const lus: { chemin: string; contenu: Buffer; valeur: FichierChamps }[] = [];
  for (const f of fichiers) {
    if (f.contenu.length > FICHIER_CHAMPS_OCTETS_MAX) throw new Error(`${f.chemin} : plus de ${FICHIER_CHAMPS_OCTETS_MAX} octets.`);
    let json: unknown;
    try { json = JSON.parse(f.contenu.toString("utf8")); } catch { throw new Error(`${f.chemin} : JSON illisible.`); }
    const r = lireFichierChamps(json);
    if (!r.ok) throw new Error(`${f.chemin} : ${r.champ} — ${r.detail}.`);
    lus.push({ chemin: f.chemin, contenu: f.contenu, valeur: r.valeur });
  }
  const tous = lus.flatMap((l) => [...l.valeur.couches, ...l.valeur.couchesDeVersion].map((c) => c.id));
  const recitsTous = lus.flatMap((l) => l.valeur.recits.map((r) => r.id));
  const double = [tous, recitsTous].map((ids) => ids.find((id, i) => ids.indexOf(id) !== i)).find((x) => x !== undefined);
  if (double) throw new Error(`champs : identifiant « ${double} » livré deux fois.`);
  await ex.query("SELECT pg_advisory_xact_lock(hashtext($1))", [VERROU_CHAMPS]);

  // Fichiers archivés d'abord : une couche et un récit pointent vers eux.
  for (const l of lus) await archiver(ex, l.chemin, l.contenu);
  // Couches décrites par leur source : la version publiée du moment, ses valeurs lues seulement si la révision est nouvelle.
  const aCharger: { id: string; revision: string; resultat: ResultatAnalytique; chemin: string; lire(): Promise<CoucheChamp>; figee: boolean }[] = [];
  const refusees: { id: string; motifs: string[] }[] = [];
  for (const l of lus) {
    for (const c of l.valeur.couches) aCharger.push({ id: c.id, revision: c.revision, resultat: c.resultat, chemin: l.chemin, lire: async () => c, figee: false });
    for (const d of l.valeur.couchesDeVersion) {
      const v = await versionPubliee(ex, d.sourceCle);
      if (!v) { refusees.push({ id: d.id, motifs: [`${d.sourceCle} : aucune version publiée`] }); continue; }
      const ref = referenceVersion(d, v);
      aCharger.push({ id: d.id, revision: ref.revision, resultat: ref, chemin: l.chemin, figee: true, lire: async () => {
        const lue = lireCoucheChamp(await coucheDepuisVersion(ex, d, v), d.id);
        if (!lue.ok) throw new Error(`${lue.champ} — ${lue.detail}`);
        return lue.valeur;
      } });
    }
  }
  const versions = await versionsCitees(ex, aCharger);

  let chargees = 0, inchangees = 0, charges = 0, inchanges = 0;
  const retenues: string[] = [];
  const retenusRecits: string[] = [];
  for (const c of aCharger) {
    const motifs = motifsQualification(c, versions);
    if (motifs.length) { refusees.push({ id: c.id, motifs }); continue; }
    const existante = (await ex.query<{ empreinte: string; retire_le: string | null }>("SELECT empreinte, retire_le FROM geodata_champs WHERE id = $1 AND revision = $2", [c.id, c.revision])).rows[0];
    // Révision tirée de la version et de la description (`figee`) : la même révision a, par construction, le même contenu.
    if (existante && existante.retire_le === null && c.figee) { retenues.push(`${c.id}|${c.revision}`); inchangees++; continue; }
    let couche: CoucheChamp;
    try { couche = await c.lire(); } catch (e) { refusees.push({ id: c.id, motifs: [e instanceof Error ? e.message : String(e)] }); continue; }
    const empreinte = empreinteContenu(couche);
    if (existante && existante.empreinte !== empreinte) throw new Error(`${c.chemin} : couche ${c.id} révision ${c.revision} déjà chargée avec un autre contenu (révision immuable).`);
    retenues.push(`${c.id}|${c.revision}`);
    if (existante && existante.retire_le === null) { inchangees++; continue; }
    await ex.query("UPDATE geodata_champs SET retire_le = now() WHERE id = $1 AND revision <> $2 AND retire_le IS NULL", [c.id, c.revision]);
    await ex.query(
      `INSERT INTO geodata_champs (id, revision, sorte, unite, crs, niveau, instants, couche, fichier_chemin, empreinte, charge_le, retire_le)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now(), NULL)
       ON CONFLICT (id, revision) DO UPDATE SET retire_le = NULL, fichier_chemin = EXCLUDED.fichier_chemin, charge_le = now()`,
      [c.id, c.revision, couche.sorte, couche.unite, couche.repere.crs, niveauDeCouche(couche), instantsDe(couche), JSON.stringify(couche), c.chemin, empreinte]);
    chargees++;
  }
  for (const l of lus) {
    for (const r of l.valeur.recits) {
      const empreinte = empreinteContenu(r);
      const existant = (await ex.query<{ empreinte: string; retire_le: string | null }>("SELECT empreinte, retire_le FROM geodata_recits WHERE id = $1 AND revision = $2", [r.id, r.revision])).rows[0];
      if (existant && existant.empreinte !== empreinte) throw new Error(`${l.chemin} : récit ${r.id} révision ${r.revision} déjà chargé avec un autre contenu (révision immuable).`);
      retenusRecits.push(`${r.id}|${r.revision}`);
      if (existant && existant.retire_le === null) { inchanges++; continue; }
      await ex.query("UPDATE geodata_recits SET retire_le = now() WHERE id = $1 AND revision <> $2 AND retire_le IS NULL", [r.id, r.revision]);
      await ex.query(
        `INSERT INTO geodata_recits (id, revision, titre, recit, fichier_chemin, empreinte, charge_le, retire_le)
         VALUES ($1, $2, $3, $4, $5, $6, now(), NULL)
         ON CONFLICT (id, revision) DO UPDATE SET retire_le = NULL, fichier_chemin = EXCLUDED.fichier_chemin, charge_le = now()`,
        [r.id, r.revision, r.titre, JSON.stringify(r), l.chemin, empreinte]);
      charges++;
    }
  }
  // Ce qui n'est plus livré (ou refusé) est marqué retiré, jamais effacé.
  const retirees = (await ex.query("UPDATE geodata_champs SET retire_le = now() WHERE retire_le IS NULL AND NOT ((id || '|' || revision) = ANY($1))", [retenues])).rowCount ?? 0;
  const retires = (await ex.query("UPDATE geodata_recits SET retire_le = now() WHERE retire_le IS NULL AND NOT ((id || '|' || revision) = ANY($1))", [retenusRecits])).rowCount ?? 0;
  return { fichiers: lus.length, couches: { chargees, inchangees, retirees, refusees }, recits: { charges, inchanges, retires } };
}

/** Chargement complet dans une transaction propre (chaîne d'import). Aucun fichier livré : rien n'est touché. */
export async function chargerChamps(source: SourceConnexions, dossier: string): Promise<BilanChamps | null> {
  const fichiers = lireFichiersChamps(dossier);
  if (!fichiers.length) return null;
  const client = await source.connect();
  try {
    await client.query("BEGIN");
    const bilan = await chargerChampsDans(client, fichiers);
    await client.query("COMMIT");
    return bilan;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally {
    client.release();
  }
}
