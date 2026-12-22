/**
 * Adresses du module Sandbox (lot 1, décision du maître d'ouvrage du 20 octobre 2026 : 8ᵉ module, autonome). Pur : ni
 * React ni DOM. Le Studio ne les importe pas : sa carte « 00 Sandbox » et l'ancienne adresse écrivent `/sandbox` en
 * toutes lettres (test d'indépendance).
 */

/** Adresse propre du Sandbox. */
export const CHEMIN_SANDBOX = "/sandbox";

/** Ancienne adresse, dans la Console du Studio : elle redirige vers `CHEMIN_SANDBOX`. */
export const ANCIEN_CHEMIN_SANDBOX = "/studio/console/sandbox";

/** Accueil de Studio avec cette Planche à importer (lot IP-3) : un lien d'adresse, le Sandbox n'importe rien de Studio. */
export const cheminImportStudio = (planche: string): string => `/studio?importer=${encodeURIComponent(planche)}`;
