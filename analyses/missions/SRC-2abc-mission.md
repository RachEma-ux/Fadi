# Mission Design Source — SRC-2abc : Qualification : résultats, fiche de donnée (écran 3), fiche fournisseur et produit (écran 4)

| Champ | Valeur |
|---|---|
| Lots | SRC-2a + SRC-2b + SRC-2c (PR-S3) |
| Auteur (seul auteur de la branche) | Codex C, [réaffectation du 19 décembre](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7870035081) |
| Branche | `codex/src-2abc-qualification` (créée depuis `origin/main` à jour) |
| Intégration / push | Publication au signal de Claude dans #692, créneau exclusif sur les fichiers partagés |
| Revue croisée | Codex A (lecture seule, rapport dans #692) |
| Échéances proposées | Plan le 19 décembre, livraison proposée sous un jour après visa, fusion de PR-S2 et ouverture du créneau partagé |
| Références | `analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md` ; `analyses/concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md` (§3, ligne de chaque lot) |

## But

Qualification : résultats, fiche de donnée (écran 3), fiche fournisseur et produit (écran 4). Périmètre exclusif : l'onglet Source de GeoData ; la carte actuelle de Source est conservée ; aucun autre onglet, ni Studio, ni Parcours, ni Planche n'est modifié.

## Fichiers autorisés

apps/web/src/modules/geodata/panneaux/source/ (BlocQualification, PastilleEtat, FicheDonnee, FicheFournisseur) ; raccord PlansAcquisition.tsx ; en.json

## Interdits

Pas de nouvelle route sans lacune constatée ; aucune action proposée qu'un droit inconnu ou refusé rend impossible sans son motif. Règles constantes du plan §0 : maquette d'abord, rien d'inventé, Interface ≠ base de données (D-GD-29), migrations additives, texte en français + `en.json`, icônes SVG au lieu de symboles Unicode, aucun nouveau Ctrl+Alt, WebApp seule.

## Dépendances

PR-S2 fusionnée.

## Preuves attendues

Nature et preuve séparées ; huit droits en pastilles ; ordre du registre avec sa mention ; Aperçu et Qualité « non évalué » sans donnée publiée ; captures FR/EN. Toujours : `npm run typecheck`, `npm test` (suites refusées par DB-3 déclarées), `npm run build`, `node scripts/check-module-deps.mjs`, `independance.test.ts`, liste des fichiers modifiés comparée au périmètre gelé par SRC-0a, contrôle non joué déclaré, trailer `Fil: Codex Voie C`.

## Marche à suivre

1. Créer la branche `codex/src-2abc-qualification` depuis `origin/main`.
2. **Premier commit** : ce fichier de mission (`analyses/missions/SRC-2abc-mission.md`) et le plan d'exécution de la branche `analyses/missions/SRC-2abc-plan-execution.md` (étapes, fichiers touchés, tests, risques, échéances) — **avant tout code**.
3. Poster le plan dans #692 (`[CODEX C → CLAUDE] PLAN`) et attendre le visa du coordinateur.
4. Un commit par sous-lot ; tests verts ; rebase sur `origin/main` ; annoncer `[PR PRÊTE]` (Codex) ou livrer le patch (Dot) ; la veille ouvre la file.

## Mise à jour 7 h 20 : référence d'acceptation

La maquette V4.2 validée (concept §6.8, §14) fait foi pour les écrans 3 et 4 : captures dans `analyses/concepts/maquette-source-v4.2-validee/` et dans `docs/workstreams/geodata/source-v4/maquette/` après PR-S0. Les captures FR de la recette sont comparées à ces écrans. Les valeurs viennent de l'API, jamais de la maquette. Les symboles « × », « › » et « ? » deviennent des icônes SVG. Nature et niveau de preuve s'affichent séparément (critères 27 à 29).

## Décision de Roch (7.12, 7 h 15) : natures supplémentaires et design

- **Les 29 natures supplémentaires sont prises en compte.** Il s'agit de N07 « dérivée » en seconde nature pour 29 références (ERA5, Copernicus DEM, WorldPop, GHSL, CMIP, FeenWay, HCP projections…). Elles cessent d'être « à part » : chaque référence porte une nature principale et, au besoin, des natures supplémentaires. Les deux sont en base, avec leur provenance (« prototype V4.1, retenue par Roch le 7 décembre 2026 »), exposées par l'API et affichées.
- **Comptes de l'axe Nature.** Chaque nature affiche le nombre de références qui la portent, à quelque rang que ce soit, puis la part en nature principale : N07 = 30 références, dont 1 en nature principale. Les autres comptes ne changent pas (N02 47, N03 3, N04 47, N05 6, N06 4, inconnue 1, N01 0). Le filtre Nature retient une référence si l'une quelconque de ses natures est sélectionnée (OU dans l'axe, §6.2). Les comptes sont lus via l'API, jamais codés en dur.
- **Design** : la maquette V4.2 validée (`analyses/concepts/maquette-source-v4.2-validee/`) reste la seule référence. La maquette « proposition » de 6 h 50 n'a plus valeur que de trace.

Pour SRC-2 (fiches) : la fiche fournisseur et produit, ainsi que le tableau des pistes de la fiche de donnée, affichent toutes les natures de la référence (la principale d'abord), chacune avec sa provenance, à côté du niveau de preuve.
