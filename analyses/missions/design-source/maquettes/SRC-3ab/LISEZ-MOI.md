# SRC-3a · Visa du contexte territorial dans Source

Proposition française du 7 décembre 2026 pour les quatre sections de Source et son volet « Contexte territorial ». À 390 px, la carte reste au-dessus du volet. La disposition reprend les écrans 1 et 5. [Maquette V4.2 validée](https://github.com/RachEma-ux/Fadi/tree/9e9228d5ca9d205eddcbd5c43cc31d464774b9f2/analyses/concepts/maquette-source-v4.2-validee)

| État | Bureau, 1440 × 900 | Mobile, 390 × 844 |
| --- | --- | --- |
| Contexte non évalué et fond externe | [Capture](bureau-contexte.png) | [Capture](mobile-contexte.png) |
| Proposition après « Cadrer le site privé » | [Capture](bureau-fond-neutre-proposition.png) | [Capture](mobile-fond-neutre-proposition.png) |
| Cadrage simulé après activation du fond neutre | [Capture](bureau-fond-neutre-actif.png) | [Capture](mobile-fond-neutre-actif.png) |

« Annuler » et Échap ferment le dialogue, conservent l’emprise et ramènent le focus sur « Cadrer le site privé ». « Activer le fond neutre et cadrer » applique d’abord le fond neutre, puis simule le cadrage. Le bouton « Unité territoriale » rétablit le contexte non évalué et conserve le fond neutre.

Les informations de contexte et les quatre sections affichent « Non évalué » quand la donnée est absente. « Blocs non définis » signale l’absence de découpage qualifié et le mode Bloc reste désactivé. Le bouton « Contexte » reprend le pictogramme `NIVEAUX` de `BarreTerritoriale.tsx`. Le fond et la caméra sont schématiques. Le prototype utilise uniquement des états d’interface, sans territoire, référence de source, valeur métier ou géométrie de site.

Les contrôles Playwright sous Chromium ont vérifié les quatre sections et leurs états vides, l’ordre entre application du fond et cadrage, la navigation clavier, le retour du focus, la disposition et l’absence de requêtes HTTP du prototype. Les six captures correspondent à 1440 et 390 px. Le repli a aussi été vérifié à 320 px.

La recette d’intégration après PR-S3 vérifie le retrait effectif des tuiles externes avant le cadrage privé, l’absence d’appel externe autour de cette transition et l’attente si le statut du site ou le fond reste inconnu. Elle complète la recette P.118.
