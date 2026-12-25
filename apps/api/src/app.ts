import { existsSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import express, { type ErrorRequestHandler } from "express";
import cors from "cors";
import helmet from "helmet";
import { estCatalogueNonCharge } from "./lib/catalogues.js";
import { DessinOccupe } from "./lib/dessin-a-part.js";
import { connexionsEpuisees, EtudeOccupee, verrouOccupe } from "./lib/rendre-la-main.js";
import { CalculTropLourd, NoyauExactIndisponible } from "./lib/noyau-exact.js";
import { politiqueContenuStatique } from "./lib/sandbox-scripts-csp.js";
import rateLimit from "express-rate-limit";
import { refuserEnvoiAutreCompte } from "./middleware/compte-des-envois.js";
import { limiteGeoData } from "./lib/geodata/limites-requetes.js";
import { attachUser } from "./middleware/require-auth.js";
import { pool } from "./db/client.js";
import { authRouter } from "./routes/auth.js";
import { projectsRouter } from "./routes/projects.js";
import { examplesRouter } from "./routes/examples.js";
import { libraryRouter } from "./routes/library.js";
import { positionReserveeAilleurs } from "./lib/position-projet.js";
import { reviewsRouter } from "./routes/reviews.js";
import { notificationsRouter } from "./routes/notifications.js";
import { comGlobalRouter } from "./routes/com.js";
import { preferencesRouter } from "./routes/preferences.js";
import { sandboxPreferencesRouter } from "./routes/sandbox-preferences.js";
import { recoitUnContour } from "./lib/geodata/corps-contour.js";
import { geodataRouter } from "./routes/geodata/index.js";
import { sitesRouter } from "./routes/sites.js";
import { planchesStudioRouter } from "./routes/planches-studio.js";
import { studio05CataloguesRouter } from "./routes/analyse-sites-catalogues.js";
import { studio05Router } from "./routes/analyse-sites-etudes.js";
import { studio05MesuresVariantesRouter, studio05MethodesComparaisonRouter } from "./routes/analyse-sites-mesures-variantes.js";
import { studio05ResultatsRouter } from "./routes/analyse-sites-resultats.js";
import { studio05DecisionsRouter, studio05PublicationsRouter } from "./routes/analyse-sites-publications.js";
import { studio05EnvoisRouter } from "./routes/analyse-sites-envois.js";
import { studio05RemisesRouter } from "./routes/analyse-sites-remises.js";
import { etudesRecuesPlancheRouter } from "./routes/etudes-recues.js";
import { sourcesScenariosStudio05 } from "./routes/analyse-sites-scenarios.js";
import { studio06Router } from "./routes/analyse-economique-etudes.js";
import { studio06PublicationsRouter } from "./routes/analyse-economique-publications.js";
import { studio06DecisionsRouter, studio06TransmissionsRouter } from "./routes/analyse-economique-transmissions.js";
import { consultationPubliqueRouter, sandboxConsultationsRouter } from "./routes/sandbox-consultations.js";
import { presentationLectureRouter, sandboxPresentationsRouter } from "./routes/sandbox-presentations.js";
import { sandboxPlanchesRouter } from "./routes/sandbox-planches.js";
import { sandboxFondsRouter } from "./routes/sandbox-fonds.js";
import { sandboxReferencesRouter } from "./routes/sandbox-references.js";
import { sandboxTelemetresRouter } from "./routes/sandbox-telemetres.js";
import { sandboxBibliothequeRouter } from "./routes/sandbox-bibliotheque.js";
import { sandboxTexturesRouter } from "./routes/sandbox-textures.js";
import { sandboxClassificationsRouter } from "./routes/sandbox-classifications.js";
import { sandboxExigencesRouter } from "./routes/sandbox-exigences.js";
import { sandboxProjectionsRouter } from "./routes/sandbox-projections.js";
import { versionRouter } from "./routes/version.js";
import { adminRouter } from "./routes/admin/index.js";
import { organizationsRouter } from "./routes/organizations.js";
import { csrfGuard } from "./middleware/csrf.js";
import { activerJournalAccesStudio } from "./lib/studio-journal-acces.js";
import { studioMcpRouter } from "./routes/mcp-studio.js";
import { plancheMcpRouter } from "./routes/mcp-planche.js";
import { sandboxAgentsRouter } from "./routes/sandbox-agents.js";
import { surveillanceStudio } from "./lib/studio-surveillance.js";

/** Préfixes servis par l'API ; tout le reste est l'application (fichiers du build, ou `index.html` pour une route du client). */
const API_PREFIX = /^\/(auth|admin\/(?:users|invitations|trash|audit|surveillance|addons|fournisseurs-carte)|projects|organizations|examples|library|notifications|com|preferences|health|sandbox\/preferences|sandbox\/consultations|sandbox\/presentations|presentation\/api|sandbox\/bibliotheque|sandbox\/classifications|sandbox\/exigences|sandbox\/planches|sandbox\/agents|sandbox\/fonds|sandbox\/references|sandbox\/projections|consultation\/api|geodata\/api|sites\/api|studio\/api|studio05\/api|studio06\/api|version|reviews|mcp)(\/|$)/;

export function createApp() {
  const app = express();
  // Journal d'accès Studio (TR-EX-046) : refus et sorties de contenu des routes Studio, minimisés, conservés 12 mois.
  activerJournalAccesStudio();

  app.disable("x-powered-by");
  // Derrière un relais TLS (Caddy, Traefik, hébergeur) : `TRUST_PROXY=1` pour que l'adresse du client (limites) et le
  // schéma (cookie `secure`) soient ceux de la requête d'origine.
  const trustProxy = Number(process.env["TRUST_PROXY"] ?? 0);
  if (trustProxy > 0) app.set("trust proxy", trustProxy);
  app.use(helmet({ contentSecurityPolicy: false }));

  const webOrigin = process.env["WEB_ORIGIN"] ?? "http://localhost:5173";
  app.use(
    cors({
      origin: webOrigin.split(",").map((o) => o.trim()),
      credentials: true,
    }),
  );

  // Limite générale de 256 ko ; les lots de commandes de l'Atelier (1 Mo, routes/atelier-commands.ts), les pièces
  // jointes des étapes, les exports de l'Atelier, l'import IFC, l'import d'archive et la réception d'un modèle externe Studio
  // (6 Mo, routes/studio.ts), l'import d'un paquet d'extension (1,3 Mo, routes/admin/addons.ts), l'import de la bibliothèque de matières avec ses images (56 Mo, routes/admin/bibliotheque-matieres.ts), l'archivage d'un fichier d'extension (1,2 Mo,
  // routes/sandbox-preferences.ts) le lien de consultation de la Planche (16 Mo, routes/sandbox-consultations.ts), la présentation publiée (60 Mo, routes/sandbox-presentations.ts) et l'original d'un fond calé (25 Mo, brut,
  // routes/sandbox-fonds.ts), l'archive d'une référence et la lecture STEP (60 Mo, brut, routes/sandbox-references.ts), les sessions de dessin
  // de la Planche (16 Mo, après authentification, routes/sessions-dessin.ts), les contours de GeoData (1 Mo, lib/geodata/corps-contour.ts) ont leur propre
  // lecture de corps (limite dédiée).
  const jsonBody = express.json({ limit: "256kb" });
  app.use((req, res, next) => (/\/atelier\/commands(\/|$)|\/atelier\/import-ifc$|\/atelier\/model(\/|$)|\/steps\/\d+\/files(\/|$)|\/documents\/dessins(\/|$)|^\/projects\/import$|^\/reviews\/[^/]+\/findings$|^\/geodata\/api\/imports$|^\/geodata\/api\/sites(?:\/[^/]+)?$|^\/geodata\/api\/prix\/imports$|^\/geodata\/api\/prix\/officielles\/imports$|^\/admin\/addons\/paquets$|^\/admin\/addons\/bibliotheque$|^\/admin\/addons\/bibliotheque-matieres$|^\/admin\/addons\/classifications$|^\/admin\/addons\/exigences$|^\/sandbox\/preferences\/fichiers$|^\/sandbox\/consultations\/?$|^\/sandbox\/presentations\/?$|^\/sandbox\/planches(?:\/[^/]+)?\/?$|^\/sandbox\/planches\/[^/]+\/(?:versions|jalons\/[^/]+)\/?$|^\/sandbox\/fonds\/?$|^\/sandbox\/references(?:\/lire-step)?\/?$|^\/sandbox\/projections\/?$|^\/projects\/[^/]+\/sessions-dessin(?:\/|$)|\/studio\/studies\/[^/]+\/variants\/[^/]+\/(?:modeles-externes|illustrations)$/.test(req.path) || recoitUnContour(req.path) ? next() : jsonBody(req, res, next)));
  // Ce qui tourne : commit et date de construction de l'image (« inconnu » en développement). Monté avant attachUser :
  // aucune lecture de session, donc aucune requête à la base, même avec un cookie.
  app.use("/version", versionRouter());
  // BD-4.9 (constat Q14) : les fichiers du build (scripts, styles, images, service worker) sont servis avant la garde
  // CSRF et la lecture de session — chaque fichier coûtait sinon une requête à la base. Lecture seule (GET/HEAD), aucun
  // fichier ne porte le nom d'une route de l'API ; le repli SPA (index.html) reste après les routes, plus bas.
  const webDistStatique = process.env["WEB_DIST"] ? resolve(process.env["WEB_DIST"]) : null;
  if (webDistStatique && existsSync(join(webDistStatique, "index.html"))) {
    app.use(
      express.static(webDistStatique, {
        index: false,
        setHeaders: (res, filePath) => {
          if (relative(webDistStatique, filePath).startsWith(`assets${sep}`)) res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          else res.setHeader("Cache-Control", "no-cache");
          const csp = politiqueContenuStatique(filePath);
          if (csp) res.setHeader("Content-Security-Policy", csp);
        },
      }),
    );
  }
  // CSRF (gestion des comptes, phase 2) : toute requête qui modifie avec un cookie doit venir de l'application.
  app.use(csrfGuard(webOrigin.split(",")));
  app.use(attachUser);
  // Une écriture commencée sous un compte n'est jamais faite sous un autre (cookie commun aux onglets).
  app.use(refuserEnvoiAutreCompte);
  // Hors d'un projet aussi, un compte sans droit d'export ne lit pas la position d'un terrain (nom, fichier, libellé).
  app.use(["/auth", "/admin", "/notifications", "/reviews", "/com", "/organizations", "/projects/history"], positionReserveeAilleurs);

  // Les routes d'authentification sont la cible privilégiée du
  // bourrage d'identifiants (credential stuffing) — limite dédiée, plus
  // stricte que le reste de l'API. `AUTH_RATE_LIMIT` ne sert qu'à desserrer
  // cette limite pour les tests (chaque scénario d'autorisation enregistre
  // son propre utilisateur, et ils finissent par dépasser 20 appels /auth
  // dans un même fichier de test) ; en production la valeur par défaut
  // (20) s'applique toujours.
  const authLimit = Number(process.env["AUTH_RATE_LIMIT"] ?? 20);
  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: authLimit, standardHeaders: true, legacyHeaders: false });
  app.use("/auth", authLimiter, authRouter);
  // Administration de la plateforme (comptes seulement, D-2) : 404 tant que FADI_ADMIN_ENABLED n'est pas `true`.
  // Seuls `/admin/users*`, `/admin/invitations*` et `/admin/trash` (corbeille, UM-27) et `/admin/audit` (journal, phase 3 bis) et `/admin/surveillance` (R.5-03) et `/admin/addons` (catalogue des extensions) et `/admin/fournisseurs-carte` (T11-2) sont l'API ; `/admin/utilisateurs`
  // est la page du client (repli SPA).
  app.use("/admin", (req, res, next) => (/^\/(users|invitations|trash|audit|surveillance|addons|fournisseurs-carte)(\/|$)/.test(req.path) ? authLimiter(req, res, () => adminRouter(req, res, next)) : next()));

  // `API_RATE_LIMIT` ne sert, comme `AUTH_RATE_LIMIT`, qu'à desserrer la limite pour la suite de tests (une seule instance, des dizaines de scénarios) ; production : 300 requêtes / minute.
  const apiLimit = Number(process.env["API_RATE_LIMIT"] ?? 300);
  const apiLimiter = rateLimit({ windowMs: 60 * 1000, limit: apiLimit, standardHeaders: true, legacyHeaders: false });
  app.use("/projects", apiLimiter, projectsRouter);
  // Serveur MCP de Studio (lot F, décision P-12) : jeton d'agent seulement, jamais la session ; transport HTTP.
  app.use("/mcp/studio", apiLimiter, studioMcpRouter(webOrigin.split(",")));
  // Serveur MCP de la Planche (F23, lot 1) : jeton d'agent de la Planche seulement, lecture de la version enregistrée.
  app.use("/mcp/planche", apiLimiter, plancheMcpRouter(webOrigin.split(",")));
  // Espace d'organisation (phase 5 des organisations, Issue #262) : la page du client est `/organisations` (repli SPA).
  app.use("/organizations", apiLimiter, organizationsRouter);
  app.use("/examples", apiLimiter, examplesRouter);
  app.use("/library", apiLimiter, libraryRouter);
  app.use("/notifications", apiLimiter, notificationsRouter);
  // Revue externe (phase 4) : espace du destinataire, hors de `/projects` — garde `loadReviewAccess` seule. La page du
  // client est `/revues` (repli SPA).
  app.use("/reviews", apiLimiter, reviewsRouter);
  // Communication (COM, Issue #280) : boîte personnelle, tous projets accessibles ; le reste est sous /projects/:id/com.
  app.use("/com", apiLimiter, comGlobalRouter);
  app.use("/preferences", apiLimiter, preferencesRouter);
  // Sandbox (lot 5) : seules ses préférences d'outils passent par le serveur ; la page `/sandbox` reste celle du client.
  app.use("/sandbox/preferences", apiLimiter, sandboxPreferencesRouter);
  // Liens de consultation de la Planche (cas 4, étape 7d) : copie figée, lue sans compte par son jeton (`/consultation/api`) ;
  // la page `/consultation/:jeton` reste celle du client.
  app.use("/sandbox/consultations", apiLimiter, sandboxConsultationsRouter);
  app.use("/consultation/api", apiLimiter, consultationPubliqueRouter);
  // Présentations 3D publiées (cas 4, lot C2, étape 5) : jamais publiques ; lues par le propriétaire ou les membres de ses
  // organisations (`/presentation/api`) ; la page `/presentation/:jeton` reste celle du client.
  app.use("/sandbox/presentations", apiLimiter, sandboxPresentationsRouter);
  app.use("/presentation/api", apiLimiter, presentationLectureRouter);
  // Planches du Sandbox enregistrées sur le serveur (écart 7) : privées au compte, versionnées, relues avant d'écrire.
  app.use("/sandbox/planches", apiLimiter, etudesRecuesPlancheRouter, sandboxPlanchesRouter);
  // Agents de la Planche (F23, lot 1) : jetons d'agent de la personne et journal de ce que ses agents ont lu.
  app.use("/sandbox/agents", apiLimiter, sandboxAgentsRouter);
  // Originaux des fonds calés de la Planche (cas 4, lot C4) : l'image reçue archivée telle quelle.
  app.use("/sandbox/fonds", apiLimiter, sandboxFondsRouter);
  app.use("/sandbox/references", apiLimiter, sandboxReferencesRouter);
  app.use("/sandbox/telemetres", apiLimiter, sandboxTelemetresRouter);
  app.use("/sandbox/bibliotheque", apiLimiter, sandboxBibliothequeRouter);
  // Textures des matières (F12, lot 5c) : originaux rangés par empreinte, dérivés produits par le Compute Engine.
  app.use("/sandbox/textures", apiLimiter, sandboxTexturesRouter);
  app.use("/sandbox/classifications", apiLimiter, sandboxClassificationsRouter);
  app.use("/sandbox/exigences", apiLimiter, sandboxExigencesRouter);
  app.use("/sandbox/projections", apiLimiter, sandboxProjectionsRouter);
  // GeoData (9ᵉ module, ADR-GEODATA-02) : API sous `/geodata/api` ; la page `/geodata` reste celle du client. Les tuiles
  // ont leur propre limite (une carte en demande des dizaines par déplacement).
  const tuilesLimiter = rateLimit({ windowMs: 60 * 1000, limit: Number(process.env["GEODATA_TILE_RATE_LIMIT"] ?? 3000), standardHeaders: true, legacyHeaders: false });
  // T11-3 : relais des tuiles de fond (fournisseurs administrés), borné à part (`GEODATA_RELAIS_RATE_LIMIT`).
  const relaisLimiter = rateLimit({ windowMs: 60 * 1000, limit: Number(process.env["GEODATA_RELAIS_RATE_LIMIT"] ?? 1200), standardHeaders: true, legacyHeaders: false });
  // X-257 : toutes les lectures de tuiles (vectorielles, étiquettes, raster, terrain, courbes) ont la limite des tuiles.
  const limitesGeoData = { tuiles: tuilesLimiter, relais: relaisLimiter, api: apiLimiter } as const;
  app.use("/geodata/api", (req, res, next) => limitesGeoData[limiteGeoData(req.method, req.path)](req, res, next), geodataRouter);
  // Sites de projet (27 novembre 2026) : base dédiée `sites_*`, servie à la Planche, à GeoData et à l'étape 01.
  app.use("/sites/api", apiLimiter, sitesRouter);
  app.use("/studio05/api/catalogues", apiLimiter, studio05CataloguesRouter);
  app.use("/studio05/api/methodes-comparaison", apiLimiter, studio05MethodesComparaisonRouter);
  app.use("/studio05/api/studies", apiLimiter, studio05Router, studio05ResultatsRouter, studio05MesuresVariantesRouter, studio05PublicationsRouter, studio05EnvoisRouter, studio05RemisesRouter);
  app.use("/studio05/api/decisions", apiLimiter, studio05DecisionsRouter);
  app.use("/studio05/api/scenarios", apiLimiter, sourcesScenariosStudio05);
  app.use("/studio06/api/etudes", apiLimiter, studio06Router);
  // ECO-L08b : publications figées des études économiques (migration 0113).
  app.use("/studio06/api/etudes", apiLimiter, studio06PublicationsRouter);
  // ECO-L08b-2 : transmission au Parcours par K5 ; décision par l'administrateur de Fadi (migration 0114).
  app.use("/studio06/api/etudes", apiLimiter, studio06TransmissionsRouter);
  app.use("/studio06/api/decisions", apiLimiter, studio06DecisionsRouter);
  // Import de la Planche dans Studio (IP-1b) : Planches du compte, converties en commandes Studio. Lecture seule.
  app.use("/studio/api/planches", apiLimiter, planchesStudioRouter);

  // Sonde de vie (hébergement, sonde de joignabilité du client) : l'API et sa base répondent-elles ? 503 sinon.
  app.get("/health", async (_req, res) => {
    try {
      await Promise.race([pool.query("SELECT 1"), new Promise((_resolve, reject) => setTimeout(() => reject(new Error("db_timeout")), 3000))]);
      res.status(200).json({ status: "ok", db: "ok" });
    } catch {
      res.status(503).json({ status: "degraded", db: "unavailable" });
    }
  });

  // Hébergement durable : l'API sert aussi l'application construite (`WEB_DIST` = apps/web/dist) — un seul processus, un
  // seul port, même origine (plus de `vite preview`, réservé au développement). Les fichiers empreints du build sont
  // immuables ; `index.html` et le service worker ne sont jamais mis en cache ; toute route du client renvoie `index.html`.
  const webDist = process.env["WEB_DIST"] ? resolve(process.env["WEB_DIST"]) : null;
  if (webDist && existsSync(join(webDist, "index.html"))) {
    // Fichiers du build : servis plus haut, avant la lecture de session (BD-4.9). Ici, seulement le repli SPA.
    app.use((req, res, next) => {
      // Repli SPA : une route du client (sans extension de fichier), jamais un fichier manquant ni un chemin de l'API.
      if (req.method !== "GET" || API_PREFIX.test(req.path) || /\.[a-z0-9]+$/i.test(req.path) || !req.accepts("html")) {
        next();
        return;
      }
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(join(webDist, "index.html"));
    });
  }

  // Gestionnaire d'erreurs final : jamais de stack trace renvoyée au client
  // (Definition of Done), log structuré côté serveur.
  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    // Corps au-delà de la limite de sa route (lecture JSON d'express) : refus explicite 413, jamais une erreur interne
    // (EX-087 : taille d'entrée contrôlée ; rien n'a été lu ni écrit).
    if ((err as { type?: string } | null)?.type === "entity.too.large") {
      res.status(413).json({ error: "payload_too_large", message: "Le corps de la requête dépasse la taille admise." });
      return;
    }
    // Compression non prise en charge : la demande n'a pas été lue, elle est à refaire autrement.
    if ((err as { type?: string } | null)?.type === "encoding.unsupported") {
      res.status(415).json({ error: "unsupported_media_type", message: "La compression de cette demande n'est pas prise en charge." });
      return;
    }
    // Corps JSON illisible : 400 générique. Le message natif du lecteur peut reprendre un extrait de la saisie (une clé,
    // par exemple) : ni le message, ni la pile, ni l'erreur brute ne sont journalisés ou transmis à la surveillance
    // (revue de A sur T11, P2).
    if ((err as { type?: string } | null)?.type === "entity.parse.failed") {
      // eslint-disable-next-line no-console
      console.error(JSON.stringify({ level: "warn", code: "entity.parse.failed" }));
      res.status(400).json({ error: "invalid_json", message: "Le corps de la requête n'est pas un JSON valide." });
      return;
    }
    // Étude occupée par une autre écriture : attente bornée, rien n'est écrit, la demande est à refaire.
    if (err instanceof EtudeOccupee || verrouOccupe(err)) {
      res.setHeader("Retry-After", "5");
      res.status(503).json({ error: "etude_occupee", erreur: "etude-occupee", message: "Une autre écriture est en cours sur ce projet. Rien n'a été enregistré : réessayez dans un instant." });
      return;
    }
    // Trop de dessins lourds de Planche à la fois : attente bornée, rien n'est écrit.
    if (err instanceof DessinOccupe) {
      res.setHeader("Retry-After", "5");
      res.status(503).json({ error: "serveur_occupe", message: "Le serveur est très sollicité. Réessayez dans un instant." });
      return;
    }
    // Toutes les connexions à la base sont prises : serveur momentanément indisponible, pas une panne de l'application.
    // Une demande peut avoir écrit dans une transaction antérieure : le message ne promet rien sur ce point.
    if (connexionsEpuisees(err)) {
      // eslint-disable-next-line no-console
      console.error(JSON.stringify({ level: "warn", code: "connexions_epuisees" }));
      res.setHeader("Retry-After", "5");
      res.status(503).json({ error: "serveur_occupe", message: "Le serveur est très sollicité. Réessayez dans un instant." });
      return;
    }
    // BD-9.6 (D-GD-29) : catalogue de données absent de la base — état explicite, jamais de repli sur une copie embarquée.
    if (estCatalogueNonCharge(err)) {
      // eslint-disable-next-line no-console
      console.error(JSON.stringify({ level: "error", message: err.message, catalogue: err.cle }));
      res.status(503).json({ error: "catalogue_non_charge", catalogue: err.cle, message: err.message });
      return;
    }
    // Noyau exact absent ou occupé (`lib/noyau-exact.ts`) : rien n'est écrit, la demande est à refaire. L'échec de son
    // chargement a sa propre alerte (« noyau.chargement-echec »).
    if (err instanceof CalculTropLourd) {
      res.status(422).json({ error: "calcul_trop_lourd", message: "Cet export demande trop de calcul au serveur : simplifiez les solides, ou exportez-les en plusieurs fois." });
      return;
    }
    if (err instanceof NoyauExactIndisponible) {
      // eslint-disable-next-line no-console
      console.error(JSON.stringify({ level: "warn", code: "noyau_exact_indisponible" }));
      res.status(503).json({ error: "noyau_exact_indisponible", message: err.message });
      return;
    }
    // eslint-disable-next-line no-console
    console.error(JSON.stringify({ level: "error", message: (err as Error).message, stack: (err as Error).stack }));
    // Surveillance d'exploitation (R.5-03) : erreur applicative comptée (règle « api.erreurs-internes »).
    surveillanceStudio.erreurApplicative(err);
    res.status(500).json({ error: "internal_error" });
  };
  app.use(errorHandler);

  return app;
}
