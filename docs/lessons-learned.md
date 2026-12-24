# Retours d'expérience (Lessons learned)

Fichier lu en début de mission et complété en fin de mission par le PO / agents.

## 24.12.2026 — Audit global du dépôt
- Ce qui a marché : clone `--depth` complet en lecture, `npm ci --ignore-scripts` (~2 min), `npm run typecheck` (OK, <5 min), tests vitest des paquets purs sans base.
- Pièges : les tests API/web/e2e exigent PostGIS → déclarer « non vérifié » en audit rapide ; tsc web demande `NODE_OPTIONS=--max-old-space-size=6144`.
- Points d'attention relevés : fichiers > 20 000 lignes (Planche.tsx, sandbox/messages.ts), absence de linter, 9 vulnérabilités npm (PR #924), 56 issues dont beaucoup obsolètes, 32 workflows.
- Bonne pratique : trier les issues obsolètes à chaque fin de chantier ; fermer réellement les issues titrées « FERMÉE ».
