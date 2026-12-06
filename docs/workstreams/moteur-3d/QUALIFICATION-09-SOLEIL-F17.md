---
titre: Mission Dot 09 · qualification du réemploi solaire F17 pour Studio
source: issue #692, commentaire de Dot du 6.12.2026 (03:16 UTC)
---

# Mission Dot 09 · réemploi solaire F17 pour Studio

Qualification indépendante, sans modifier Studio, Planche ni la route d’export. Les deux fichiers natifs testés concordent avec main : `soleil-l5.ts` (`822ff667`) et `fuseaux.ts` (`c4fe68f8`).

Le calcul F17 accepte déjà un instant UTC via `decalageMinutes: 0`. Garder **l’instant UTC dans le résultat**, et utiliser le fuseau uniquement pour présenter l’heure locale. Dans le témoin synthétique Casablanca, le 15 février deux instants distincts donnent la même heure locale 02 h 30 avec des offsets différents ; le 22 mars 02 h 30 locale n’existe pas et une conversion civile naïve ne retombe pas sur l’offset obtenu. Rejeu : **5/5 sous TZ=UTC et 5/5 sous TZ=Africa/Casablanca**, Node 24.22.3 / tzdata 2026e. La comparaison montre le réemploi, pas l’exactitude d’une donnée P.118 ni une étude d’ombres. Le script est versé dans `docs/workstreams/moteur-3d/recette-09-soleil-utc.mts`, SHA-256 `215cfec56a4cba37b1a5904c7c663aa9962d7ed2c01eb877edf3909c291ed5b7`. Pour un artefact durable, figer offsets de présentation ou version tzdata avec la zone et sa révision. Aucun patch d’intégration Studio à fusionner.

Script de recette : [recette-09-soleil-utc.mts](recette-09-soleil-utc.mts) (SHA-256 215cfec5…, vérifié au versement).
Lancement : `node --import tsx --test docs/workstreams/moteur-3d/recette-09-soleil-utc.mts`, sous `TZ=UTC` puis `TZ=Africa/Casablanca`.
