/**
 * « Ouvrir un site… » à l'étape 01 : un site du compte, créé dans la Planche ou GeoData, vient remplir le projet.
 *
 * - La parcelle du site devient un fichier de « Mes parcelles » et passe au modèle par les mêmes règles que l'outil
 *   Parcelle (`acceptParcel`). Un bâtiment déjà dessiné sur d'autres bornes arrête tout : rien n'est écrit.
 * - Les données du site : une nouvelle parcelle les remplace toutes, car les anciennes décrivent un autre terrain ; sinon
 *   seules celles que le site déclare sont reprises. Une valeur absente du site n'efface rien.
 * - Le nord et l'altitude de référence restent dans le site : l'étape 01 n'a pas de champ pour eux.
 * - Le projet suit ce site ; le site suivi avant reste dans la base, comme les parcelles d'avant.
 * - L'état d'avant (données, parcelle, emprise, site suivi) est gardé dans `projets_site_avant` : `revenirAvantOuverture`
 *   le remet tel quel. Une seule marche : la dernière ouverture. Rouvrir le site suivi sans rien changer n'y touche pas.
 * - L'état laissé par l'ouverture est gardé aussi : ce qui a été saisi depuis est nommé avant le retour, et confirmé.
 *
 * Projet et base des sites sont écrits dans une seule transaction, sur une même connexion.
 */
import { createHash, randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PoolClient } from "pg";
import { and, eq, inArray } from "drizzle-orm";
import { DEFAULT_SITE_OBSERVATIONS, etape01DepuisContenu, type MotifUniteParcelle, type SiteObservations, type SiteParcel } from "@parcours/domain-model";
import { commandesParcelleNative, projeterPourAnalyse, TYPE_RESTAURER, type ModeleAtelier } from "@parcours/atelier-model";
import { db, pool } from "../../db/client.js";
import * as schema from "../../db/schema.js";
import { parcels, projectEffectiveAccess, projects, projetsSiteAvant, users } from "../../db/schema.js";
import { chargerModele, creerModeleVide } from "../atelier-modele.js";
import { appliquerCommandesInternes } from "../atelier-validation.js";
import { acceptParcel, parcelSnapshotFromNative, summarize, SUPPORTED_CRS, type NativeParcelDomain, type ParcelSnapshot } from "../parcel-transmission.js";
import { siteObservationsOf } from "../site-context.js";
import { lockProject, type Tx } from "../step-rows.js";
import { delier, lierSeul, lireSite, listerSites, verrouillerCible, type SiteLu } from "./depot.js";

export type SortParcelle = "ajoutee" | "identique" | "absente";
export type RefusOuverture = "rien" | "etat" | "confirmer" | "modifie" | "introuvable" | "revision" | "crs" | "batiment" | "parcelle" | { readonly motif: MotifUniteParcelle };
export interface SiteOuvertDansProjet {
  readonly site: SiteLu;
  readonly parcelle: SortParcelle;
  /** Fichier de « Mes parcelles » que l'outil doit montrer ; `null` quand la parcelle du projet ne change pas. */
  readonly parcelId: string | null;
}

class Refus extends Error {
  constructor(readonly raison: RefusOuverture) {
    super("ouverture refusée");
  }
}

/** Classes d'objets dont la présence veut dire « un bâtiment est dessiné » (même liste que la transmission de l'outil). */
const BATIMENT = new Set(["mur", "piece", "espace", "solide", "poteau", "escalier", "dalle"]);

const memesPoints = (a: readonly (readonly [number, number])[], b: readonly (readonly [number, number])[]) =>
  a.length === b.length && a.every((p, i) => p[0] === b[i]![0] && p[1] === b[i]![1]);

function fichierParcelle(site: SiteLu, p: SiteParcel, recul: NativeParcelDomain["setback"]): ParcelSnapshot {
  return {
    name: site.fiche.nom.slice(0, 80),
    crs: p.crs,
    parcelNumber: p.parcelNumber.slice(0, 40),
    points: p.vertices.map((v, i) => ({ id: (p.vertexIds[i] || `B${i + 1}`).slice(0, 32), x: v[0], y: v[1] })),
    source: "s01",
    provenance: { kind: "file", filename: p.sourceFile || "Site de projet", reference: "Site de projet" },
    dossier: { version: 1, parcel: { officialArea: p.officialArea === null ? "" : String(p.officialArea), sources: [] } },
    frontage: { version: 4, roads: [], customDistances: [] },
    design: {
      commune: p.commune,
      sourceCrs: p.crs,
      sourceUnit: "m",
      confidence: "declared",
      metricConfirmed: false,
      // Le recul est un choix du projet : sa distance est gardée, son contour est recalculé sur les nouvelles bornes.
      ...(recul?.mode === "uniform" ? { setback: { mode: "uniform", value: recul.distance, rule: recul.rule } } : {}),
    },
  };
}

interface Pose { sort: SortParcelle; parcelId: string | null; fichierAjoute: string | null }

const batimentDessine = (etat: ModeleAtelier) => Object.values(etat.objets).some((o) => BATIMENT.has(o.classe));

const ajouterFichier = async (tx: Tx, projet: string, number: number, snapshot: ParcelSnapshot, updatedAt: Date) => {
  const id = randomUUID();
  await tx.insert(parcels).values({ projectId: projet, id, number, name: snapshot.name, crs: snapshot.crs, parcelNumber: snapshot.parcelNumber ?? "", data: snapshot as Record<string, unknown>, revision: 1, updatedAt });
  return id;
};

async function poserParcelle(tx: Tx, projet: string, acteur: string, site: SiteLu, p: SiteParcel, charge: { etat: ModeleAtelier; nativeId: string }): Promise<Pose> {
  const domaines = projeterPourAnalyse(charge.etat, charge.nativeId);
  const actuelle = (domaines.parcel as NativeParcelDomain | null) ?? null;
  if (actuelle && actuelle.crs === p.crs && memesPoints(actuelle.vertices, p.vertices)) return { sort: "identique", parcelId: null, fichierAjoute: null };
  if (batimentDessine(charge.etat)) throw new Refus("batiment");

  const now = new Date();
  const snapshot = fichierParcelle(site, p, actuelle?.setback);
  // Rien de l'ancienne parcelle (contenance, contour du recul, emprise) ne passe à la nouvelle.
  const r = acceptParcel({ snapshot, currentParcel: null, currentFootprint: null, buildingDrawn: false, now: now.toISOString() });
  if (!r.writes.nativeParcel) throw new Refus("parcelle");

  // Le même site rouvert reprend son fichier : « Mes parcelles » ne se remplit pas de copies.
  const fichiers = await tx.select().from(parcels).where(eq(parcels.projectId, projet));
  const fichierDe = (crs: string, vertices: SiteParcel["vertices"]) =>
    fichiers.find((f) => f.crs === crs && memesPoints((f.data as unknown as ParcelSnapshot).points.map((q) => [Number(q.x), Number(q.y)] as const), vertices));
  let numero = fichiers.reduce((m, f) => Math.max(m, f.number), 0);
  // La parcelle remplacée n'a pas toujours de fichier (modèle importé) : il est créé, pour qu'elle reste dans la liste.
  if (actuelle && !fichierDe(actuelle.crs, actuelle.vertices)) await ajouterFichier(tx, projet, ++numero, parcelSnapshotFromNative(actuelle, site.fiche.nom), new Date(now.getTime() - 1000));
  const deja = fichierDe(p.crs, p.vertices);
  if (deja) await tx.update(parcels).set({ updatedAt: now }).where(and(eq(parcels.projectId, projet), eq(parcels.id, deja.id)));
  const id = deja?.id ?? await ajouterFichier(tx, projet, ++numero, snapshot, now);

  await appliquerCommandesInternes(tx, projet, acteur, commandesParcelleNative(r.writes.nativeParcel as unknown as Record<string, unknown>, null, charge.etat), "Site de projet ouvert à l'étape 01");
  await tx.update(projects).set({ parcelsInitialized: true, parcelTransmission: { ...r.transmission, nativeId: charge.nativeId, parcelId: id, parcel: summarize(snapshot) }, updatedAt: now }).where(eq(projects.id, projet));
  return { sort: "ajoutee", parcelId: id, fichierAjoute: deja ? null : id };
}

/** Écriture sans l'ordre des clés : ces valeurs sont relues d'un `jsonb`. */
const forme = (v: unknown): string => JSON.stringify(v, (_c, x: unknown) => x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x) ?? "";

type Donnee = Exclude<keyof SiteObservations, "observedAt">;
const DONNEES = (Object.keys(DEFAULT_SITE_OBSERVATIONS) as (keyof SiteObservations)[]).filter((k): k is Donnee => k !== "observedAt");
const donneesModifiees = (a: SiteObservations, b: SiteObservations) => DONNEES.filter((k) => forme(a[k]) !== forme(b[k]));
const empriseEtParcelle = (charge: { etat: ModeleAtelier } | null) => ({ parcelle: charge?.etat.site.parcelle ?? null, emprise: charge?.etat.site.emprise ?? null });

type Ensuite = (tx: Tx, observations: Record<string, unknown> | null) => Promise<void>;

/** Projet et base des sites sur une même connexion, dans une seule transaction ; un refus annule tout. */
export async function dansLeProjet<T>(acteur: string, projet: string, f: (tx: Tx, client: PoolClient) => Promise<T>): Promise<T | { readonly refus: RefusOuverture }> {
  const client = await pool.connect();
  try {
    return await drizzle(client, { schema }).transaction(async (connexion) => {
      const tx = connexion as unknown as Tx;
      await lockProject(tx, projet);
      await verrouillerCible(acteur, { genre: "projet", cible: projet }, client);
      return f(tx, client);
    });
  } catch (e) {
    if (e instanceof Refus) return { refus: e.raison };
    throw e;
  } finally {
    client.release();
  }
}

/**
 * @param ensuite écrit la suite de l'étape 01 (données du site, propositions Harmonie) dans la même transaction.
 */
export async function ouvrirSiteDansProjet(
  acteur: string, projet: string, demande: { readonly siteId: string; readonly revisionAttendue: number }, ensuite: Ensuite,
): Promise<SiteOuvertDansProjet | { readonly refus: RefusOuverture }> {
  return dansLeProjet(acteur, projet, async (tx, client) => {
    const lien = { genre: "projet", cible: projet } as const;
    const site = await lireSite(acteur, demande.siteId, client);
    if (!site) throw new Refus("introuvable");
    if (site.revision !== demande.revisionAttendue) throw new Refus("revision");
    if (site.qualificationParcelle) throw new Refus({ motif: site.qualificationParcelle.motif });
    if (site.parcelle && !SUPPORTED_CRS.has(site.parcelle.crs)) throw new Refus("crs");

    const [suivi] = await listerSites(acteur, lien, client);
    const [ligne] = await tx.select({ siteObservations: projects.siteObservations, parcelTransmission: projects.parcelTransmission }).from(projects).where(eq(projects.id, projet));
    const charge = (await chargerModele(tx, projet)) ?? (await creerModeleVide(tx, projet, `fadi-${projet}`));
    const pose: Pose = site.parcelle
      ? await poserParcelle(tx, projet, acteur, site, site.parcelle, charge)
      : { sort: "absente", parcelId: null, fichierAjoute: null };
    const observations = etape01DepuisContenu(site, pose.sort === "ajoutee" ? null : siteObservationsOf(ligne!));
    // Double envoi, second onglet, réponse perdue : rien ne change, l'état d'avant gardé par le premier envoi reste.
    if (pose.sort !== "ajoutee" && suivi?.id === site.id && !donneesModifiees(siteObservationsOf(ligne!), observations).length) {
      return { site, parcelle: pose.sort, parcelId: null };
    }
    const avant = {
      observations: ligne!.siteObservations,
      parcelle: charge.etat.site.parcelle,
      emprise: charge.etat.site.emprise,
      transmission: ligne!.parcelTransmission as Record<string, unknown> | null,
      parcelleChangee: pose.sort === "ajoutee",
      fichierAjoute: pose.fichierAjoute,
      siteSuivi: suivi?.id ?? null,
      siteOuvert: site.id,
      apresObservations: observations as unknown as Record<string, unknown>,
      apresParcelle: empriseEtParcelle(pose.sort === "ajoutee" ? (await chargerModele(tx, projet))! : charge),
      ouvertPar: acteur,
      ouvertLe: new Date(),
    };
    await tx.insert(projetsSiteAvant).values({ projectId: projet, ...avant }).onConflictDoUpdate({ target: projetsSiteAvant.projectId, set: avant });

    await ensuite(tx, observations as unknown as Record<string, unknown>);
    await lierSeul(acteur, site.id, lien, client);
    return { site, parcelle: pose.sort, parcelId: pose.parcelId };
  });
}

/** Ce que l'écran sait du retour possible ; rien de la position n'est rendu, seulement une empreinte. */
export interface RetourPossible {
  readonly ouvertLe: string;
  /** Nom affiché du compte qui a ouvert le site ; `null` s'il n'en a pas donné ou s'il est supprimé. */
  readonly ouvertPar: string | null;
  readonly parMoi: boolean;
  /** Ce qui a été saisi depuis l'ouverture et que le retour remplacerait. */
  readonly modifiees: readonly (Donnee | "parcelle")[];
  /** Faux quand un autre compte, qui peut encore modifier le projet, a ouvert le site et que l'étape 01 a changé depuis. */
  readonly permis: boolean;
  /** À renvoyer avec le geste : le serveur refuse si l'étape 01 n'est plus celle qui a été lue. */
  readonly etat: string;
}

type Avant = typeof projetsSiteAvant.$inferSelect;

async function retourDepuis(q: typeof db | Tx, acteur: string, projet: string, avant: Avant): Promise<RetourPossible> {
  const [ligne] = await q.select({ siteObservations: projects.siteObservations }).from(projects).where(eq(projects.id, projet));
  const courant = siteObservationsOf(ligne ?? { siteObservations: null });
  const terrain = empriseEtParcelle(await chargerModele(q, projet));
  const remises = donneesModifiees(courant, siteObservationsOf({ siteObservations: avant.observations }));
  const modifiees: (Donnee | "parcelle")[] = donneesModifiees(courant, siteObservationsOf({ siteObservations: avant.apresObservations })).filter((k) => remises.includes(k));
  if (avant.parcelleChangee && forme(terrain) !== forme(avant.apresParcelle)) modifiees.unshift("parcelle");
  const [auteur] = avant.ouvertPar ? await q.select({ nom: users.displayName }).from(users).where(eq(users.id, avant.ouvertPar)) : [];
  const parMoi = avant.ouvertPar === acteur;
  // Un compte parti du projet, ou devenu lecteur, ne peut plus revenir lui-même : comme un compte supprimé.
  const [peutRevenir] = avant.ouvertPar ? await q.select({ id: projectEffectiveAccess.userId }).from(projectEffectiveAccess)
    .where(and(eq(projectEffectiveAccess.projectId, projet), eq(projectEffectiveAccess.userId, avant.ouvertPar), inArray(projectEffectiveAccess.role, ["proprietaire", "editeur"]))) : [];
  const ouvertLe = avant.ouvertLe.toISOString();
  return {
    ouvertLe,
    ouvertPar: auteur?.nom || null,
    parMoi,
    modifiees,
    // Quand personne d'autre ne peut plus le faire, les saisies faites depuis sont nommées et confirmées par qui revient.
    permis: parMoi || !peutRevenir || modifiees.length === 0,
    etat: createHash("sha256").update(forme([ouvertLe, courant, terrain])).digest("hex").slice(0, 32),
  };
}

/** La dernière ouverture sur laquelle ce compte peut revenir, ou `null`. */
export async function ouvertureRetirable(acteur: string, projet: string): Promise<RetourPossible | null> {
  const [avant] = await db.select().from(projetsSiteAvant).where(eq(projetsSiteAvant.projectId, projet));
  return avant ? retourDepuis(db, acteur, projet, avant) : null;
}

/**
 * « Revenir à l'état d'avant » : données du site, parcelle, emprise et site suivi d'avant la dernière ouverture. Un
 * bâtiment dessiné depuis sur la nouvelle parcelle arrête tout. Le site ouvert reste intact dans la base.
 *
 * Refusé si l'étape 01 n'est plus celle que l'écran a lue, ou si le retour demande une confirmation qui n'a pas été
 * donnée (saisies faites depuis, site ouvert par un autre compte).
 */
export async function revenirAvantOuverture(
  acteur: string, projet: string, demande: { readonly etat: string; readonly confirme: boolean }, ensuite: Ensuite,
): Promise<{ readonly parcelId: string | null; readonly parcelleChangee: boolean } | { readonly refus: RefusOuverture }> {
  return dansLeProjet(acteur, projet, async (tx, client) => {
    const [avant] = await tx.select().from(projetsSiteAvant).where(eq(projetsSiteAvant.projectId, projet));
    if (!avant) throw new Refus("rien");
    const retour = await retourDepuis(tx, acteur, projet, avant);
    if (retour.etat !== demande.etat) throw new Refus("etat");
    if (!retour.permis) throw new Refus("modifie");
    if (!demande.confirme && (!retour.parMoi || retour.modifiees.length)) throw new Refus("confirmer");
    const parcelId = (avant.transmission?.["parcelId"] as string | undefined) ?? null;
    if (avant.parcelleChangee) {
      const charge = await chargerModele(tx, projet);
      if (!charge || batimentDessine(charge.etat)) throw new Refus("batiment");
      const site = { ...charge.etat.site, parcelle: avant.parcelle, emprise: avant.emprise } as ModeleAtelier["site"];
      await appliquerCommandesInternes(tx, projet, acteur, [{ type: TYPE_RESTAURER, params: { diff: { avant: {}, crees: {}, site } } }], "Retour à l'état d'avant l'ouverture d'un site");
      await tx.update(projects).set({ parcelTransmission: avant.transmission }).where(eq(projects.id, projet));
      // Le fichier créé par l'ouverture repart avec elle, sauf s'il a été modifié depuis ; l'ancien redevient le premier.
      if (avant.fichierAjoute) await tx.delete(parcels).where(and(eq(parcels.projectId, projet), eq(parcels.id, avant.fichierAjoute), eq(parcels.revision, 1)));
      if (parcelId) await tx.update(parcels).set({ updatedAt: new Date() }).where(and(eq(parcels.projectId, projet), eq(parcels.id, parcelId)));
    }
    await ensuite(tx, avant.observations);
    // Qui que ce soit qui revienne, le compte qui avait ouvert le site ne le suit plus : il retrouve celui d'avant. S'il en
    // suit déjà un autre, son choix reste.
    if (avant.ouvertPar) {
      const lien = { genre: "projet", cible: projet } as const;
      await verrouillerCible(avant.ouvertPar, lien, client);
      const [suivi] = await listerSites(avant.ouvertPar, lien, client);
      if (suivi?.id === avant.siteOuvert) {
        if (avant.siteSuivi && await lireSite(avant.ouvertPar, avant.siteSuivi, client)) await lierSeul(avant.ouvertPar, avant.siteSuivi, lien, client);
        else await delier(avant.ouvertPar, lien, client);
      }
    }
    await tx.delete(projetsSiteAvant).where(eq(projetsSiteAvant.projectId, projet));
    return { parcelId, parcelleChangee: avant.parcelleChangee };
  });
}
