# Contexte GeoData de P.118 par OpenStreetMap

Le lot fournit la couche de voirie `osm-p118-voirie` pour l'emprise de P.118. Il réutilise l'archivage, la préparation et la publication de référence de GeoData. [Décision et extrait vérifié](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7897968530)

| Source et thème | État | Preuve et limite |
| --- | --- | --- |
| OpenStreetMap, voirie | Couche qualifiable | 25 voies entières, 433 nœuds distincts, base du `2026-12-21T00:44:36Z`. Largeur non évaluée pour chaque voie. |
| OpenStreetMap, bâti | Couverture source absente sur l’emprise | La requête `building` a renvoyé une réponse vide sur cette même base. Le contrôle du fournisseur sur une boîte plus large a donné des bâtiments. Cet état n'a pas de fiche de couche. |
| Overture | Non joué, lecteur Parquet absent | Publication `2026-12-16.0`, schéma `v2.1.0`. Le serveur d'acquisition a constaté l'absence de lecteur autorisé. |

La fenêtre Overpass WGS 84 est `[-7.325328, 33.703494, -7.313990, 33.712969]` dans l'ordre ouest, sud, est, nord. Le dossier fournisseur la rattache à la parcelle du corpus P.118 avec une marge de 500 m, après conversion depuis `EPSG:26191 sous hypothèse`. Cette hypothèse figure dans la description de la source et dans la provenance de la version GeoData. Les axes conservent l'ordre de leurs nœuds et toute leur longueur, y compris hors fenêtre. L'identifiant `way/<id>` conserve la référence OSM et `highway` le classement déclaré par la source.

Les données portent l'attribution « © les contributeurs d'OpenStreetMap ». Une base dérivée redistribuée conserve l'ODbL 1.0. Le manifeste conserve le service, l'horodatage de base, la fenêtre, les deux requêtes, les deux réponses et les empreintes. [Licence](https://opendatacommons.org/licenses/odbl/1-0/) · [Attribution](https://www.openstreetmap.org/copyright)

## Préparation et publication sur un banc

1. Vérifier l'archive reçue avec l'empreinte du commentaire source (`5c868655d27acc33cbba918b39fa3fbc55489d00186f659f86fe536104c13de6`). Après extraction des six fichiers attendus dans `extrait-recu`, jouer `sha256sum -c SHA256SUMS` dans ce dossier. L'empreinte de cet inventaire authentifié est `7f3c2486a3856d16c1d7ed52d06e66e4fd4e8da5357548e1ab35ef99033a060b`. [Archive de référence](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7897968530)
2. Générer le lot dans un dossier neuf depuis la racine du dépôt.

   ```sh
   python3 scripts/geodata/preparer_osm_contexte.py \
     --originaux ./extrait-recu --sortie ./lot-osm-p118 \
     --emprise=-7.325328,33.703494,-7.313990,33.712969 \
     --base-osm 2026-12-21T00:44:36Z \
     --hypothese-crs 'EPSG:26191 sous hypothèse' \
     --empreinte-inventaire 7f3c2486a3856d16c1d7ed52d06e66e4fd4e8da5357548e1ab35ef99033a060b
   ```

3. Sur une base PostGIS jetable déjà migrée et avec `GEODATA_IMPORT_AUTO=non`, ajouter le lot au dossier **complet** de sources du banc, `docs/geodata/sources/` ou `geodata-sources/` du bundle. Garder les anciens chemins d'archive dans le dossier d'inventaire. `--archiver` marque retirés les fichiers absents de l'inventaire complet. Utiliser un compte de préparation et un compte de publication habilités dans GeoData.

   ```sh
   npm run geodata:import-reference -w apps/api -- --archiver
   npm run geodata:import-reference -w apps/api -- --fiche osm-p118-voirie --preparateur "$gestionnaire_geodata"
   ```

4. Avant publication, vérifier les octets archivés et leur empreinte dans `geodata_fichiers`, la qualification et les contrôles de la version préparée. Confirmer les axes et leurs 470 occurrences de sommets, l'absence de réparation, les largeurs nulles et leur motif, ainsi que la provenance du CRS. Publier ensuite avec le compte habilité.

   ```sh
   npm run geodata:import-reference -w apps/api -- --fiche osm-p118-voirie --preparateur "$gestionnaire_geodata" --publier-par "$publieur_geodata"
   ```

5. Relire la version publiée, vérifier son immutabilité et relancer l'import pour constater son idempotence. La fiche GeoData expose les états du bâti et d'Overture dans la description de la source. Son adresse source désigne le service d'acquisition. Les pièces archivées permettent de relire l'extrait daté et sa requête exacte. La consultation de géométries de référence pour F09.9 relève de son propre contrat.

## Tests du connecteur

```sh
python3 -m unittest discover -s scripts/geodata -p 'test_osm_contexte_*.py'
```

Les tests utilisent des réponses OSM synthétiques identifiées. Ils couvrent l'identité des originaux archivés, la concordance de la fenêtre et de la date, les références de nœuds, la conservation des axes entiers, les largeurs absentes ou ambiguës, le résultat bâti vide et la stabilité de l'empreinte. `--temoin-synthetique` exige un manifeste portant la mention et génère la clé distincte `temoin-osm-voirie`.

La recette sur deux bases PostgreSQL 16.4 et PostGIS 3.4.3 jetables a vérifié les octets archivés, la publication par rôle, les refus de mutation et les réimports idempotents. La couche réelle et sa table répondent HTTP 200. Les 25 axes et 470 occurrences de sommets sont conservés sans réparation. Le témoin synthétique conserve ses trois axes et les distingue par une mesure explicite de largeur et deux absences motivées. Les deux bases ont été fermées après recette.
