/**
 * Études Studio 05 et remise K5 : schémas de validation (zod). Sous-chemin `@parcours/domain-model/etudes-studio`,
 * hors de l'index (V03, 21.12.2026) : l'index est dans le morceau d'entrée du Web, et zod n'y a pas sa place ; seuls
 * l'API et les écrans Studio 05 (chargés à la demande) en ont besoin.
 */
export * from "./studio-etude.js";
export { lireConfigurationStudio05, type ConfigurationStudio05 } from "./studio05-configuration.js";
export * from "./handoff-parcours-k5.js";
