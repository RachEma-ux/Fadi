# Studio 05 — HANDOFF

Mis à jour : 2027-01-02 (UTC).

## Écarts entre la maquette et l'application (02.01.2027)

- **Document ajouté, en PR, non fusionné** : [relevé des écarts](RECETTE/ECARTS-MAQUETTE.md) ; il constate et recommande, aucun écran n'est changé par lui.

## Reprise du second paquet — 2027-01-02

PR #979, après la fusion de #975 (`cd435b951`) : remises vers un dossier de conception (04), contours des variantes insérés
dans une Planche, méthodes de mesure en révision 2, saisies gardées. État et preuves : [STATUS](STATUS.md),
[ASP-L12](ASP-L12/HANDOFF.md). Prochaine action : CI entière, DB-3 comprises, puis fusion.

## Reprise troisième tête 3D — 2026-12-25 (heure suisse 22:40)

Prochaine action Studio 05 inchangée ; une tâche à venir est inscrite (fuseau des trajectoires solaires lu au serveur).

## Point de reprise

Reprendre [ASP-L06 / J2](ASP-L06/HANDOFF.md) depuis la tête intégrée `84af4652` et les preuves du fragment de repli de légende. Les visas et preuves de transfert passent par #692.

## Dernier état vérifié

La recette Studio 05 a passé en Chromium avec le contour exact et les garde-fous de représentation. Le scénario utilise des services HTTP de recette.

## Prochaine action

Pour la suite de la légende, qualifier le résultat L05 persisté, le fournisseur autorisé et le point d’entrée vers G06. Reprendre les contrats K2/K3/K4 selon l’ordre visé dans #692. [Visa du découpage](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879158082)

Importer en préproduction des couches au profil ASP-L08 pour la recette authentifiée. Exécuter le parcours sur une source autorisée après intégration de la persistance L03.

## Tests et preuves

Voir [les preuves L06](ASP-L06/STATUS.md), ASP-L00/STATUS.md, ASP-L01/STATUS.md et apps/web/e2e/studio05-analyse-sites.mjs. ASP-L10 : ASP-L10/HANDOFF.md (panneau et routeur montés) et suite DB-3 apps/api/src/routes/geodata-contraintes-site-postgis.test.ts. ASP-L07 : ASP-L07/STATUS.md et apps/web/e2e/studio05-soleil.mjs. ASP-L08 : ASP-L08/STATUS.md et apps/web/e2e/studio05-mobilite.mjs. ASP-L11 : ASP-L11/STATUS.md et apps/web/e2e/studio05-scenarios.mjs.

## Risques et blocages

La parité visuelle complète reste à vérifier. Le correctif du témoin Terrain L04a est livré en fragment séparé pour l’intégration L05. [Correctif](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878262620)

## Arrêt sûr

Les branches de lots et les références d’origine sont conservées pour relecture.

## Reprise GDE-L12 b à d (22.12.2026)

Les fiches [L12b](GDE-L12/GDE-L12b.md), [L12c](GDE-L12/GDE-L12c.md) et [L12d](GDE-L12/GDE-L12d.md) partent avec le groupe A. Fusion après CI verte et relectures favorables ; la suite Studio 05 (groupe B) se reporte ensuite sur ce groupe.

## Reprise ASP-L14 (21.12.2026)

Routes : `apps/api/src/routes/analyse-sites-publications.ts` (rattachement, publications, transmissions, décisions de
l'administrateur sous `/studio05/api/decisions`). Modèle : `packages/domain-model/src/studio05-publication.ts`.
Autorité Portfolio : `apps/api/src/lib/autorite-portfolio-studio05.ts`, non montée. Relecture du récit :
`apps/api/src/lib/studio05-recit-relecture.ts` (complète hors transaction, confirmée sous verrou ; les cartes
« résultat » par `lignesResultats05` et `relireResultat05` de `routes/analyse-sites-resultats.ts`, mode fort, L14b3). Onglet Livrer :
`apps/web/src/modules/studio/analyse-sites/LivrerEtude.tsx` et `livrer-client.ts`. Prochaine action : à l'intégration
avec la pile Studio 06, monter `composerAutoritesPortfolio` (05 + 06) dans `routes/portfolio.ts` ; la ligne est donnée
dans `transmission-studio-parcours.ts`. Les identifiants K5 de Studio 05 sont préfixés `s05-`.
Après le correctif L07+L08 du 22.12.2026 : appliquer le même motif plié (`SectionPliee`) aux cartes des lots suivants d’Analyser.

## Reprise ASP-L12 (22.12.2026)

Comparer lit la comparaison scellée avec la révision : voir [ASP-L12/HANDOFF.md](ASP-L12/HANDOFF.md).

Zone d'étude (22.12.2026) : branche `claude/project-thread-jhk8tw-zone-etude`, fusion APRÈS le lot « position »
(décision du coordinateur), reportée dessus et jouée avec lui. Le lot « position » code « Nom non montré » pour un
lecteur sans export et garde le périmètre « parcelle juridique » réservé (déclarations :
`analyses/livraisons/position-declarations/zone-etude.txt`, dossier de projet). Nombres d'interface écrits à la française,
convertis par le traducteur ; `translate="no"` sur le seul nom saisi.

## Reprise STU-274 (1.1.2027)

Rapport publié en PDF relu par `apps/web/e2e/studio05-rapport-pdf.mjs` (lecteur `lib-pdf-texte.mjs`), tranche `geodata-b` ; consigné dans STATUS.md. Prochaine action : CI de la PR des Diagrammes, puis fusion.
