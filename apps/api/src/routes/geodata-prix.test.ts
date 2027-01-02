/**
 * Prix immobiliers de GeoData (Plan Prix §8) — intégration contre PostgreSQL/PostGIS (suite DB-3) : PRX01 à PRX14 sur la
 * base de test attestée. Fiche FeenWay et registre des sources réels ; sources d'observations, territoires et valeurs
 * officielles SYNTHÉTIQUES, créés dans la base de test seulement (`geodata-prix.scenarios.ts`). L'horloge des prix est
 * figée au 31 octobre 2026 par chaque scénario : aucun résultat ne dépend de la date réelle d'exécution.
 */
import { afterAll, beforeEach, describe, it } from "vitest";
import { createApp } from "../app.js";
import { pool } from "../db/client.js";
import { resetTestDatabase } from "../testing/guarded-test-pool.js";
import { chaineObservations, correspondancesEnBase, feenwayReel, fichesDesCommunes, prx01BaseVide, referenceOfficielle, registreReel, restaurationBase, type ContexteEssai } from "./geodata-prix.scenarios.js";

const ctx: ContexteEssai = { app: createApp(), pool, reinitialiser: () => resetTestDatabase(pool, ["projects", "sessions", "users"]) };
// `users` en CASCADE vide aussi toutes les tables geodata_* et geodata_prix_* (sources du registre comprises).
beforeEach(async () => { await resetTestDatabase(pool, ["projects", "sessions", "users"]); });
afterAll(async () => { await pool.end(); });

describe("Prix immobiliers — PRX01 base vide", () => {
  it("aucune donnée en base : états vides explicites, aucun repli (sources, couches, agrégats, cellules, comparaison)", () => prx01BaseVide(ctx));
});

describe("Prix immobiliers — registre des sources réel", () => {
  it("9 sources chargées une fois (même empreinte : inchangé), fichier archivé ; couche officielle non autorisée avec ses motifs ; import d'une source bloquée refusé", () => registreReel(ctx));
});

describe("Prix immobiliers — baromètre FeenWay réel (agrégat publié)", () => {
  it("66 lignes, 16 rattachées à 6141010, 50 quartiers non rattachés ; réimport sans nouvelle version ; fiche d'objet ; catégorie ; fail closed ; revue des quartiers ; suspension de la couche générique et des agrégats (PRX13) ; export attribué", () => feenwayReel(ctx), 60_000);
});

describe("Catalogue thématique — population, densité et prix à la commune entière", () => {
  it("chaque commune touchée garde sa valeur et son nom, sans prorata ni total ; contour incomplet, revue échue et version retirée ferment", () => fichesDesCommunes(ctx), 60_000);
});

describe("Tables de correspondance en base (CPT-328 / CPT-329)", () => {
  it("chargement des fichiers réels, rechargement inchangé, remplacement d'un domaine en une transaction, refus sans écriture, lecture connectée bornée à la liste fermée", () => correspondancesEnBase(ctx), 60_000);
});

describe("Prix immobiliers — chaîne des observations (jeux synthétiques)", () => {
  it("PRX02 à PRX07, PRX10 à PRX14 : idempotence, conflit de réimport, doublons et liens bien ↔ observation, cohortes, seuil, droits, publication concurrente, retour arrière, suspension concurrente, source dérivée", () => chaineObservations(ctx), 60_000);
});

describe("Prix immobiliers — référence officielle (jeu synthétique)", () => {
  it("import officiel (aperçu, validation, idempotence, quarantaine), zone revue, PRX08 / PRX09 (dimension incompatible), écart puis position, zone consultée, suspension", () => referenceOfficielle(ctx), 60_000);
});

describe("Prix immobiliers — PRX14 restauration de la base", () => {
  it("sauvegarde logique, tables vidées, restauration : même instantané publié, même empreinte, même lignée ; reconstruction identique ; retour arrière", () => restaurationBase(ctx), 60_000);
});
