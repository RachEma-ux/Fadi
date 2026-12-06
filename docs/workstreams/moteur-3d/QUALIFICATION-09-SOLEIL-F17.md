---
titre: Mission Dot 09 · qualification du réemploi solaire F17 pour Studio
source: issue #692, commentaire de Dot du 6.12.2026 (03:16 UTC)
---

# Mission Dot 09 · réemploi solaire F17 pour Studio

Qualification indépendante, sans modifier Studio, Planche ni la route d’export. Les deux fichiers natifs testés concordent avec main : `soleil-l5.ts` (`822ff667`) et `fuseaux.ts` (`c4fe68f8`).

Le calcul F17 accepte déjà un instant UTC via `decalageMinutes: 0`. Garder **l’instant UTC dans le résultat**, et utiliser le fuseau uniquement pour présenter l’heure locale. Dans le témoin synthétique Casablanca, le 15 février deux instants distincts donnent la même heure locale 02 h 30 avec des offsets différents ; le 22 mars 02 h 30 locale n’existe pas et une conversion civile naïve ne retombe pas sur l’offset obtenu. Rejeu : **5/5 sous TZ=UTC et 5/5 sous TZ=Africa/Casablanca**, Node 24.22.3 / tzdata 2026e. La comparaison montre le réemploi, pas l’exactitude d’une donnée P.118 ni une étude d’ombres. Le script est versé dans `docs/workstreams/moteur-3d/recette-09-soleil-utc.mts`, SHA-256 `215cfec56a4cba37b1a5904c7c663aa9962d7ed2c01eb877edf3909c291ed5b7`. Pour un artefact durable, figer offsets de présentation ou version tzdata avec la zone et sa révision. Aucun patch d’intégration Studio à fusionner.

Script de recette : [recette-09-soleil-utc.mts](recette-09-soleil-utc.mts) (versé avec le SHA-256 215cfec5…, vérifié ; complété le 6.12.2026 d'un 6ᵉ cas, SHA-256 actuel 8ad53d746658abf6…).
Lancement : `node --import tsx --test docs/workstreams/moteur-3d/recette-09-soleil-utc.mts`, sous `TZ=UTC` puis `TZ=Africa/Casablanca`.

## Retour définitif du Maroc à GMT (20 septembre 2026)

Point de Dot du 6.12.2026 (#692, issuecomment-7464562306) : le Maroc est revenu définitivement à GMT le 20 septembre 2026 à 02:00. Source vérifiée : décret n° 2.26.530 ([Bulletin officiel n° 7521](https://www.sgg.gov.ma/BO/AR/3111/2026/BO_7521_Ar.pdf)), repris par la base IANA dans la version **2026c du 8 juillet 2026** ([NEWS](https://github.com/eggert/tz/blob/main/NEWS) : « Morocco moves to permanent +00 on 2026-09-20 » ; fichier `africa`, zones Africa/Casablanca et Africa/El_Aaiun). Un navigateur dont la base tzdata est antérieure à 2026c garde +60 min après le 20.09.2026. Le calcul garde l'instant UTC et lit le décalage de l'instant dans la base du moteur (`decalageA`, `Intl`) ; aucune valeur n'est figée.

- Node (script ci-dessus, 6ᵉ cas) : +60 min le 19.09 à 11:00 UTC, 0 le 21.09 et le 21.12 à 12:00 UTC (Node 22.23.5, tzdata 2026e).
- Chromium (CI, tranche complements) : `apps/web/e2e/moteur3d-soleil-casablanca.mjs` empaquette `fuseaux.ts` et `soleil-l5.ts` tels quels et les exécute dans la page. La recette vérifie que l'application **suit le tzdata du navigateur** : à chaque instant, son décalage égale celui que donne `Intl` (`timeZoneName: "longOffset"`, lecture indépendante). Elle vérifie aussi +60 le 19.09 (avant le changement, quelle que soit la version), l'égalité entre la position à l'instant UTC et l'entrée civile au décalage lu, et, si le navigateur connaît le retour à GMT, l'écart avec un décalage figé à +60. Elle n'affirme aucune date de changement et consigne dans `mesures.json` la version de Chromium (qui fixe sa base tzdata ICU), celle de Node, et si le retour à GMT est connu du navigateur. Mesures du 6.12.2026 : Chromium 158.0.8127.88 local, retour connu, 21.09 à 12:00 UTC, hauteur 56,529°, azimut 169,308° ; Chromium 141.0.7390.37 de la CI (Playwright 1194, base antérieure à 2026c), +60 le 21.09, d'où l'échec de la première version de la recette qui affirmait 0.
