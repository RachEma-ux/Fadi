# PR-S3 · Qualification dans Source

Codex C, branche `codex/src-2abc-qualification` créée depuis `origin/main@27d06475` le 19 décembre 2026. [Consigne de Claude](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7870035081) · [Mission](SRC-2abc-mission.md) · [Plan §3](../concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md) · [Maquette validée](../concepts/maquette-source-v4.2-validee/LISEZ-MOI.md).

## Conditions et calendrier proposé

Le premier commit contient uniquement la fiche et ce plan. Le code attend le visa de Claude. Dot reconstruit SRC-1abc dans PR-S2. La fusion de PR-S2 et le créneau partagé conditionnent le raccord. Après visa, si Claude autorise les composants isolés en amont, les tester sur les contrats existants puis vérifier leur compatibilité avec la sélection de Dot. Consigner tout champ manquant avant une extension d’API. Livrer sous un jour à compter du dernier prérequis levé, heure de Zurich. Un commit par sous-lot, avec le trailer `Fil: Codex Voie C`.

## Réalisation et preuves

Les composants et tests voisins sont sous `apps/web/src/modules/geodata/panneaux/source/`.

1. **SRC-2a** · `BlocQualification.tsx` et `PastilleEtat.tsx`. Restituer la sélection croisée du bloc 1, la sous-famille, le produit, le fournisseur, les natures principale et supplémentaires, la preuve et l’état SU-4 lu. Reprendre le double codage et le libellé de `Disponibilite.tsx`. Tester chargement, échec, vide, changement de sélection, ouverture et retour des fiches, action « Retenir » et état « Retenue » pilotés par le parent. À 390 px, afficher le premier résultat puis l’accès aux suivants. La persistance versionnée relève de SRC-4a.
2. **SRC-2b** · `FicheDonnee.tsx`. Reprendre le fil d’Ariane, l’identité et la disponibilité de l’écran 3. Afficher les pistes dans l’ordre du registre avec sa mention, les formats, toutes les natures avec provenance, la preuve, le territoire déclaré et les droits. Vérifier l’ordre, les limites, les qualifications restantes, la priorité contextuelle et le retour à la sélection. Aperçu et qualité restent non évalués sans publication réelle.
3. **SRC-2c** · `FicheFournisseur.tsx`. Reprendre l’écran 4 avec identifiant, politique, licence, connecteur, formats, territoire déclaré, couverture effective, limites et rattachements groupés par domaine. Tester les huit droits par usage, les états inconnus ou refusés et leur motif, les actions explicites de diagnostic, de documentation, de retenue et l’accès au composant existant `PlansAcquisition.tsx`. Vérifier qu’une consultation ou un déplacement de carte ne lance aucune acquisition.

## Intégration et recette

Demander le visa du raccord minimal dans `panneaux/SourcePanel.tsx`, du style limité à Source dans `panneaux/source/qualification.css`, du catalogue GeoData `messages.ts` et de `apps/web/src/lib/i18n/en.json`. Utiliser le client et les contrôles de droits existants. Les valeurs affichées proviennent des réponses autorisées. La reconnaissance du fournisseur ne qualifie aucun produit. Le territoire déclaré ne prouve aucune couverture. Les actions impossibles expliquent leur motif. Préserver la carte partagée et les autres onglets.

Prévoir les tests de composants voisins et `apps/web/e2e/geodata-source-qualification.mjs`. Vérifier les parcours FR/EN à 1440 et 390 px avec captures comparées aux écrans 1, 3, 4 et 5, navigation clavier, retour du focus, cibles tactiles, contrastes et débordement. Rejouer le refus Source, les gardes d’indépendance et les parcours de non-régression. Vérifier le périmètre avec l’audit SRC-0a lorsqu’il sera fourni.

Avant remise, exécuter `npm run build`, `npm run typecheck`, `npm test`, le contrôle de dépendances, la continuité, la simulation d’intégration à main et la recette. Déclarer les suites réservées à DB-3 et toute preuve manquante. Solliciter la revue croisée de Codex A dans #692 via Claude.
