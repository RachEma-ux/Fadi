# Contexte GeoData de P.118 par OpenStreetMap

Le lot fournit le connecteur qui prépare la couche de voirie `osm-p118-voirie` pour l'emprise de P.118 ; la fiche et le GeoJSON ne sont pas versionnés, ils se génèrent depuis l'archive de référence (section suivante). Il réutilise l'archivage, la préparation et la publication de référence de GeoData. [Décision et extrait vérifié](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7897968530)

| Source et thème | État | Preuve et limite |
| --- | --- | --- |
| OpenStreetMap, voirie | Couche qualifiable | 25 voies entières, 433 nœuds distincts, base du `2026-12-21T00:44:36Z`. Largeur non évaluée pour chaque voie. |
| OpenStreetMap, bâti | Couverture source absente sur l’emprise | La requête `building` a renvoyé une réponse vide sur cette même base. Le contrôle du fournisseur sur une boîte plus large a donné des bâtiments. Cet état n'a pas de fiche de couche. Sur une base où des bâtiments apparaissent dans l'emprise, le connecteur prépare toujours la voirie et déclare le bâti « présent dans la source, hors du périmètre de ce lot », avec leur nombre : aucune couche bâtie n'est préparée. |
| Overture | Non joué, lecteur Parquet absent | Publication `2026-12-16.0`, schéma `v2.1.0`. Le serveur d'acquisition a constaté l'absence de lecteur autorisé. |

La fenêtre Overpass WGS 84 est `[-7.325328, 33.703494, -7.313990, 33.712969]` dans l'ordre ouest, sud, est, nord. Le dossier fournisseur la rattache à la parcelle du corpus P.118 avec une marge de 500 m, après conversion depuis `EPSG:26191 sous hypothèse`. Le connecteur relit la mention de la parcelle dans le manifeste attesté et exige sa concordance exacte avec l'argument `--hypothese-crs`. La description de la source et la provenance GeoData reprennent cette mention. La publication et le schéma Overture sont repris lorsqu'ils figurent dans la pièce attestée. Les axes conservent l'ordre de leurs nœuds et toute leur longueur, y compris hors fenêtre. L'identifiant `way/<id>` conserve la référence OSM et `highway` le classement déclaré par la source.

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

4. Avant publication, contrôler la qualification de la version préparée, les axes et leurs 470 occurrences de sommets, l'absence de réparation, les largeurs nulles et leur motif, ainsi que la provenance du CRS. Préparer et publier explicitement l'édition au manifeste `/2` sur un banc qui contient un brouillon `/1`. Le GeoJSON fournit l'empreinte du manifeste normalisé. À la publication, la CLI et l'API vérifient que l'inventaire préparé correspond aux pièces du manifeste attesté. Elles comparent le rôle, le chemin et l'empreinte de chaque original, de l'inventaire des sommes du fournisseur et du manifeste lui-même. Le contrôle relit les pièces actives dans `geodata_fichiers`, calcule le SHA-256 des octets et garde les pièces verrouillées jusqu'au verdict de publication. Un inventaire incomplet ou divergent, ou une pièce absente, retirée ou altérée, déclenche un refus motivé et laisse la version en préparation. L'archivage protège les chemins adressés par empreinte et les originaux déclarés. Un original rectifié s'archive à un chemin distinct avec une nouvelle preuve. Une archive active dont les octets divergent exige une restauration contrôlée de la pièce.

   ```sh
   npm run geodata:import-reference -w apps/api -- --fiche osm-p118-voirie --preparateur "$gestionnaire_geodata" --publier-par "$publieur_geodata"
   ```

5. Relire la version publiée, vérifier son immutabilité et relancer l'import pour constater son idempotence. La fiche GeoData expose les états du bâti et d'Overture dans la description de la source. Son adresse source désigne le service d'acquisition. Les pièces archivées permettent de relire l'extrait daté et sa requête exacte. La consultation de géométries de référence pour F09.9 passe par la route en lecture seule `GET /geodata/api/couches/:id/objets-emprise` (géométrie exacte, droits consultation et export, voir `docs/planche/reference/ecarts-fadi-contexte-emplacement.md`).

Les déclencheurs de `init.sql` qui protègent les objets et les valeurs d'une version publiée couvrent les `INSERT` et `UPDATE` ; ceux de la migration 0189 refusent leur `DELETE` direct (`geodata_contenu_fige`). La suppression en cascade d'une version privée, avec son espace ou son compte, reste permise. La recette ci-dessus porte sur l'archive et les voies applicatives de préparation et de publication.

## Tests du connecteur

```sh
python3 -m unittest discover -s scripts/geodata -p 'test_osm_contexte_*.py'
```

Les tests utilisent des réponses OSM synthétiques identifiées. Ils couvrent l'identité des originaux archivés, la concordance de la fenêtre et de la date, les références de nœuds, la conservation des axes entiers, les largeurs absentes ou ambiguës, l'état du bâti (réponse vide, réponse sans bâtiment, bâtiments présents hors périmètre sans blocage de la voirie) et la stabilité de l'empreinte. `--temoin-synthetique` exige un manifeste portant la mention et génère la clé distincte `temoin-osm-voirie`.

La recette sur deux bases PostgreSQL 16.4 et PostGIS 3.4.3 jetables a vérifié les octets archivés, la publication par rôle, les refus de mutation et les réimports idempotents. La couche réelle et sa table répondent HTTP 200. Les 25 axes et 470 occurrences de sommets sont conservés sans réparation. Le témoin synthétique conserve ses trois axes et les distingue par une mesure explicite de largeur et deux absences motivées. Les deux bases ont été fermées après recette.

Sur une nouvelle base jetable, le manifeste `/2` a permis de préparer sept preuves d'archive. Une tentative de remplacement sous le chemin du brut a laissé l'archive identique. Après retrait d'une pièce puis divergence de ses octets, les deux voies de publication ont refusé la même version en préparation. Le réarchivage des octets attestés a permis de publier cette version et le second import a conservé son identifiant.
