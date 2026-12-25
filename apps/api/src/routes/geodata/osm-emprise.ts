/**
 * GEO-OSM · Contexte OpenStreetMap lu à l'emprise (voirie, bâti voisin, végétation et eau).
 *
 * `GET /osm/:couche/mailles?bbox=ouest,sud,est,nord&mode=vue|bloc` lit le bloc de 3 × 3 mailles (0,03°) aligné sur la
 * grille qui contient le centre de la vue : cache de l'espace d'abord, puis le fournisseur Overpass réglé pour les mailles manquantes
 * (`lib/geodata/osm-emprise.ts`). Site privé actif : seul `mode=bloc` (geste explicite « Lire par emprise anonymisée »)
 * peut faire sortir une requête, et seulement le bloc entier ; sinon seul le cache de l'espace est servi. Le cache est
 * tenu par espace : une maille lue par un autre espace est, ici, exactement une maille jamais lue. Rend l'état de chaque maille
 * (lue, en cache, non évaluée et son motif), les objets des mailles lues (GeoJSON, propriétés déclarées), l'attribution et
 * le budget du jour. Aucune donnée de compte ni de site n'est transmise au fournisseur.
 *
 * Qualification (règle du 22.12.2026) : la fiche de connecteur `osm-contexte-emprise` (relue en PR) qualifie la source ;
 * elle est lue à chaque appel. Sans fiche valide couvrant l'usage, aucune requête ne part, la couche n'est pas annoncée
 * au catalogue et `objets-emprise` ne sert rien. Avec elle, les couches lues sont annoncées au catalogue
 * (`entreesCatalogueOsm`) pour que la route `objets-emprise` de la Planche (F09.9) les lise depuis le cache
 * (`objetsEmpriseOsm`), avec la référence de l'empreinte de la fiche de chaque maille.
 */
import { Router, type Response } from "express";
import { z } from "zod";
import {
  blocAnonymise, motifFicheConnecteur, USAGES_OSM_LECTURE, type LectureFicheConnecteur, COUCHES_OSM, COUCHES_OSM_EMPRISE, empriseValide, entreeCatalogueOsm,
  MAILLES_MAX_EMPRISE_OSM, maillesDeEmprise, objetsDansEmprise, reponseObjetsEmpriseOsm, type CoucheOsm, type EmpriseOsm, type FiltreClasse,
} from "@parcours/geodata-model";
import { erreur, espacePersonnel } from "../../lib/geodata/acces.js";
import { sitePriveActifCourant } from "../../lib/geodata/confidentialite.js";
import { ficheOsm, fournisseurOsm, lireMaillesOsm, type StockageOsm } from "../../lib/geodata/osm-emprise.js";
import { maillesLues, stockagePg } from "../../lib/geodata/osm-emprise-pg.js";

export const osmEmpriseRouter = Router();

const bboxSchema = z.string().max(120).transform((s) => s.split(",").map((v) => (v.trim() === "" ? Number.NaN : Number(v))));
const demande = z.strictObject({ bbox: bboxSchema, mode: z.enum(["vue", "bloc"]).default("vue") });

const DEBUT_JOUR = (t: Date) => new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()));

osmEmpriseRouter.get("/osm/:couche/mailles", async (req, res) => {
  const couche = COUCHES_OSM.find((c) => c === req.params["couche"]);
  const d = demande.safeParse(req.query);
  const vue = d.success ? empriseValide(d.data.bbox) : null;
  if (!couche || !d.success || !vue) return erreur(res, 400, "invalid_input", "Couche (voirie, bati, vegetation ou eau) et emprise (ouest,sud,est,nord en WGS 84) attendues.", { champs: ["couche", "bbox"] });
  const bloc = blocAnonymise(vue);
  // Cache par espace : rien de ce qu'un autre espace a lu n'est servi ni signalé ici.
  const stockage = stockagePg((await espacePersonnel(req.user!.id)).id);
  const fiche = ficheOsm();
  const reglage = fournisseurOsm(process.env, fiche);
  const fournisseur = reglage.etat === "configure" ? reglage.fournisseur : null;
  const { etats, lues } = await lireMaillesOsm(couche, bloc.mailles, {
    mode: d.data.mode, sitePriveActif: sitePriveActifCourant(), fiche, stockage, fournisseur,
    ...(reglage.etat === "refuse" ? { refusFournisseur: reglage.motif } : {}),
  });
  const objets = objetsDansEmprise(lues, bloc.emprise);
  // Compteur affiché : les requêtes de l'espace seul ; le quota du fournisseur (tous espaces) n'est dit que lorsqu'il
  // est atteint, par le motif des mailles concernées.
  const faites = await stockage.requetesEspaceDepuis(DEBUT_JOUR(new Date()));
  // État lu pour cet appel (budget, mailles, fiche) : jamais mis en cache par le navigateur ni un intermédiaire.
  res.set("Cache-Control", "no-store");
  res.json({
    couche, coucheId: COUCHES_OSM_EMPRISE[couche].id, bloc: bloc.emprise, mailles: etats,
    sitePriveActif: sitePriveActifCourant(), fournisseurConfigure: fournisseur !== null,
    fournisseur: reglage.etat === "refuse" ? { etat: "refuse", motif: reglage.motif } : { etat: reglage.etat, motif: null },
    budget: { faites, parJour: fournisseur?.budgetJour ?? null },
    fiche: etatFiche(fiche),
    attribution: fiche.etat === "valide" ? fiche.fiche.attribution : null,
    liens: fiche.etat === "valide" ? { copyright: fiche.fiche.liens.copyright, correction: fiche.fiche.liens.correction } : null,
    objets: { type: "FeatureCollection", features: objets.map((o) => ({ type: "Feature", id: o.code, geometry: o.geometrie, properties: { code: o.code, ...o.proprietes } })) },
  });
});

/** État de la fiche de connecteur rendu à l'interface : référence et mention si valide, motif sinon. */
export function etatFiche(f: LectureFicheConnecteur): Record<string, unknown> {
  const motif = motifFicheConnecteur(f, USAGES_OSM_LECTURE);
  return f.etat === "valide"
    ? { etat: motif ? "usage-non-couvert" : "valide", cle: f.fiche.cle, empreinte: f.empreinte, mention: f.fiche.mention, motif }
    : { etat: f.etat, cle: null, empreinte: null, mention: null, motif };
}

// ——— Catalogue et route objets-emprise de la Planche ———

/** Entrées de catalogue des couches lues à l'emprise (mailles déjà lues ; aucune : pas d'entrée). */
export async function entreesCatalogueOsm(espace: string, lire: (espace: string, c: CoucheOsm) => Promise<string[]> = maillesLues,
  fiche: LectureFicheConnecteur = ficheOsm()): Promise<Record<string, unknown>[]> {
  const r: Record<string, unknown>[] = [];
  for (const c of COUCHES_OSM) {
    const e = entreeCatalogueOsm(c, await lire(espace, c), fiche);
    if (e) r.push(e);
  }
  return r;
}

/**
 * Objets d'une couche OSM à l'emprise pour la route `objets-emprise` (F09.9), depuis le cache des mailles : la décision
 * et la réponse sont celles du modèle (`reponseObjetsEmpriseOsm`) ; 409 nomme les mailles à lire, jamais de liste partielle.
 */
export async function objetsEmpriseOsm(res: Response, couche: CoucheOsm, version: string, emprise: EmpriseOsm, max: number,
  stockage: StockageOsm, filtre: FiltreClasse | null = null, maintenant = new Date(), fiche: LectureFicheConnecteur = ficheOsm()): Promise<void> {
  const mailles = maillesDeEmprise(emprise, MAILLES_MAX_EMPRISE_OSM) ?? [];
  const r = reponseObjetsEmpriseOsm(couche, version, emprise, await stockage.lire(couche, mailles), max, maintenant, fiche, filtre);
  res.set("Cache-Control", "no-store");
  if (r.statut !== 200) return erreur(res, r.statut, r.code, r.message, r.extra);
  res.json(r.corps);
}
