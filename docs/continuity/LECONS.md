# Leçons durables pour reprendre un chantier

Repris de l'audit du 24.12.2026 (PR #925, relue le 25.12.2026) : seules les leçons qui restent vraies restent ici. L'état
du jour (PR à fusionner, comptes de vulnérabilités, de workflows ou d'issues) se lit sur GitHub, jamais dans ce fichier.

- **Avant de qualifier un constat**, chercher la décision d'architecture et l'historique Git : une duplication peut être
  voulue (planche-model et sandbox-planche-model, indépendance du Sandbox, `docs/architecture.md`), un défaut déjà
  corrigé par une autre PR, un nombre mal relevé (directives `eslint-disable` comptées comme `@ts-ignore`).
- **Ce qui n'a pas tourné n'est pas vert** : les tests API et e2e exigent PostGIS et, pour les suites DB-3, la clé de
  signature de la CI ; sans eux, écrire « non vérifié », jamais « réussi ».
- **Mémoire** : `npm run typecheck` côté web et `npm run build` demandent `NODE_OPTIONS=--max-old-space-size=6144`.
- **Une montée de version majeure** est le premier suspect d'un e2e rouge qui suit une mise à jour de dépendances.
- **Fonctions sensibles au DOM** : les tester aussi en environnement node (vitest `environment: node`), avec un repli
  sans DOM.
- **Envois par l'API GitHub** : un envoi trop gros est refusé (HTTP 400) ; le découper en plusieurs commits.
- **Issue de coordination** : GitHub bloque les commentaires au-delà de 2 500 ; en ouvrir une nouvelle par période,
  renvoyée depuis l'ancienne, plutôt que de faire vivre tout un chantier dans une seule issue.
- **Limite de requêtes** : l'API publique sans authentification s'épuise vite (annotations des check-runs) ; lire avec
  les outils authentifiés.
