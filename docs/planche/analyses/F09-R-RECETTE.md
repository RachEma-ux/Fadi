# F09.R — Recette des dix entrées « site » de C3

20 décembre 2026, Zurich · [Visa et périmètre](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7895310356) · base `465f026cc05e5aae2123922305119eb33c3aabf3`. Stock sans écart par rapport à cette base. C3.1 provient de #614 et #671, C3.2, C3.3, C3.6 et C3.7 de #836. Recette locale uniquement, sans modification du produit.

**Trois entrées vérifiées sur données réelles et sept sur témoins synthétiques.** Les cinq écarts historiques de #671 ne se reproduisent plus dans les conditions ci-dessous. Deux écarts sont à instruire, la provenance invisible sur la copie publique et le calage d’une limite par rapport au nord vrai. Le statut indique le type de preuve, sans présumer la conformité.

## Périmètre des preuves

| Entrée | État | Observation et limite |
|---|---|---|
| D6-F8-040 · terrain GeoData | vérifiée sur données réelles | Tuile Benslimane identifiée ci-dessous, groupe verrouillé, 2 501 points et 4 800 triangles. |
| D6-S-005 · altitude au point | vérifiée sur données réelles | Même tuile, quatre lectures et contrôle GDAL. Survol et clic au centre en français sur bureau. |
| D6-S-009 · grille | vérifiée sur données réelles | Même tuile, 35 puis 12 cotes. Le zéro et le système vertical sont conservés. |
| D6-F8-041 · fusion | vérifiée sur témoin synthétique | Levé JSON local et profil public simulé. Référence incompatible refusée, écarts de +2 m, fusion verrouillée et annulable. Aucun levé réel documenté avec contour ordonné. |
| D6-F8-022 · parcelle | vérifiée sur témoin synthétique | Essai-01, rectangle cadastral fourni par la recette, aire recalculée 24 m². Aucune parcelle cadastrale réelle fournie. |
| D6-F8-023 · emplacement | vérifiée sur témoin synthétique | Position de test préremplie puis appliquée. Le couple parcelle et position de la fixture est artificiel. Aucune transformation cadastrale réelle déduite de ce couple. |
| D6-F8-058 · limite | vérifiée sur témoin synthétique | Contour explicite, contrôle des axes et refus des repères inconnus. Voir écart de calage. Pas de contour réel. |
| D6-F8-096 · objet situé | vérifiée sur témoin synthétique | Insertion du dessin de test, différence de zéros +3 m et archive unique. Contrôle indépendant des origines ci-dessous. Aucun objet réel géoréférencé fourni. |
| D6-F20b-014 · partage de capacité | vérifiée sur témoin synthétique | Copie immuable servie par une route simulée, variante et sources lisibles, aucune écriture. Essai complémentaire avec le terrain réel. Pas de lien émis sur un projet réel. |
| D6-F20b-012 · variantes | vérifiée sur témoin synthétique | Contrôle de la mesure contre une règle de test sourcée. Aucune règle locale authentifiée disponible. La capacité réelle reste non évaluée. |

## Source et chaîne locale

Fiche [Copernicus DEM GLO-30 N33 W008](../../geodata/terrain/copernicus-glo30-n33-w008.json), DOI 10.5270/ESA-c5d3d65. MNS, sursol avec bâtiments et végétation. EPSG:4326 horizontal et EGM2008 (EPSG:3855) vertical. Qualité non évaluée. Aucun usage comme levé cadastral ou terrain nu.

> © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. Produced using Copernicus WorldDEM-30. Copernicus Digital Elevation Model (DEM) accessed from https://registry.opendata.aws/copernicus-dem.

Téléchargement direct à l’URL de la fiche, 28 534 569 octets. SHA-256 du GeoTIFF brut identique à la fiche pour les trois contrôles réels.

```text
ad851fa4f38b3abaab5d960fc69f8ee6e1fc5534d8807b8ec06940b85f8be65f
```

Base PostGIS 16-3.4 jetable sur boucle locale, volume terrain distinct. Import par la commande GeoData, quarantaine pour NoData inconnu. GDAL 3.10.3, 3 600 × 3 600 cellules Float32, 100 % de valeurs valides selon gdalinfo -stats. Ce constat ne certifie pas la précision du MNS. Levée locale motivée, traitement (28 149 lignes de courbes à 10 m), décision et publication locales. Version de cet essai `gdtv_399968a7-b911-4edd-af71-0e0b5971c57c`. Pas natif de 1 seconde d’arc, 30,8093 m dans les métadonnées. L’échantillonnage à 2 m n’améliore pas cette résolution.

Dans Chromium, montage éphémère de SandboxPlanche comme dans la recette C3 site. Pour le rejeu manuel, les deux routes point et profil ont appelé directement altitudePoint et profilTerrain de services.ts sur cette base et ce volume, avec les paramètres envoyés par la Planche. Réponse profil remappée comme dans routes/geodata/terrain.ts. Les altitudes viennent du service local. Ce montage ne teste ni le transport HTTP de production ni ses autorisations. Aucune préproduction. Attentes sur l’état du modèle ou du panneau, sans pause fixe.

## Rejeu de #671

1. **Zéro.** Centre d’essai non consigné ici (dépôt public), nord du dessin à 0°, zéro saisi à 277,00 m. Le survol donne 276,55 EGM2008 et −0,45 m. La cote posée par clic conserve altitudeZero = 277 et systeme = EGM2008. Sur une copie du MNS avec altitude d’emplacement de test à 410 m, la cote centrale de la grille conserve le zéro 277 et affiche « ≈ +276,55 EGM2008 ». Le test modèle vérifie aussi le cas sans emplacement.
2. **Référence.** Cotes et panneau reprennent EGM2008. Aucune mention NGF imposée dans le libellé observé. Le champ interne de référence du clic reste « ngf ». Sur les métadonnées réelles, controlerReferences refuse NGF-IGN69 (vertical-different) et accepte EGM2008.
3. **Couverture.** Avec MNT sélectionné, le panneau indique qu’un MNS couvre le lieu. Sélection du MNS puis chargement.
4. **Libellés.** Ouest affiché, qualité non évaluée, acquisitions TanDEM-X 2011–2015 en texte libre et introduction spécifique au sursol. Attribution présente dans le panneau de travail.
5. **Comptes.** Emprise 120 × 80 m, pas 2 m. Les 41 profils contiennent 2 522 échantillons bruts. Après dédoublonnage des extrémités, 61 × 41 points, 60 × 40 × 2 triangles et zéro lacune. Grille à 20 m, 7 × 5 cotes, aucune des six omissions historiques. Remplacement à 40 m, 4 × 3 cotes. Toutes conservent le zéro et la référence. Aucun échec JavaScript observé en français et anglais à 1 280 et 390 px.

### Calcul indépendant

Pour chaque XY en mètres, transformer vers EPSG:4326 par GDAL en ordre longitude, latitude à partir du Mercator transverse local ci-dessous. Inverser la géotransformation du raster brut, retrancher un demi-pixel par axe pour viser les centres, puis pondérer les quatre voisins par le produit des poids linéaires en colonne et en ligne. Comparer à altitudeTerrainSite + zéro et non à la valeur arrondie du zéro.

```text
+proj=tmerc +lat_0=<latitude du centre> +lon_0=<longitude du centre> +k=1 +datum=WGS84 +units=m
```

| X, Y (m) | GDAL et interpolation indépendante (m) | Planche (m) |
|---|---:|---:|
| 0, 0 | 276,55035 | 276,55033 |
| −60, −40 | 273,83800 | 273,83804 |
| 60, −40 | 272,92710 | 272,92708 |
| 24, 34 | 267,24180 | 267,24182 |

Accord au centimètre pour les quatre lectures. La comparaison porte sur la restitution du même fichier. Elle ne mesure pas l’erreur par rapport au terrain physique.

## Parcelle, levé, insertion et capacité

- **Levé.** Le panneau attend un JSON local, contour et points intérieurs, altitudes absolues, source et référence verticale. Le seul essai disponible reprend le triangle explicite de planche-c3-site.mjs, 414 m contre 412 m, zéro 410 m. Aucun CSV converti, aucun contour reconstruit. Le raccord sur levé réel reste non évalué.
- **Parcelle.** Recalcul par somme des produits croisés des sommets du témoin EPSG:26191, de (500 000, 300 000) à (500 008, 300 003). Aire de 24 m² contre 23 m² déclarés, écart +1 m² conforme à examinerLimite. La position du site simulé est lue séparément.
- **Insertion.** Pour le vecteur de contrôle ci-dessous, placementSite avec deux nords et deux zéros identiques donne (39,67869, 20,66436) m, décalage vertical nul. Sans référence verticale source, placement refusé. Le test Chromium distinct avec zéros de 413 et 410 m constate +3 m.
- **Capacité.** Le témoin de planche-c3-urbanisme.test.ts compare 6 m au maximum de test de 5 m, soit un dépassement de 1 m. Les unités incompatibles, sources vides et mesures absentes restent non évaluées. Dans la copie de consultation, les deux valeurs et les deux sources sont visibles, sans champ modifiable. Ces valeurs ne constituent aucune prescription.

## Écarts à instruire, sans correctif

### D6-F8-058 · orientation et échelle d’une limite

Le centre d’essai est projeté par GDAL en EPSG:26191, coordonnées non consignées ici. Sur ce point et sur le point déplacé de 40 m est et 20 m nord dans la grille Lambert, le retour projeté → WGS 84 → local → WGS 84 → projeté laisse 2,14 mm, sous 1 cm. Le contrôle direct met pourtant en évidence un risque de décalage.

| Transformation du témoin | X, Y locaux (m) | Distance au point GDAL |
|---|---|---:|
| GDAL depuis le second point projeté, centre non arrondi | 39,67861 et 20,66444 | référence |
| axesQuadrillage, rotation 0° | 40 et 20 | 0,738 m |
| axesQuadrillage, rotation 359,06° (−0,94° normalisé) | 39,66651 et 20,65352 | 0,016 m |

Le témoin historique (39,682 et 20,663) est proche, sans être repris comme résultat. Le tracé applique les axes déclarés et conserve les longueurs. La rotation seule ne corrige pas l’échelle. Le panneau Limite contrôle le CRS mais ne guide pas la saisie de la convergence dans le point de base. Signaler ce risque de superposition avec le MNS. Ne pas appliquer une correction uniforme à d’autres sites. Aucun contour de Benslimane n’a été construit.

### D6-F20b-014 · provenance absente de la vue publique

Figer le dessin contenant le MNS avec la rubrique capacité puis charger la copie dans PageConsultation via une réponse locale simulée. Le groupe apparaît dans la vue 3D et la copie contient toujours le titre Copernicus, l’identifiant de version et EGM2008. En ouvrant le dossier, ni le titre de la source, ni sa référence verticale, ni son attribution ne sont visibles. Constat dans les quatre combinaisons langue et largeur. La capacité sans règle est bien non évaluée et aucune écriture réseau n’est observée. Il s’agit d’un écart de présentation par rapport au plan de recette, sans perte prouvée dans les données.

## Rejeu des témoins synthétiques

Depuis la racine avec les dépendances du projet et Chromium installés, fournir CHROMIUM_PATH si nécessaire.

```sh
node apps/web/e2e/planche-c3-site.mjs
node apps/web/e2e/planche-c3-consultation.mjs
node apps/web/e2e/planche-c3-urbanisme.mjs
(cd packages/sandbox-planche-model && ../../node_modules/.bin/vitest run terrain-site planche-c3-leve planche-c3-parcelle planche-c3-consultation planche-c3-urbanisme variantes --maxWorkers=1)
```

Les deux premières recettes sont étendues sur place. La première double volontairement le dernier point de chaque profil synthétique, vérifie les comptes, les cotes et deux annulations. La seconde inclut une variante sourcée dans le dossier en lecture seule. Les trois appels figurent déjà dans la CI, lignes 1384, 1409 et 1414 de la base. La fonction e2e_defaut de deploy/preprod/fadi-preprod les restitue tous les trois. Aucun téléchargement réel en CI. Les contrôles sur le raster et la copie publique du MNS restent manuels.
