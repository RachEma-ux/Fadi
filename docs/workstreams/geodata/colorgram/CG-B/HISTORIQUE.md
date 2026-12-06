# Colorgram CG-B « branchement » — Historique

Heures en heure suisse (Europe/Zurich, CET). Mandat : issue #692 (reprise de la part de Codex 2). Branche
`claude/colorgram-cg-b-branchement`, créée depuis `claude/colorgram-cg-c` (rebasée sur la tête de la PR #704).

## 5 décembre 2026

- **23 h 05** — Panneau Colorgram (#704) branché sur la persistance CG-C (`apiColorgram`) :
  - `panneaux/colorgram/colorgram-hote.ts` (pur, hors React) : session neuve (palette d'origine ou palette enregistrée
    avec la carte), brouillon reçu revalidé par le modèle, restauration d'historique, adaptation du catalogue lu en base
    (entrées invalides écartées, « vide » transmis tel quel), palettes privées et favoris, choix créer / remplacer
    (même nom → `modifierPalette` sous révision), `SynchroBrouillon` (anti-rebond 800 ms, révision attendue, 409 → brouillon
    serveur rendu à l'hôte sans réécriture, réseau → message et nouvel essai à la modification suivante, 404 → recréation
    unique).
  - `panneaux/colorgram/useColorgram.ts` : hôte React ; lectures à la première ouverture du panneau ; « Appliquer » =
    session appliquée + brouillon écrit tout de suite (aucune carte touchée, décision CG-C des trois actions) ;
    « Enregistrer le style avec la carte » / « Couleurs natives pour la carte » = `enregistrerStyleCarte` (palette ou
    null) sous la révision de la carte, carte de la page mise à jour ; carte non enregistrée : travail local, avis
    « l'enregistrement nécessite une carte enregistrée » ; session d'une carte locale gardée quand elle est enregistrée.
  - `Colorgram.tsx` : props optionnelles `notice`, `catalogState`, `mapStyle` ; message d'une `ErreurColorgram` affiché
    tel quel. `PageGeoData.tsx` : branchement minimal (`colorgram` injecté ou hôte branché). 17 clés `en.json`.
  - Vérifications : `tsc --noEmit` de tous les espaces de travail vert ; `vitest run apps/web/src/modules/geodata
    apps/web/src/lib/i18n` : 19 fichiers, 139 tests verts (dont `colorgram-hote.test.ts`, 12 tests) ; `apps/web/src/design`
    (plafonds) vert ; `npm run build` vert. `check-module-deps` (première étape de `npm run typecheck`) signale des
    violations `OUTSIDE_REPOSITORY` dues aux `node_modules` liés vers le worktree `cgc` de ce poste (le même script est
    conforme dans `cgc`) : artefact d'environnement, à rejouer en CI. Non exécutés : recette e2e, CI.
  - Reste : rendu du style appliqué par le moteur MapLibre (aucun consommateur de `appliedStyle` dans le moteur) ;
    renommage d'une palette privée depuis l'interface ; favoris des palettes personnelles (le panneau n'étoile que les
    démonstrations) ; STATUS / HANDOFF GeoData à actualiser dans la PR.
