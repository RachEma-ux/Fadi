# Studio 05 : écarts entre la maquette approuvée et l'application

Relevé du 25 décembre 2026. Référence : `Studio/05 Analyse de sites de projets/Fadi-05-Reference-Manifest.json` et le plan
d'implémentation du même dossier. Ce document constate et recommande ; la décision revient au coordinateur.

| Demande | Maquette | Application | Raison connue | Recommandation |
| --- | --- | --- | --- | --- |
| STU-128, fond | `#0e0e0f` | `#161616` | `b0d7c2a21` : couleurs ramenées à celles déjà employées dans Fadi, écart de 15 au plus par canal, pour respecter le plafond de dispersion | Garder l'application |
| STU-128, accent | `#e8802e`, contraste 6,94 sur son fond | `#d9822b`, contraste 6,19 | Même commit | Garder l'application (seuil AA : 4,5) |
| STU-128, texte | `#eceae6`, contraste 16,06 | `#e9ebe6`, contraste 15,07 | Même commit | Garder l'application |
| STU-128, texte effacé | `#555552`, contraste 2,58 | Non repris | Sous le seuil AA | Garder l'application |
| STU-128, seuils de mise en page | 820 px et 1 500 px | 850 px et 1 600 px | Même commit | Garder l'application |
| STU-129, Inter 400, 600, 700, 800 | Police servie avec la page | Nommée dans la feuille de style, non servie : Arial ou la police du système la remplace si l'appareil ne l'a pas | Aucune décision écrite trouvée | Servir Inter et Geist Mono avec Studio 05, dans un petit lot séparé, licence notée |
| STU-129, Geist Mono 400 | Police servie avec la page | Même situation | Aucune décision écrite trouvée | Même lot |
| STU-196, historique du Colorgram | 40 instantanés | 80 | Limites de GeoData, visées par le coordinateur ([ASP-L06](../ASP-L06/STATUS.md)) | Clore |
| STU-196, palettes gardées | 20, nom de 60 caractères | 200, nom de 80 caractères | Même visa | Clore |
| STU-196, cartes du récit | 24 | 24 (`MAX_CARTES_RECIT`) | Aucun écart | Clore |
| STU-126, écart de 0,5 % au plus par région | Mesuré contre la maquette | Jamais mesuré | Les sections pliées par défaut (22 décembre 2026) et les réponses réelles du serveur changent la mise en page | Prendre pour référence les captures de l'application acceptée, pas la maquette |

## États de référence GS-01 à GS-16 (STU-117)

La maquette HTML d'origine (14,6 Mo) n'est pas dans le dépôt : seule son empreinte l'est. Les captures ci-dessous sont celles
de l'application, produites par les recettes.

| État | Recette qui le montre aujourd'hui | Manque |
| --- | --- | --- |
| GS-01 à GS-05, globe | `studio05-globe.mjs` | Capture nommée par état |
| GS-06, GS-07, Cadrer et Données | `studio05-anglais.mjs`, `studio05-reel.mjs` | Scénario B, trois cartes filtrées |
| GS-08, familles 03, 09 et 11 | `studio05-anglais.mjs`, `studio05-accessibilite.mjs` | Aucun |
| GS-09, partiel, périmé, refusé, erreur | `studio05-renvois-et-motifs.mjs`, `studio05-anglais.mjs` (couches retirées) | Capture nommée par état |
| GS-10, GS-11, Comparer et Présenter | `studio05-analyse-sites.mjs`, `studio05-anglais.mjs` | Aucun |
| GS-12, récit vide puis trois cartes | `studio05-recit.mjs` | Aucun |
| GS-13, Livrer | `studio05-reel.mjs` | Aucun |
| GS-14, fichier HTML et impression | `studio05-droits-export.mjs`, PDF relus | Aucun |
| GS-15, aide et boîtes | `studio05-accessibilite.mjs`, en partie | Aide et images (lot E44) |
| GS-16, téléphone 390 × 844 | `studio05-anglais.mjs` | Aucun |

La série complète, une capture par état et par langue, se prend une seule fois, quand les lots E43 à E47 sont réunis : ils
changent le globe, l'aide, le soleil et les variantes.

## Projet privé de référence (STU-282)

Il se rejoue à la main en préproduction, après la mise en ligne des lots E43 à E47, avec le compte qui le possède. Aucune pièce,
position ni capture n'entre dans le dépôt ni dans la CI ; le compte rendu dit seulement les étapes réussies ou refusées.
