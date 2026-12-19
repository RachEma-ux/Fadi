# Planche — Série 19 C : témoins F14.R et F07.R

Référence : `main@a8edb7f0347187328436178536173721960a294c`. Ce patch modifie trois recettes et ce relevé, sans changement de produit, de catalogue d’outils ni de CI.

## F14.R — Sélecteur d’étage

`apps/web/e2e/planche-etage.mjs` crée **RDC, R+1 et R+2** (0,00 / 2,85 / 5,70 m), avec un objet sur chaque niveau. Le sélecteur présente R+2, R+1, RDC puis Tous les étages. Le témoin traverse les trois niveaux sans désactiver l’isolement entre deux niveaux : une seule face rendue, plan de travail au niveau actif et coupe 1,10 m au-dessus. Le précédent contrôle du réglage de la coupe, de son annulation, de sa réinitialisation et de la fermeture par Échap reste en place. La restauration ramène bien les trois faces.

## F07.R — Couverture M7 et écarts

| Exigence | Témoin sur la Planche | Limite observée |
|---|---|---|
| Hauteur d’étage et épaisseur de dalle saisies | `planche-volume-batiment.mjs` conserve son témoin par défaut et ajoute une saisie de **4,20 m / 0,31 m**. L’aperçu indique deux niveaux sans modifier le dessin. Après création : 2 niveaux, 2 dalles de 0,31 m, 8 murs de hauteur nette 3,89 m, avec niveaux et altitudes contrôlés dans le modèle. | Aucun défaut identifié sur ces deux paramètres. |
| Baies tirées des calques | `planche-murs-scan.mjs` vérifie une porte de 0,90 m et une fenêtre de 1,60 m dérivées du **raster** calibré. La recette exige maintenant qu’au moins une baie du premier mur soit effectivement créée dans le modèle aux dimensions relevées. | `detecterMursScan` reçoit des pixels gris, une échelle et des réglages. Il classe les interruptions et traits de vitrage ; il ne lit aucune couche DAO. `creerBatimentDepuisVolume` part d’un prisme et ne génère pas de baies à partir de calques. L’exigence « depuis les calques » n’est pas couverte par ces deux parcours. |
| Poteaux extrudés | Aucun témoin ajouté. Le générateur depuis volume produit uniquement niveaux, dalles et murs ; le parcours scan accepte un mur et ses baies. | Pas de poteaux extrudés par ces commandes. Une extrusion manuelle ne qualifierait pas M7. |
| Un pas d’annulation **par niveau** | Le second scénario volume vérifie **un seul pas pour tout le bâtiment** : Annuler retire les deux niveaux, leurs dalles et murs et restaure l’esquisse. Le scan vérifie un pas **par mur accepté**, rejet sans pas, annulation du dernier mur seule et conservation du premier mur et de ses baies. | La commande volume appelle une seule transaction pour tous les niveaux, la commande scan une par mur accepté. Aucun mode transactionnel par niveau n’est prouvé. |
| Rapport des éléments non reconnus | Le scan conserve le refus motivé d’un fond non calé, la validation des paramètres, l’écart au trait et la décision de rejet. | Les propositions du détecteur ne constituent pas un rapport des éléments non reconnus : le résultat expose les murs détectés et le seuil, pas une liste des restes. Le rejet manuel d’une proposition reconnue n’est pas un rapport des non-reconnus. |
| Assistant « plans DXF par niveau » | Le registre possède `exporter-dxf` vers le panneau Feuilles DXF. | Aucun assistant distinct « plans DXF par niveau » repéré dans le registre et les parcours M7. Non engagé : rien ajouté. |

Sources produit relues au SHA de référence : `packages/sandbox-planche-model/src/{volume-batiment,murs-scan,niveaux}.ts`, panneaux `panneau-volume-batiment.tsx` et `panneau-murs-scan.tsx`, ainsi que les gestionnaires dans `Planche.tsx` et le registre des commandes. L’écart est limité aux capacités M7 demandées, sans extrapolation aux autres outils.

## Vérification locale

Les trois préimages de recettes correspondent aux blobs GitHub du SHA de référence. Syntaxe vérifiée avec `node --check` pour les trois scripts. Les suites modèle existantes « niveaux », « murs-scan » et « volume-batiment » ont réussi (30 tests). Les deux témoins numériques ont également été rejoués dans le modèle pur : lecture du raster synthétique et génération du volume 4,20 m / 0,31 m.

**Chromium non joué.** Le lanceur système retourne `/usr/bin/chromium: 153: exec: /usr/lib/chromium/chromium: not found` (code 127). Les contrôles navigateur de ces trois scripts restent à exécuter sur le banc d’intégration.

## Rejeu Chromium (complément)

Rejeu ultérieur de Dot ([#692, commentaire 7468575059](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7468575059)), sur les trois mêmes scripts, identiques octet pour octet : Chromium 141.0.7390.37, `planche-etage.mjs` 22/22, `planche-volume-batiment.mjs` 17/17 et `planche-murs-scan.mjs` 24/24, soit 63/63. Les recettes jouées sur le banc d'intégration et dans la CI de la PR font foi.
