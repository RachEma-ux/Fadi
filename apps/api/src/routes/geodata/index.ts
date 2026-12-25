/**
 * API de GeoData (9ᵉ module, ADR-GEODATA-01/02), montée sous `/geodata/api` — la page du client est `/geodata` (repli SPA).
 * Compte connecté exigé (401) ; réponses privées non mises en cache ; `GEODATA_ENABLED=false` ferme tout (404). Aucune
 * route ne prend ni ne lit d'identifiant de projet (GEO 04) : l'espace est toujours celui de l'identité vérifiée, jamais
 * un identifiant reçu du client.
 */
import { Router } from "express";
import { capacitesDe } from "@parcours/geodata-model";
import { requireAuth } from "../../middleware/require-auth.js";
import { espacePersonnel, fondsConfigures, geodataActive, journal, rolesDe } from "../../lib/geodata/acces.js";
import { acquisitionsRouter } from "./acquisitions.js";
import { analysesRouter } from "./analyses.js";
import { adminRouter } from "./admin.js";
import { blocsRouter } from "./blocs.js";
import { cartesRouter } from "./cartes.js";
import { categoriesRouter } from "./categories.js";
import { catalogueThematiqueRouter } from "./catalogue-thematique.js";
import { synthesesRouter } from "./syntheses.js";
import { champsRouter } from "./champs.js";
import { recitsCompteRouter } from "./recits-compte.js";
import { contraintesSiteRouter } from "./contraintes-site.js";
import { colorgramRouter } from "./colorgram.js";
import { stylesRouter } from "./styles.js";
import { consultationRouter } from "./consultation.js";
import { contextePointRouter } from "./contexte-point.js";
import { disponibiliteRouter } from "./disponibilite.js";
import { correspondancesRouter } from "./correspondances.js";
import { emplacementsRouter } from "./emplacements.js";
import { etudesRouter } from "./etudes.js";
import { decoupageGdeRouter } from "./decoupage-gde.js";
import { demographieRouter } from "./demographie.js";
import { diagrammesRouter } from "./diagrammes.js";
import { exportsDiagrammeRouter } from "./exports-diagramme.js";
import { fondDiagrammeRouter } from "./fond-diagramme.js";
import { objetsEmpriseRouter } from "./objets-emprise.js";
import { jeuxContexteRouter } from "./jeux-contexte.js";
import { osmEmpriseRouter } from "./osm-emprise.js";
import { exportsRouter } from "./exports.js";
import { fournisseursRouter } from "./fournisseurs.js";
import { fondsRelaisRouter } from "./fonds-relais.js";
import { cleMaptilerRouter } from "./cle-maptiler.js";
import { db } from "../../db/client.js";
import { sortieRefusee } from "../../lib/geodata/confidentialite.js";
import { fondsServeurEtRemises } from "../../lib/fournisseurs-carte/fonds.js";
import { ACTION_REMISE, jetonPermisPourEspace } from "./cle-maptiler.js";
import { importsRouter } from "./imports.js";
import { prixRouter } from "./prix.js";
import { ratioSpatialRouter } from "./ratio-spatial.js";
import { gardeSitesPrives, sitesRouter } from "./sites.js";
import { registreSourcesRouter } from "./registre-sources.js";
import { sourceRetenuesRouter } from "./source-retenues.js";
import { tableauDeBordRouter } from "./tableau-de-bord.js";
import { territoiresRouter } from "./territoires.js";
import { terrainRouter } from "./terrain.js";
import { mobiliteRouter } from "./mobilite.js";

export const geodataRouter = Router();

geodataRouter.use((_req, res, next) => (geodataActive() ? next() : void res.status(404).json({ error: "not_found", message: "GeoData n'est pas activé sur ce serveur." })));
geodataRouter.use(requireAuth);
// Garde de confidentialité (SU-3) : site privé actif → aucune lecture distante du serveur pendant la requête.
geodataRouter.use(gardeSitesPrives);
geodataRouter.use((_req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

/** Espace personnel (créé au premier accès), rôles, capacités et fonds disponibles. */
geodataRouter.get("/espace", async (req, res) => {
  // Revue de A (P1), arbitrage du coordinateur : un jeton navigateur n'est placé dans une adresse de tuiles qu'aux
  // conditions de `/cle-maptiler` — compte GeoData actif AVANT cette requête (l'espace créé par ce GET ne compte pas)
  // et usage `fond` déclaré (`?usage=fond`) ; sinon les fonds à jeton sont omis, rien n'est remis ni journalisé.
  const jetonPermis = await jetonPermisPourEspace(req.user!.id, req.query["usage"]);
  const espace = await espacePersonnel(req.user!.id);
  const roles = await rolesDe(req.user!.id);
  // T11-4 : fonds des fournisseurs administrés (`serveur:*`) ; relais absents tant qu'un site privé est actif. Un jeton
  // navigateur placé dans une adresse de tuiles est une remise, journalisée sans la valeur (revue de A, P1).
  const serveur = await fondsServeurEtRemises(db, { relaisPermis: sortieRefusee("fond-relais") === null, jetonPermis });
  for (const f of serveur.remises) await journal(req.user!.id, ACTION_REMISE, f, "succes", { usage: "fond" });
  res.json({
    espace: { id: espace.id, type: espace.type, creeLe: espace.cree_le },
    roles, capacites: [...capacitesDe(roles)].sort(),
    fonds: [
      ...fondsConfigures().map((f) => ({ id: f.id, libelle: f.libelle, type: f.type, tuiles: f.tuiles ?? null, attribution: f.attribution, export: f.export, zoomMax: f.zoomMax ?? null })),
      ...serveur.fonds,
    ],
    geocodage: { externe: false, message: "Recherche locale des unités et coordonnées « lon … lat … » ; aucun géocodeur externe n'est configuré." },
  });
});

// Relais de tuiles des fournisseurs administrés (T11-3) : aucune clé au navigateur.
geodataRouter.use(fondsRelaisRouter);
geodataRouter.use(cleMaptilerRouter);
geodataRouter.use(consultationRouter);
// Registre universel des sources (SU-1) : lecture SQL et diagnostic, aucune exécution.
geodataRouter.use(registreSourcesRouter);
// Données retenues de Source (SRC-5b) : sélection versionnée de l'espace personnel, réévaluée à chaque lecture.
geodataRouter.use(sourceRetenuesRouter);
// Acquisition contrôlée (SU-5) : activations et plans ; aucune exécution ni sortie réseau dans l'API.
geodataRouter.use(acquisitionsRouter);
// Matrice de disponibilité (SU-4) : territoire × sous-famille, calculée côté serveur.
geodataRouter.use(disponibiliteRouter);
geodataRouter.use(correspondancesRouter);
geodataRouter.use(fournisseursRouter);
// Champs environnementaux versionnés et récits analytiques (SU-6b) : lecture seule, niveau E0–E3 déduit.
geodataRouter.use(champsRouter);
// Récits enregistrés par compte (GWS-521) : privés, révision figée à chaque enregistrement.
geodataRouter.use(recitsCompteRouter);
geodataRouter.use(contraintesSiteRouter);
geodataRouter.use(territoiresRouter);
geodataRouter.use(blocsRouter);
geodataRouter.use(tableauDeBordRouter);
// Population (PLA-130) : jeux qualifiés avec leur source, ou refusés avec leur motif.
geodataRouter.use(demographieRouter);
geodataRouter.use(categoriesRouter);
geodataRouter.use(catalogueThematiqueRouter());
geodataRouter.use(synthesesRouter());
geodataRouter.use(cartesRouter);
// Colorgram (CG-C) : brouillon par compte × carte, palettes et favoris privés, catalogue lu en base.
geodataRouter.use(colorgramRouter);
// Styles de couche gardés par compte (GEO-050, GEO-051).
geodataRouter.use(stylesRouter);
geodataRouter.use(etudesRouter);
geodataRouter.use(decoupageGdeRouter);
// GDE-L05 : exports de diagramme avant les routes génériques `/diagrammes/:id/:numero`.
geodataRouter.use(exportsDiagrammeRouter);
// Fond du repli SVG du diagramme sans WebGL (GDE-L04b) : lecture seule, mêmes contrôles que les tuiles.
geodataRouter.use(fondDiagrammeRouter);
// Objets exacts d'une couche dans une emprise (F09.9, contexte de la Planche) : lecture seule, consultation + export.
geodataRouter.use(objetsEmpriseRouter);
geodataRouter.use(jeuxContexteRouter);
// GEO-OSM : voirie et bâti OpenStreetMap lus à l'emprise, par mailles fixes (fournisseur Overpass réglé).
geodataRouter.use(osmEmpriseRouter);
geodataRouter.use(diagrammesRouter);
geodataRouter.use(ratioSpatialRouter);
// Emplacements enregistrés (« Emplacements Projets ») : /emplacements — lus aussi par la Planche du Sandbox.
geodataRouter.use(emplacementsRouter);
// Sites privés (SU-3, « Site de projet ») : /sites, /sites/:id, /sites/:id/activer, /sites-desactiver.
geodataRouter.use(sitesRouter);
geodataRouter.use(importsRouter);
geodataRouter.use(exportsRouter);
// Prix immobiliers (Concept Prix v1.1) : /prix/… — registre, couches, agrégats publiés, cellules, imports, publications.
geodataRouter.use(prixRouter);
// Terrain haute résolution (plan v1.0, TER-04) : /terrain/… — catalogue, point, profil, statistiques, tuiles, courbes, exports.
geodataRouter.use(terrainRouter);
geodataRouter.use(contextePointRouter);
// Studio 05, ASP-L08 : offre d’un équipement, distance directe ou trajet sur réseau orienté qualifié — /studio05/mobilite.
geodataRouter.use(mobiliteRouter);
// X-228 : analyses du territoire (G08, G13, G12, G15, G16, G24) dans la forme commune geodata.analyse/1 — /analyses-territoire/….
geodataRouter.use(analysesRouter);
geodataRouter.use(adminRouter);
