# Fadi — Contexte

## Ce qu'est Fadi
Monolithe modulaire qui remplace le prototype Parcours V8.19 (un fichier HTML unique de 18 Mo). Les sept modules
du brief, plus le module autonome Sandbox ajouté le 20.10.2026 :

| Module | Contenu |
|---|---|
| Parcours | Les 21 étapes (01–21), formulaires métier, KPI finance et score, décision GO, panneau Harmonie dans chaque étape |
| Projets et sources | Projets, exemple P.118, outil Parcelle, fond MapTiler, fichiers par étape, import / export |
| Programmation | Répartition par type de bâtiment, bibliothèque (10 types, 21 cas, 3 variantes), hypothèses |
| Atelier architectural | Moteur natif du prototype (3D, plans, coupes, niveaux, outils), revue du bâtiment ; mode **Planche** (outils de SketchUp pour le Web) |
| Analyses métier | Quantités dérivées, contrôles traçables, variantes de programme |
| Documents | Catalogue des documents produisibles, fraîcheur « à jour / périmé » |
| Collaboration | Commentaires, journal des révisions, partage et droits, notifications, travail hors ligne |
| Sandbox (autonome) | Copie indépendante de la Planche, ouverte depuis la Console du Studio, sans projet |

Autour : Studio (Console, quatre domaines, Vue 3D, export glTF et Blender), GeoData (carte du Maroc, découpage
régions / provinces / communes, indicateurs), gestion des comptes, organisations et revue externe, communication,
temps réel.

## Technique
- Monorepo npm. `apps/api` : Express 5, PostgreSQL 16 + PostGIS, Drizzle. `apps/web` : React 19, Vite, TanStack Query,
  Dexie, service worker.
- Paquets purs : `domain-model`, `core-geometry`, `geometry-exact`, `atelier-model`, `planche-model`,
  `sandbox-planche-model`, `geodata-model`.
- Commandes : `npm ci` · `npm run db:migrate` · `npm run typecheck` · `npm test` · `npm run build` · `npm run dev:api` · `npm run dev`.
- Déploiement : le serveur de préproduction tire `main` (validate, e2e et image verts). La production est une Release
  GitHub publiée par Roch.

## Chiffres clés (28.11.2026, `main` = `b5f48b4`)
- 2 223 fichiers TypeScript, environ 416 000 lignes ; 802 fichiers de tests ; 171 recettes de bout en bout ; 26 workflows GitHub Actions.
- 224 décisions D-001 à D-224 (`docs/atelier/decisions.md`) ; 6 ADR (`docs/continuity/decisions/`) ; 16 chantiers (`docs/workstreams/`).
- Activité : 25 PR fusionnées le 28.11 entre minuit et 12 h 31, dont 21 sur la Planche.

## Règles non négociables (AGENTS.md et CLAUDE.md)
1. Les 21 étapes (01–21, phases, libellés, cartes mobiles) sont intouchables ; Harmonie reste dans les étapes.
2. Interface bilingue (D-163) : texte écrit en français dans le code, traduction dans `apps/web/src/lib/i18n/en.json`.
3. Rien d'inventé : aucune donnée réglementaire, structurelle ou de projet inventée ; exigence, hypothèse et
   recommandation restent distinctes ; une valeur absente est « non évaluée ».
4. Repères `cadastral`, `geographic`, `local` toujours tagués, jamais mélangés, conversions explicites.
5. Géométrie et modèle indépendants de React et du DOM.
6. Règle d'or de la Planche (D-202) : chaque outil a sa propre icône, sa place dans une barre d'outils et un raccourci
   clavier ; vérifiée par des tests.
7. Interface et base de données toujours distinctes (D-GD-29) : l'application ne contient aucune donnée de référence en dur.
8. Heures données au maître d'ouvrage : toujours en heure de Zurich.
9. `npm run typecheck`, `npm test`, `npm run build` avant tout commit.

## Glossaire
- **Maître d'ouvrage** : Roch, qui décide, fusionne ou délègue, et publie la production.
- **Chantier** : sujet durable, dossier `docs/workstreams/<slug>` (CONTEXT, TASKS, STATUS, HANDOFF).
- **Lot** : unité de travail bornée d'un chantier (une Issue, une branche, une PR).
- **Fil** : une session de travail Claude sur un lot ; numérotés dans l'ordre présenté à Roch.
- **Atelier / Planche** : module de conception / mode de dessin à la SketchUp dans l'Atelier (étapes 10 et 11).
- **Studio / Console / Sandbox** : espace 3D ; menu des outils sans projet ; copie autonome de la Planche.
- **Étude / variante** : projet de conception et ses variantes ; « Enregistrer dans un projet » crée une étude neuve.
- **Préprod** : preprod.fadimmo.com, alimentée automatiquement depuis `main`.
- **Gel** : arrêt des pushs ou des fusions décidé par Roch. **Étranglement** : surcharge de la CI par trop de demandes. **Cascade** : un défaut qui se propage à plusieurs branches.
- **Statuts** : Implémenté (code écrit) ≠ Vérifié (tests et preuves) ≠ Accepté (décision de Roch) ≠ Déployé.
