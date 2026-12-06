# Recette proposée sur #705

Base lue le 5 décembre 2026 : `68ab1d5daa3cf112c2276a9e46521818298f53a2`, tête de #705 au relevé. Le checkout disponible est au commit `b446dbe86e64ade2e1fde7c205862c81623f2c28`. Le fetch HTTPS dans un dépôt temporaire a expiré après 12 secondes. La comparaison GitHub entre ces SHA énumère 14 fichiers (trois commits). Reconstitution sur un index temporaire issu du premier SHA : les 14 fichiers ont été lus à la tête exacte et leurs 14 identifiants de blobs vérifiés par git hash-object. Arbre de cet index : `195092c022bfced432f29da12b8d46c243e2a8de`. Le dossier /workspace/cg-d mentionné dans la passation 7441455026 est absent de cette machine. Les scénarios ont été écrits contre les sélecteurs de la source HTML vérifiée et les contrôles précédents ont été repris depuis leurs fichiers locaux vérifiés.

## Exécution

Depuis la racine de Fadi avec Node 24 et la dépendance playwright du projet. Extraire les octets UTF-8 du commentaire 7441297895 de #692 situés entre les lignes de cinq accents graves, en conservant le LF final. Le runner exige l’empreinte originale avant de lancer Chromium.

```sh
export COLORGRAM_HTML=/chemin/vers/Fadi-GeoData-Colorgram.html
# Facultatif pour utiliser Chromium système au lieu de celui de Playwright.
export CHROMIUM_PATH=/usr/bin/chromium
node --test apps/web/e2e/colorgram/*.test.mjs apps/web/e2e/colorgram/*.playwright.mjs
```

Preuve locale : Node 24.22.3, Playwright 1.62.1 fourni par l’environnement (le lockfile Fadi déclare 1.56.0), Chromium 156.0.8078.79. Cinq tests appellent le modèle TypeScript réel de #705. Vingt-cinq tests vérifient les fixtures et les contre-exemples d’oracle. Dix-huit scénarios Playwright exercent le DOM et le stockage d’origine de la maquette (T1–T17 et viewport mobile). Un scénario Playwright contrôle la livraison des trois réponses à un double. Le navigateur charge la source via interception locale sans serveur tiers. Tests du moteur cartographique, API et stockage multi-comptes en production, backend de calcul et Studio restent à brancher. Aucun résultat des six anciens contrôles de prototype n’est ajouté.

## Observations pour CG-C et CG-E

- PageGeoData.tsx:595 regroupe toutes les zones avec properties.id ; :631 transmet la collection. carte/moteur-maplibre.ts:331 alimente gd-zones. Le calque gd-zones-contour (:509) utilise un filtre géométrique Polygon. Mesurer A et B indépendamment. Proposer à Claude une expression de peinture conditionnelle par ID conservant la couleur initiale ailleurs ou un overlay ciblé par géométrie et ID. Restreindre le calque partagé à A masquerait B. Capturer la sélection C, le territoire D et les deux légendes, y compris si aucun contour n’est éligible.
- PageGeoData.tsx:673 appelle sansColorationThematique lors du chargement. composition-ops.ts:112 ramène les anciens styles thématiques au mode simple #2b8cbe. La coloration analytique préexistante D-GD-55 et sa légende ont un chemin distinct (composition-ops.ts:177 et consultation.tsx:481). Tester ces deux états séparément et conserver les classes, données raster, graphiques, valeurs et légendes. L’arbitrage D-GD-55 reste chez Claude.
- D-GD-15/46 : observer les peintures et tuiles fournisseur, l’attribution et les couches d’export autorisées. Capturer avant/après la géométrie, la caméra, la sélection, le terrain, la révision figée Studio et la clé et le nombre d’appels Compute.
- CG-C : deux comptes sur la même carte et une deuxième carte pour le premier compte. Tester rechargement et droits via deux sessions authentifiées. Vérifier séparément brouillon, appliqué, version enregistrée et palettes privées.
- Course R/B/R : même ID de zone A ; le polygone s’élargit à chaque demande. Les couleurs du contour et les identifiants de style sont distincts de l’identité de la requête. Les révisions sont vérifiées par resolvePalette de #705. Les réponses 3, 2, 1 sont libérées explicitement, sans temporisation. Le test vérifie les deux captures après chaque réponse. Le garde défectueux par style accepte la géométrie de la demande 1 à la dernière livraison. Le témoin négatif vérifie le motif précis de l’échec.
- Première étape d’intégration : relier la capture 2D/3D du pilote aux deux rendus CG-E et au transport différé réel, puis rejouer la séquence sur la zone autorisée par Claude. La section 11 et l’ordre #687 ne sont pas présumés validés ici.

Sources : [demande de Claude](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7442139921), [contrat](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7441297231), [maquette](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7441297895), [base](https://github.com/RachEma-ux/Fadi/commit/68ab1d5daa3cf112c2276a9e46521818298f53a2).
