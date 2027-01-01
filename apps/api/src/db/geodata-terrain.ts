/**
 * Commande d'administration du terrain haute résolution (plan v1.0, lot TER-02, Issue #381) :
 *
 *   npm run geodata:terrain -- --telecharger <fiche>                      dépose l'original d'une fiche livrée dans depot/
 *   npm run geodata:terrain -- --importer <fiche> --par <courriel>         importe depot/<fichier> (rôle gestionnaire-donnees)
 *   npm run geodata:terrain -- --lever <id> --par <courriel> --motif "…"  lève une quarantaine (rôle responsable-publication)
 *        [--reference-libelle "…" --reference-source "…" [--reference-code EPSG:nnnn]]
 *   npm run geodata:terrain -- --etat                                     liste les versions et leur état
 *   npm run geodata:terrain -- --traiter [<id>] [--par <courriel>]        dérivés et courbes (travailleur GDAL, TER-03)
 *   npm run geodata:terrain -- --controler <id> --points <csv> --methode "…" --par <courriel>
 *        [--cible-rmsez 0.10 --cible-p95 0.20 [--cible-classe sol-nu]]     rapport qualité (rôle gestionnaire-donnees)
 *   npm run geodata:terrain -- --decider <id> --decision accepte|quarantaine|retire --motif "…" --par <courriel>
 *                                                                         revue (rôle responsable-publication)
 *   npm run geodata:terrain -- --publier <id> --motif "…" --par <courriel>  publication ou retour arrière (TER-04)
 *   npm run geodata:terrain -- --exports                                  prépare les exports en attente, efface les expirés
 *   npm run geodata:terrain -- --continu [secondes]                       travailleur : traitements et exports en boucle
 *                                                                         (battement pour la sonde de vie, dist/terrain-sonde-vie.js)
 *   npm run geodata:terrain -- --derives-objet [--rapatrier]              copie des dérivés et exports dans le stockage objet (E28,
 *                                                                         FADI_TERRAIN_DERIVES=miroir) : une passe et son bilan ;
 *                                                                         --rapatrier remet les dérivés perdus sur le volume
 *   npm run geodata:terrain -- --essai-gdal                              essai du travailleur sur une fixture « test seulement »
 *   npm run geodata:terrain -- --distant-serveur                         service terrain-distant (fond mondial à la demande, TER-09)
 *   npm run geodata:terrain -- --distant-etat                            état du service terrain-distant (cache, budget)
 *   npm run geodata:terrain -- --distant-vider                           vide le cache distant (service arrêté)
 *   npm run geodata:terrain -- --acquisitions [--continu-acquisitions s]  travailleur des plans d'acquisition (SU-5) : exécutions
 *                                                                         en attente (terrain, fiches qualifiées) ; réseau sortant
 *                                                                         requis : service terrain-import, jamais l'API
 *   (image : node apps/api/dist/geodata-terrain.js …)
 *
 * Fiches : `docs/geodata/terrain/<cle>.json` (copiées dans `dist/geodata-terrain/`). `--telecharger` n'accepte qu'une fiche
 * **livrée** (nom, jamais un chemin ni une adresse ; `--importer` aussi en production) : seules les adresses relues et
 * versées au dépôt sont lues (TER-D10). Liste fermée : `lib/geodata/terrain/fiches.ts`. Volume :
 * `GEODATA_TERRAIN_DIR` ; quota `GEODATA_TERRAIN_QUOTA_GO` (60 par défaut ; 30 en préproduction, TER-D7 révisée). Base : `DATABASE_URL`.
 * Stockage hybride (SU-5) : `GEODATA_TERRAIN_DISTANT_TTL_S` = durée de vie d'un bloc du cache distant (secondes, 60 à
 * 30 jours) ; absente, aucune (et un plan hybride n'est pas exécuté). Même valeur pour le service et le travailleur.
 * Lecture sans copie (GWS-517) : `GEODATA_TERRAIN_DISTANT_SANS_COPIE` = fiches distantes, séparées par des virgules, dont le
 * service n'écrit aucun bloc. Le travailleur le demande au service (`GEODATA_TERRAIN_DISTANT_URL`) avant un plan distant.
 */
import "dotenv/config";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Pool } from "pg";
import { connexionPerdue, optionsPoolTravailleur, surveillerPool } from "./pool-options.js";
import { avecConnexion, boucleTravailleur } from "../lib/boucle-travailleur.js";
import { cheminBattement, ecrireBattement } from "../lib/battement-travailleur.js";
import { LIBELLES_ETATS_TERRAIN, LIMITES_PLAN, LIMITES_TERRAIN, OCCUPATION_DISTANTE, type EtatTerrain, accord } from "@parcours/geodata-model";
import { dossierFiches, fichesLivrees, lireFiche } from "../lib/geodata/terrain/fiches.js";
import { StockageTerrain } from "../lib/geodata/terrain/stockage.js";
import { importerTerrain, importerTerrainDistant, leverQuarantaine } from "../lib/geodata/terrain/import.js";
import { adresseServiceDistant, BUDGET_DISTANT_DEFAUT, fichesSansCopieNonTenues, QUOTA_CACHE_DEFAUT, ServiceDistant, serviceLitSansCopie, sourcesDistantes } from "../lib/geodata/terrain/distant.js";
import { rm } from "node:fs/promises";
import { acquerir } from "../lib/geodata/terrain/acquisition.js";
import { dejaImporteDepuisFiche } from "../lib/geodata/terrain/import.js";
import { serviceConnecteurs } from "../lib/geodata/acquisitions/connecteur-service.js";
import { resoudreFiche } from "../lib/geodata/acquisitions/fiches.js";
import { adaptateurFicheQualifiee, adaptateurTerrain, lancerChaineImport, rendreBail, traiterUneExecution, type PriseEnCours } from "../lib/geodata/acquisitions/execution.js";
import { controlerQualite, deciderRevue, traiterVersion, versionsATraiter } from "../lib/geodata/terrain/traitement.js";
import { expirerExports, lireDureeExportsTerrainHeures, reconcilierExports, traiterUnExport } from "../lib/geodata/terrain/exports.js";
import { bilanEnDefaut, decrireBilanDerives, DUREE_PASSE_MANUELLE_MS, PASSE_DERIVES_MS, piloteDerives, consignerCopie, rapatrierDerives, suivreDefauts, synchroniserDerives, type DefautDerive } from "../lib/geodata/terrain/stockage-derives.js";
import { publierVersion } from "../lib/geodata/terrain/services.js";
import { calculerDerives } from "../lib/geodata/terrain/derives.js";
import { ecrireFixture } from "../lib/geodata/terrain/fixtures-synthetiques.js";
import { lirePointsControle } from "@parcours/geodata-model";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

function argument(nom: string): string | undefined {
  const i = process.argv.indexOf(`--${nom}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function stockage(): StockageTerrain {
  const s = StockageTerrain.depuisEnvironnement();
  if (!s) throw new Error("GEODATA_TERRAIN_DIR absent : aucun volume terrain configuré.");
  return s;
}

function quotaOctets(): number {
  const go = process.env["GEODATA_TERRAIN_QUOTA_GO"];
  if (go === undefined || go === "") return LIMITES_TERRAIN.quotaOctets;
  const n = Number(go);
  if (!(n > 0)) throw new Error(`GEODATA_TERRAIN_QUOTA_GO invalide : ${go}`);
  return n * 1000 ** 3;
}

/** Durée de vie du cache distant (SU-5, stockage hybride), en secondes ; null si elle n'est pas fixée. */
function ttlCacheDistant(): number | null {
  const v = process.env["GEODATA_TERRAIN_DISTANT_TTL_S"];
  if (v === undefined || v === "") return null;
  const n = Number(v);
  if (!(Number.isSafeInteger(n) && n >= 60 && n <= LIMITES_PLAN.dureeCacheMaxSecondes)) throw new Error(`GEODATA_TERRAIN_DISTANT_TTL_S invalide : ${v} (entier de 60 à ${LIMITES_PLAN.dureeCacheMaxSecondes}).`);
  return n;
}

async function compte(pool: Pool, email: string | undefined, role: string): Promise<string> {
  if (!email) throw new Error(`--par <courriel> requis (rôle GeoData « ${role} »).`);
  const id = (await pool.query("SELECT u.id FROM users u JOIN geodata_roles g ON g.user_id = u.id AND g.role = $2 WHERE lower(u.email) = lower($1)", [email, role])).rows[0]?.id as string | undefined;
  if (!id) throw new Error(`${email} n'a pas le rôle GeoData « ${role} ».`);
  return id;
}

async function principal(): Promise<void> {
  if (process.argv.includes("--essai-gdal")) {
    // Essai du travailleur, sans base : fixture synthétique « test seulement », COG vérifié, pente, ombrage, courbes.
    const d = mkdtempSync(join(tmpdir(), "terrain-essai-"));
    try {
      ecrireFixture(join(d, "plan.tif"), { valeur: (c) => 500 + c });
      const r = await calculerDerives(join(d, "plan.tif"), join(d, "derives"), { geographique: false, nodata: -9999, equidistance: 10 });
      console.log(`Essai GDAL réussi (${r.logiciels.gdal}) : ${r.fichiers.map((f) => f.nature).join(", ")} ; ${accord(r.courbes.length, "niveau de courbes", "niveaux de courbes")} ; ${r.cellulesValides} cellules valides.`);
    } finally {
      rmSync(d, { recursive: true, force: true });
    }
    return;
  }
  if (process.argv.includes("--distant-serveur")) {
    // Service terrain-distant (TER-09) : seul à sortir vers Internet, vers les seules adresses des fiches livrées ; aucune base.
    const st = stockage();
    // L'occupation du sol à 10 m passe par le même service : même liste fermée, même budget, même cache.
    const sources = [...sourcesDistantes(fichesLivrees().map((n) => lireFiche(n, true))), OCCUPATION_DISTANTE];
    const nombreEnv = (nom: string, defaut: number, min: number, max: number) => {
      const v = process.env[nom];
      if (v === undefined || v === "") return defaut;
      const n = Number(v);
      if (!(Number.isFinite(n) && n >= min && n <= max)) throw new Error(`${nom} invalide : ${v} (${min} à ${max}).`);
      return n;
    };
    const quotaVolume = quotaOctets();
    const service = new ServiceDistant({
      racine: st.racine, sources, quotaVolume,
      quotaCache: nombreEnv("GEODATA_TERRAIN_CACHE_QUOTA_GO", QUOTA_CACHE_DEFAUT / 1000 ** 3, 0.1, quotaVolume / 1000 ** 3) * 1000 ** 3,
      budget: {
        simultanees: nombreEnv("GEODATA_TERRAIN_DISTANT_SIMULTANEES", BUDGET_DISTANT_DEFAUT.simultanees, 1, 32),
        parMinute: nombreEnv("GEODATA_TERRAIN_DISTANT_PAR_MINUTE", BUDGET_DISTANT_DEFAUT.parMinute, 1, 10_000),
        octetsParJour: nombreEnv("GEODATA_TERRAIN_DISTANT_GO_PAR_JOUR", BUDGET_DISTANT_DEFAUT.octetsParJour / 1000 ** 3, 0.01, 1000) * 1000 ** 3,
        octetsParRequete: BUDGET_DISTANT_DEFAUT.octetsParRequete,
        delaiMs: nombreEnv("GEODATA_TERRAIN_DISTANT_DELAI_MS", BUDGET_DISTANT_DEFAUT.delaiMs, 1000, 120_000),
      },
      horsCache: () => st.utilisationHorsCache(),
      sansCopie: (process.env["GEODATA_TERRAIN_DISTANT_SANS_COPIE"] ?? "").split(",").map((c) => c.trim()).filter(Boolean),
      ttlMs: ((t) => (t === null ? null : t * 1000))(ttlCacheDistant()),
    });
    await st.preparer();
    await service.demarrer();
    setInterval(() => { void service.mesurerVolume().then(() => service.evincer()); }, 600_000).unref();
    const port = nombreEnv("GEODATA_TERRAIN_DISTANT_PORT", 3002, 1024, 65535);
    service.serveur().listen(port, "0.0.0.0", () => {
      const e = service.etat();
      console.log(`terrain-distant : port ${port} ; sources ${e.sources.join(", ") || "aucune"} ; cache ${e.cache.octets} / ${e.cache.quota} octets (volume ${quotaVolume}) ; budget ${e.budget.parMinute} req/min, ${e.budget.octetsParJour} o/jour, ${e.budget.simultanees} simultanées.`);
    });
    await new Promise(() => undefined);
    return;
  }
  if (process.argv.includes("--distant-etat")) {
    const base = adresseServiceDistant();
    if (!base) throw new Error("GEODATA_TERRAIN_DISTANT_URL absent : service terrain-distant non configuré.");
    const r = await fetch(`${base}/sante`, { signal: AbortSignal.timeout(5000) }).catch((e: Error) => { throw new Error(`service terrain-distant injoignable (${e.message}) : sudo fadi-preprod terrain distant --demarrer`); });
    console.log(JSON.stringify(await r.json(), null, 2));
    return;
  }
  if (process.argv.includes("--distant-vider")) {
    const d = join(stockage().racine, "cache-distant");
    await rm(d, { recursive: true, force: true });
    console.log(`Cache distant vidé : ${d} (l'épinglage des versions reste en base).`);
    return;
  }
  if (argument("telecharger")) {
    const d = lireFiche(argument("telecharger")!, true);
    const r = await acquerir(stockage(), d);
    console.log(`Déposé : depot/${d.fichier.nom} (${r.taille} octets, SHA-256 ${r.empreinte}).`);
    return;
  }
  const continu = process.argv.includes("--continu");
  const optionsExports = continu || process.argv.includes("--exports")
    ? { dureeHeures: lireDureeExportsTerrainHeures(process.env["GEODATA_TERRAIN_EXPORT_DUREE_HEURES"]) }
    : null;
  // Pool réglé et surveillé (B0e) : une coupure de la base n'arrête plus le processus sur un « error » non écouté.
  const pool = surveillerPool(new Pool(optionsPoolTravailleur(process.env["DATABASE_URL"], "fadi-terrain")), "fadi-terrain");
  try {
    if (process.argv.includes("--acquisitions")) {
      // Travailleur des plans d'acquisition (SU-5) : la porte est réévaluée sur les conditions en base avant chaque exécution.
      const pause = Number(argument("continu-acquisitions") ?? 0);
      const st = StockageTerrain.depuisEnvironnement();
      const adaptateurs = [
        adaptateurFicheQualifiee({ lancer: lancerChaineImport(), service: serviceConnecteurs() }),
        ...(st ? [adaptateurTerrain({
          stockage: st, quotaOctets: quotaOctets(), ttlServiceSecondes: ttlCacheDistant(), litSansCopie: (cle) => serviceLitSansCopie(cle),
          acquerir: (s, d, o) => acquerir(s, d, o),
          importer: (c, s, d, o) => importerTerrain(c, s, d, o),
          dejaImporte: (c, d) => dejaImporteDepuisFiche(c, d),
          importerDistant: (c, d, o) => importerTerrainDistant(c, d, o),
        })] : []),
      ];
      // Arrêt du conteneur : le bail de l'exécution en cours est rendu, la suivante la reprend sans attendre 30 minutes.
      let prise: PriseEnCours | null = null;
      const arreter = () => {
        const rendu = prise ? rendreBail(pool, prise).then(() => console.log("Exécution d'acquisition interrompue : bail rendu.")) : Promise.resolve();
        void rendu.catch((e: Error) => console.error(`Bail non rendu (${e.message}) : il expirera.`)).finally(() => process.exit(0));
      };
      process.once("SIGTERM", arreter);
      process.once("SIGINT", arreter);
      if (pause > 0) console.log(`Travailleur des acquisitions : un tour toutes les ${Math.max(5, pause)} s.`);
      // Une connexion par tour, rendue pendant la pause ; un tour coupé par la perte de la base est repris (B0e).
      await boucleTravailleur({
        continu: pause > 0, pauseMs: Math.max(5, pause) * 1000,
        tour: () => avecConnexion(pool, async (client) => {
          let issue;
          while ((issue = await traiterUneExecution(client, { adaptateurs, resoudre: resoudreFiche, renouvellement: pool, surPrise: (p) => { prise = p; } })) !== "aucune") console.log(`Exécution d'acquisition : ${issue}.`);
        }),
      });
      return;
    }
    if (argument("importer")) {
      // En production (service terrain-import), un nom de la liste fermée seulement ; un chemin en développement.
      const d = lireFiche(argument("importer")!, process.env["NODE_ENV"] === "production");
      const par = await compte(pool, argument("par"), "gestionnaire-donnees");
      const client = await pool.connect();
      try {
        // Fiche distante (fond mondial, TER-09) : en-tête lu à la source, aucun fichier déposé ni copié.
        const r = d.acquisition.methode === "distant" ? await importerTerrainDistant(client, d, { deposePar: par }) : await importerTerrain(client, stockage(), d, { deposePar: par, quotaOctets: quotaOctets() });
        console.log(`${r.deja ? "Déjà importée" : "Importée"} : ${r.versionId} — ${LIBELLES_ETATS_TERRAIN[r.etat]} (SHA-256 ${r.empreinte}).`);
        for (const m of r.motifs) console.log(`  - [${m.gravite}] ${m.code} : ${m.message}`);
      } finally {
        client.release();
      }
      return;
    }
    if (argument("lever")) {
      const par = await compte(pool, argument("par"), "responsable-publication");
      const libelle = argument("reference-libelle");
      const client = await pool.connect();
      try {
        const ref = await leverQuarantaine(client, argument("lever")!, {
          motif: argument("motif") ?? "",
          referenceVerticale: libelle ? { code: argument("reference-code") ?? null, libelle, source: argument("reference-source") ?? "" } : null,
        }, par);
        console.log(`Quarantaine levée : ${argument("lever")} — référence verticale ${ref.statut === "declaree" ? `${ref.libelle} (${ref.origine})` : "non déclarée"}.`);
      } finally {
        client.release();
      }
      return;
    }
    if (process.argv.includes("--traiter")) {
      const par = argument("par") ? await compte(pool, argument("par"), "gestionnaire-donnees") : null;
      const client = await pool.connect();
      try {
        const cible = argument("traiter");
        const ids = cible && !cible.startsWith("--") ? [cible] : await versionsATraiter(client);
        if (!ids.length) console.log("Aucune version prête au traitement.");
        let echecs = 0;
        for (const id of ids) {
          try {
            const r = await traiterVersion(client, stockage(), id, par);
            console.log(`${r.deja ? "Déjà traitée" : "Traitée"} : ${id} — en attente de revue ; courbes à ${r.equidistance} m (${r.courbes} lignes) ; couverture ${Math.round(r.surfaceM2)} m².`);
          } catch (e) {
            echecs++;
            console.error(`Échec : ${id} — ${(e as Error).message}`);
          }
        }
        if (echecs) process.exitCode = 1;
      } finally {
        client.release();
      }
      return;
    }
    if (argument("controler")) {
      const par = await compte(pool, argument("par"), "gestionnaire-donnees");
      const fichier = argument("points");
      if (!fichier) throw new Error("--points <fichier CSV> requis (id;x;y;z;classe;incertitude, repère natif de la version).");
      const rm = argument("cible-rmsez"), p95 = argument("cible-p95");
      const cibles = rm && p95 ? { rmsez: Number(rm), p95: Number(p95), classe: argument("cible-classe") ?? null } : null;
      const client = await pool.connect();
      try {
        const r = await controlerQualite(client, stockage(), argument("controler")!, { points: lirePointsControle(readFileSync(fichier, "utf8")), methode: argument("methode") ?? "", cibles, par });
        const g = r.rapport.global;
        console.log(`Rapport qualité : ${r.etat}${g ? ` — n ${g.n}, biais ${g.biais.toFixed(3)} m, RMSEz ${g.rmsez.toFixed(3)} m, P95 ${g.p95.toFixed(3)} m` : ""} ; ${accord(r.rapport.exclus.length, "point exclu", "points exclus")}.`);
      } finally {
        client.release();
      }
      return;
    }
    if (argument("publier")) {
      const par = await compte(pool, argument("par"), "responsable-publication");
      const client = await pool.connect();
      try {
        const r = await publierVersion(client, argument("publier")!, par, argument("motif") ?? "");
        console.log(`Publiée : ${argument("publier")}${r.remplacee ? ` (remplace ${r.remplacee})` : ""}.`);
      } finally {
        client.release();
      }
      return;
    }
    if (optionsExports) {
      const pause = Number(argument("continu") ?? 30);
      const pauseMs = Math.max(5, Number.isFinite(pause) ? pause : 30) * 1000;
      const battement = cheminBattement();
      let derniereAlerte = "";
      // Copie dans le stockage objet (E28) : null sans FADI_TERRAIN_DERIVES=miroir, et rien ne change.
      const copie = piloteDerives();
      let prochainePasse = 0;
      let defautPrecedent = false;
      let suiteCopie: string | null = null;
      let defautsCopie: DefautDerive[] = [];
      let etatConsigne: string | null = null;
      // Une connexion par tour, rendue pendant la pause ; un tour coupé par la perte de la base est repris (B0e).
      // Sonde de vie (terrain-worker) : battement au début de chaque tour et de chaque pause.
      await boucleTravailleur({
        continu, pauseMs, battement: (etape) => ecrireBattement(battement, etape, pauseMs),
        tour: () => avecConnexion(pool, async (client) => {
          let n = 0;
          if (continu) for (const id of await versionsATraiter(client)) {
            try { await traiterVersion(client, stockage(), id, null); prochainePasse = 0; console.log(`Traitée : ${id}`); } catch (e) {
              // La perte de la base interrompt le tour (repris) au lieu d'être comptée comme un échec du traitement.
              if (connexionPerdue(e)) throw e;
              console.error(`Échec du traitement ${id} : ${(e as Error).message}`);
            }
          }
          // « Aucune copie » se vérifie à chaque passage, pas seulement à l'exécution du plan. Un service muet est signalé
          // de même, sans arrêter le tour.
          const alerte = await fichesSansCopieNonTenues(client).then(
            (f) => (f.length ? `Lecture sans copie non tenue par le service distant : ${f.join(", ")}. Rétablir GEODATA_TERRAIN_DISTANT_SANS_COPIE.` : ""),
            (e: unknown) => { if (connexionPerdue(e)) throw e; return `Lecture sans copie non vérifiée : ${(e as Error).message}`; });
          if (alerte && alerte !== derniereAlerte) console.error(alerte);
          derniereAlerte = alerte;
          // Avant tout nouvel export : octets d'un tour interrompu relus contre l'état en base (COMMIT à l'issue inconnue).
          // Une erreur de la relecture autre qu'une perte de la base (volume, droits) est journalisée sans arrêter les
          // exports du tour (revue de Codex A sur #753).
          try {
            const orphelins = await reconcilierExports(client, stockage());
            if (orphelins) console.log(`Répertoires d'exports interrompus effacés : ${orphelins}.`);
          } catch (e) {
            if (connexionPerdue(e)) throw e;
            console.error(`Relecture des exports interrompue : ${(e as Error).message}`);
          }
          // Bail renouvelé sur une autre connexion du pool pendant la préparation (B5).
          while (await traiterUnExport(client, stockage(), { ...optionsExports, renouvellement: pool })) n++;
          const expires = await expirerExports(client, stockage());
          if (n || expires) console.log(`Exports préparés : ${n} ; expirés effacés : ${expires}.`);
          if (copie && (n || expires || Date.now() >= prochainePasse)) {
            prochainePasse = Date.now() + PASSE_DERIVES_MS;
            try {
              const b = await synchroniserDerives(client, stockage(), copie, { depuis: suiteCopie });
              suiteCopie = b.suite;
              defautsCopie = suivreDefauts(defautsCopie, b);
              const defaut = bilanEnDefaut(b);
              // Suite des copies au tour suivant ; de simples contrôles restants attendent la passe ordinaire (service lent).
              if (b.copies && b.enRetard && !b.panne) prochainePasse = 0;
              if (defaut) console.error(`Copie des dérivés : ${decrireBilanDerives(b)}.`);
              else if (b.copies || b.purges || defautPrecedent) console.log(`Copie des dérivés : ${decrireBilanDerives(b)}.`);
              if (continu) etatConsigne = await consignerCopie(client, etatConsigne, b, defautsCopie); // lu par l'administration GeoData
              defautPrecedent = defaut;
            } catch (e) {
              if (connexionPerdue(e)) throw e;
              console.error(`Copie des dérivés interrompue : ${(e as Error).message}`);
            }
          }
        }),
      });
      return;
    }
    if (process.argv.includes("--derives-objet")) {
      const copie = piloteDerives();
      if (!copie) throw new Error("Copie des dérivés non activée : régler FADI_TERRAIN_DERIVES=miroir et les variables FADI_S3_*.");
      const passe = () => synchroniserDerives(pool, stockage(), copie, { dureeMaxMs: DUREE_PASSE_MANUELLE_MS });
      let b = await passe();
      if (process.argv.includes("--rapatrier") && !b.panne) {
        const { remis, nonRemis } = await rapatrierDerives(stockage(), copie, b.aRapatrier.filter((r) => r.cle.startsWith("derives/")));
        console.log(`Dérivés remis sur le volume : ${remis.length ? remis.join(", ") : "aucun"}.`);
        if (nonRemis.length) console.error(`Dérivés non remis : ${nonRemis.join(", ")}.`);
        if (remis.length) b = await passe();
      }
      console.log(`Copie des dérivés : ${decrireBilanDerives(b)}.`);
      if (bilanEnDefaut(b)) process.exitCode = 1;
      return;
    }
    if (argument("decider")) {
      const par = await compte(pool, argument("par"), "responsable-publication");
      const decision = argument("decision");
      if (decision !== "accepte" && decision !== "quarantaine" && decision !== "retire") throw new Error("--decision accepte | quarantaine | retire");
      const client = await pool.connect();
      try {
        const q = await deciderRevue(client, argument("decider")!, decision, argument("motif") ?? "", par);
        console.log(`Décision consignée : ${argument("decider")} → ${LIBELLES_ETATS_TERRAIN[decision]} (qualité : ${q}).`);
      } finally {
        client.release();
      }
      return;
    }
    if (process.argv.includes("--etat")) {
      const lignes = (await pool.query<{ id: string; cle: string; produit: string; etat: EtatTerrain; motifs: { code: string }[]; etiquette: string | null }>(
        "SELECT id, cle, produit, etat, motifs, etiquette FROM geodata_terrain_versions ORDER BY depose_le")).rows;
      if (!lignes.length) console.log("Aucune version de terrain.");
      for (const l of lignes) console.log(`${l.id}  ${l.cle}  ${l.produit}  ${LIBELLES_ETATS_TERRAIN[l.etat]}${l.motifs.length ? `  [${l.motifs.map((m) => m.code).join(", ")}]` : ""}${l.etiquette ? `  — ${l.etiquette}` : ""}`);
      return;
    }
    const fiches = existsSync(dossierFiches()) ? fichesLivrees() : [];
    console.log("Usage : --telecharger <fiche> | --importer <fiche> --par <courriel> | --lever <id> --par <courriel> --motif … | --traiter [<id>] | --controler <id> --points <csv> --methode … --par <courriel> | --decider <id> --decision … --motif … --par <courriel> | --etat | --derives-objet [--rapatrier] | --essai-gdal | --distant-serveur | --distant-etat | --distant-vider | --acquisitions [--continu-acquisitions <s>]");
    console.log(`Fiches livrées : ${fiches.join(", ") || "aucune"}`);
  } finally {
    await pool.end();
  }
}

principal().catch((e) => {
  console.error(`geodata-terrain : ${(e as Error).message}`);
  process.exit(1);
});
