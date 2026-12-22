# F11.4-R5 — Bilan avant activation

La publication du métré classé reste désactivée. Une décision du coordinateur après la contre-revue de C est nécessaire pour l’ouvrir. Les chiffres ci-dessous viennent des témoins de test. Ils ne fournissent aucun prix ni aucune quantité par défaut.

## Ce que donnerait le chiffrage

| Témoin | Quantité évaluée | Montant de l’aperçu | Motif ou condition |
| --- | --- | --- | --- |
| Plateau créé par le groupement natif, origine enregistrée | 1 m² | 10 CHF | Prix du bordereau témoin |
| Couche directement attestée ou mur natif, surface | absente | absent | Surface de mur non qualifiée |
| Copie historique rendue unique ou couche historique décalée sans preuve directe | absente | absent | Provenance non prouvée |
| Plateau historique indiscernable, y compris homonyme ou avec alias dans le mur | absente | absent | Provenance non prouvée |
| Catégorie mixte de deux plateaux, un seul prouvé | 1 m² sur le seul plateau prouvé | 10 CHF | Le second poste reste exclu, sans quantité ni montant |
| ID recréé après suppression | aucune affectation héritée | aucun poste hérité | Ancien chemin conservé comme orphelin jusqu’au détachement ou au reclassement explicite |
| Recette d’aperçu de deux volumes | 120 m³ sur le seul volume évalué | 138 CHF | Prix témoin de 1,15 CHF/m³, autre volume exclu |

Un chevauchement de classement, une grandeur absente, un support non solide, une orientation incohérente ou une relation entre coques non qualifiée restent des motifs d’exclusion selon l’unité. Un prix absent ou une unité incompatible empêche de calculer le montant. Un total entièrement non évalué reste absent. Une ligne non classée ne rejoint pas le devis.

> Depuis le 22 décembre 2026, une surface est celle de la classe de l'objet, et non la somme de ses faces : voir [Surfaces par définition](f11-4/HANDOFF.md#surfaces-par-définition-22-décembre-2026).

## Limites et vérification

Le noyau enregistre l’opération de groupement à sa création. La lecture, le renommage et le classement ne confèrent aucune preuve rétroactive. Les surfaces des anciens groupes sans preuve restent exclues même après regroupement. Le contrôle vise les m² du métré classé et ne modifie ni la géométrie ni le métré brut. La commande d’attestation explicite reste au backlog F11.4.

Les témoins figurent dans `metre-classe-chiffrage.test.ts`, `metre-classe-recyclage.test.ts` et `metre-classe-csv.test.ts`. La recette `planche-chiffrage-classe.mjs` vérifie l’aperçu sans publication. Le serveur conserve le refus HTTP 409 `publication_classee_desactivee` dans `sandbox-chiffrage-estimatifs.ts`.
