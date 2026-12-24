# Retours d'expérience (Lessons learned)

Fichier lu en début de mission et complété en fin de mission par le PO / agents.

## 24.12.2026 — Audit global du dépôt
- Ce qui a marché : clone complet en lecture, `npm ci --ignore-scripts` (~2 min), `npm run typecheck` (OK, <5 min), tests vitest des paquets purs sans base.
- Pièges : les tests API/web/e2e exigent PostGIS → déclarer « non vérifié » en audit rapide ; tsc web demande `NODE_OPTIONS=--max-old-space-size=6144`.
- Points d'attention relevés : fichiers > 20 000 lignes (Planche.tsx, sandbox/messages.ts), absence de linter, 9 vulnérabilités npm (PR #924), 56 issues dont beaucoup obsolètes, 32 workflows.

## 24.12.2026 — Exécution du plan de correction
- Livré : PR #926 (XSS attribution MapTiler), PR #927 (Dependabot), revue de #924, fermeture de #692/#825/#847, issues #928 à #933.
- Échecs / causes :
  - la fusion de PR par l'outil GitHub de l'agent est **refusée** (permission) → les fusions restent au propriétaire ; à prévoir dès le plan ;
  - #692 dépasse 2 500 commentaires, GitHub bloque tout nouveau commentaire → fermer sans commentaire. Ne plus faire vivre un fil de coordination dans une seule issue : en ouvrir une nouvelle par période ;
  - l'API publique non authentifiée (annotations des check-runs) atteint vite sa limite de requêtes → diagnostiquer avec les outils authentifiés, ou laisser le diagnostic à l'auteur.
- Bonnes pratiques :
  - ne jamais proposer de fusionner une PR rouge ; une montée de version majeure (nodemailer 7 → 11) est le premier suspect d'un e2e rouge ;
  - tester les fonctions sensibles au DOM en environnement node (vitest `environment: node`) en prévoyant un repli sans DOM.
- Aucune branche ne peut être supprimée avec les outils de l'agent : la suppression des branches de PR revient au propriétaire.
