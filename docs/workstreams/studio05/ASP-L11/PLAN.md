# Plan d’exécution ASP-L11

1. Vérifier les dépendances de la mission sur le SHA intégré.
2. Réaliser le périmètre décrit dans MISSION.md via les points d’entrée du produit.
3. Exécuter la recette du lot ci-dessous et consigner commandes, versions et résultats.
4. Renseigner la matrice de PR et soumettre au superviseur.

## Recette attendue

Explicit transfer, revision conflict, unchanged source model and coordinate checks.

Le branchement dépend de la persistance ASP-L03. Après enregistrement, le panneau « Scénarios de site » charge les sources accessibles. La réception transactionnelle verrouille la révision de l’étude et la tête source. Un conflit demande une nouvelle sélection. Une lecture du reçu vérifie à nouveau le propriétaire de la planche ou les droits d’export dans project_effective_access. Une recommandation de modification à transmettre aux auteurs relève de la livraison ASP-L14.

## Vérification locale

- Exécuter `node_modules/.bin/vitest run --maxWorkers=1 apps/api/src/{lib,routes}/studio05-scenarios.test.ts` depuis la racine sous Bash. Onze contrôles vérifient les unités, les repères, les droits, les révisions, le rejeu et l’absence de modification du modèle. Les contrôles HTTP exécutent Express et simulent le pilote PostgreSQL.
- Dans une base PostgreSQL jetable, créer la table minimale `studio05_etudes_versions(etude_id bigint, revision integer, PRIMARY KEY(etude_id,revision))` et insérer la paire (1,1). Exécuter la migration 0053 puis recette-postgres.sql avec psql et ON_ERROR_STOP=1. PostgreSQL 16.9 a vérifié la contrainte de révision et l’unicité du reçu.
- Exécuter le scénario navigateur existant `apps/web/e2e/studio05-analyse-sites.mjs` avec BASE_URL et CHROMIUM_PATH. Le shell React est réel et les réponses HTTP du scénario sont simulées.
- En préproduction, utiliser deux comptes et une source de chaque module. Vérifier le refus après révocation du droit d’export et la réouverture d’un segment figé après évolution de la source.
