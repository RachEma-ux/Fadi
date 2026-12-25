# E58 — Licences lues et millésimes du registre des sources

Registre : `docs/geodata/sources/registre/registre-universel-v2.json`. Lectures du 25 décembre 2026, par un outil de lecture web ; deux PDF (IGS, Bank Al-Maghrib) lus en entier. Le lot reprend les 48 références sans page de licence : 29 au niveau D, 6 au niveau R, 13 au niveau C. Les 57 pages déjà inscrites (56 revues par [SU-2](../SU-2/QUALIFICATION.md), une plus ancienne : MA-HCP-CEE) n'ont pas été relues.

Règles, inchangées depuis SU-2 : un droit est `autorise` ou `refuse` seulement si la page le dit, sinon `inconnu` ; `autorisation_exploitation` reste `false` ; aucun connecteur ni couverture n'est testé. Chaque référence reprise porte `revue_e58` : date, adresse ouverte, puis la citation si la licence est lue, ou le motif sinon.

| Résultat | Références |
|---|---:|
| `lue` : la page dit les conditions | 19 |
| `non_publiee` : page ouverte, aucune condition | 18 |
| `non_lue` : page illisible | 11 |

Trois références passent de R à D (MA-FEEN, GL-GSA, GL-AIRPORTS). Les 13 références C le restent : aucune n'a de produit précis avec son accès et son format. Pour MA-ANEF et MA-ENER, les conditions du site sont lues, mais aucun jeu n'est identifié.

## Licences lues

| Id | Page | Citation | Droits |
|---|---|---|---|
| MA-HCP-PROJ | <https://www.hcp.ma/Conditions-generales-d-utilisation-Version-1-0_a2194.html> | à les réutiliser, y compris à des fins commerciales | tous autorisés. CGU du HCP : indicateurs téléchargeables et réutilisables sous CC BY 4.0. La page des projections n'a pas pu être ouverte : une mention contraire sur l'édition retenue reste à vérifier. |
| MA-BAM | <https://www.bkam.ma/content/download/800609/8840920/version/1/file/Charte+de+diffusion_19+02+2024.pdf> | autorise, sans restriction, leur usage à des fins non commerciales […] L'utilisation à des fins commerciales […] requiert une autorisation écrite | refusés : commercial. Usage commercial refusé sans autorisation écrite ; les autres usages ne sont permis qu'à des fins non commerciales, ce qui dépend de l'exploitation (non qualifiée) : inconnus. |
| MA-MEF | <https://data.gov.ma/data/dataset/repartition-des-depenses-du-budget-general-de-l-etat-par-region-2010> | Open Data Commons Open Database License (ODbL) | tous autorisés. ODbL affichée sur la fiche du jeu et sur les 75 jeux de l'organisation MEF de data.gov.ma : tous les usages autorisés avec attribution et partage à l'identique. Portée limitée à ces jeux ; le site finances.gov.ma n'a pas répondu. |
| MA-OMPIC | <https://www.ompic.ma/fr/mentions-legales> | La reproduction ou représentation, intégrale ou partielle, des pages, des données […] est interdite et constitue sans autorisation de l'éditeur une contrefaçon. | refusés : stockage, tuiles, partage, telechargement, export. Reproduction et représentation des données interdites sans autorisation : stockage, tuiles, partage, téléchargement et export refusés ; les autres usages ne sont pas cités : inconnus. |
| MA-ANEF | <https://anef.gov.ma/mentions-legales> | Toute reproduction, représentation, modification, distribution ou exploitation, totale ou partielle, est strictement interdite sans autorisation préalable écrite de l'ANEF. | refusés : stockage, tuiles, commercial, partage, telechargement, export. Reproduction, distribution et exploitation interdites sans autorisation écrite : usages correspondants refusés ; consultation et calcul non cités : inconnus. |
| MA-ANRT | <https://data.gov.ma/data/dataset/parc-de-la-telephonie-mobile-2006-2022> | Open Data Commons Open Database License (ODbL) | tous autorisés. ODbL affichée sur la fiche du jeu et sur les 16 jeux de l'organisation ANRT de data.gov.ma : tous les usages autorisés avec attribution et partage à l'identique. Portée limitée à ces jeux : le contenu de anrt.ma n'est pas couvert (mentions légales : « aux seules fins d'information pour un usage personnel et privé »). |
| MA-ENER | <https://anre.ma/conditions-generales-dacces-et-dutilisation-du-site/> | La reproduction ou représentation, intégrale ou partielle, des pages, des données […] est interdite et constitue sans autorisation de l'éditeur une contrefaçon. | inconnus. L'interdiction ne porte que sur le site de l'ANRE, l'une des trois institutions de la fiche : droits laissés inconnus. |
| MA-FEEN | <https://feenway.com/prix-immobilier/casablanca> | Reproduction autorisée avec mention « Source : FeenWay » et lien vers cette page. | autorisés : consultation, stockage, partage. Reproduction de la page du baromètre autorisée avec mention et lien : consultation, stockage et partage autorisés. Calcul, tuiles, usage commercial, téléchargement et export ne sont pas cités : inconnus. |
| GL-GEOB | <https://www.geoboundaries.org/api/current/gbOpen/MAR/ADM1/> | boundaryLicense : « Open Data Commons Open Database License 1.0 » | tous autorisés. ODbL 1.0 affichée pour la frontière MAR ADM1 : tous les usages autorisés avec attribution et partage à l'identique. Portée limitée à cette frontière ; relire la licence de chaque autre niveau ou pays. |
| GL-IGS | <https://igs.org/wp-content/uploads/2020/09/IGS-Data-and-Product-Disclaimer-and-Terms-of-Use-200805.pdf> | The IGS products and station data are provided openly for the benefit of all scientific, educational, and commercial users. […] made openly available for use without restriction | tous autorisés. Usage sans restriction déclaré pour les usagers scientifiques, éducatifs et commerciaux, avec citation ; aucune garantie, jamais pour une fonction vitale. |
| GL-PROJ | <https://cdn.proj.org/README.DATA> | All grids in the package are released under permissive licenses. | tous autorisés. Licences permissives déclarées pour toutes les grilles du paquet ; la grille retenue garde sa propre licence, à relire dans le fichier de son agence (partage à l'identique possible). |
| GL-NOM | <https://operations.osmfoundation.org/policies/nominatim/> | Data is provided under the ODbL license which requires to share alike | tous autorisés. ODbL : tous les usages des données autorisés avec attribution et partage à l'identique. Ces droits ne valent pas pour le service public, borné par sa politique d'usage : instance propre ou fournisseur requis. |
| GL-GFS | <https://registry.opendata.aws/noaa-gfs-bdp-pds/> | NOAA data disseminated through NODD are open to the public and can be used as desired. | tous autorisés. Usage libre déclaré par la NOAA pour cette diffusion ; citer la NOAA, ne pas présenter une donnée modifiée comme officielle. |
| GL-ICON | <https://www.dwd.de/EN/service/legal_notice/legal_notice.html> | may be re-used under the Creative Commons licence conditions CC BY 4.0 providing the source is acknowledged. | tous autorisés. CC BY 4.0 déclarée par le DWD pour toutes ses données géographiques ouvertes : tous les usages autorisés avec mention de la source. |
| GL-GBIF | <https://registry.opendata.aws/gbif/> | CC-BY-NC under the GBIF terms of use | inconnus. CC BY-NC lue pour le seul instantané AWS ; les jeux ont chacun leur licence : aucun usage qualifiable sans le jeu précis. Les conditions sur gbif.org ont refusé la lecture (403). |
| GL-SEISM | <https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits> | USGS-authored or produced data and information are considered to be in the U.S. Public Domain. | inconnus. La règle générale de l'USGS ne nomme pas ComCat, dont les pages lues n'affichent aucune licence : droits inconnus tant que la part des réseaux tiers n'est pas qualifiée. |
| GL-GSA | <https://datacatalog.worldbank.org/search/dataset/0038641> | License: Creative Commons Attribution 4.0 | tous autorisés. Les deux licences lues permettent tous les usages avec attribution. Elles se contredisent sur le partage à l'identique : appliquer la plus stricte (CC BY-SA 4.0) tant que l'écart n'est pas levé. |
| GL-AIRPORTS | <https://ourairports.com/data/> | All data is released to the Public Domain, and comes with no guarantee of accuracy or fitness for use. | tous autorisés. Domaine public déclaré par le producteur : tous les usages autorisés. |
| GL-MOBILITY | <https://mobilitydatabase.org/terms-and-conditions> | Content within the feeds is licensed by their respective data owners. | inconnus. Le catalogue renvoie à la licence de chaque flux : aucun usage qualifiable sans le flux précis. |

## Pages ouvertes sans condition publiée

| Id | Niveau | Page | Motif |
|---|---|---|---|
| MA-SERVICES | R | <https://data.gov.ma/data/fr/organization/ministere-de-la-reforme-de-l-administration-et-de-la-fonction-publique> | Les 20 jeux du MTNRA lus sur data.gov.ma (tous ODbL) ne comprennent pas le géoportail des services publics : l'édition d'origine reste introuvable. |
| MA-CAD | D | <https://www.ancfcc.gov.ma/MentionsLegales> | Site ouvert : aucune condition de réutilisation publiée ; les mentions légales ne traitent que des données personnelles. |
| MA-CARTO | D | <https://www.ancfcc.gov.ma/MentionsLegales> | Site ouvert : aucune condition de réutilisation publiée ; les mentions légales ne traitent que des données personnelles. |
| MA-URBA | D | <https://ribatis.com/Plateformes/Taamir> | Page du prestataire ouverte, sans condition de réutilisation ; le portail taamir.gov.ma refuse la connexion. |
| MA-LAW | D | <https://www.sgg.gov.ma/Accueil.aspx> | Site ouvert : seule une ligne de droit d'auteur y figure, aucun lien vers des conditions. |
| MA-DGI | D | <https://www.ancfcc.gov.ma/TestGVV_Principal> | Page des valeurs vénales ouverte : aucune condition de réutilisation publiée ; les mentions légales ne traitent que des données personnelles. |
| MA-IPAI | D | <https://www.ancfcc.gov.ma/IndicePrixImmobiliers/> | Page de l'indice ouverte : aucune condition de réutilisation publiée ; les mentions légales ne traitent que des données personnelles. |
| MA-OC | D | <https://www.oc.gov.ma/> | Site ouvert : seule la ligne « Tous les droits réservés » y figure ; mentions légales introuvables (404) ; organisation absente de data.gov.ma. |
| MA-DGM | D | <https://www.marocmeteo.ma/fr/climatologie> | Site ouvert : conditions légales sans clause de réutilisation ; la page « Termes d'utilisation » liée en pied de page n'existe pas (404). |
| MA-GEO | C | <https://www.mem.gov.ma/Pages/secteur0db6.html?e=8> | Page Géologie du ministère ouverte : aucune licence ; le géoportail et le catalogue des cartes (cartesgeoscientifiques.mem.gov.ma) n'ont pas répondu. |
| MA-ENV | D | <https://www.environnement.gov.ma/fr/> | Site ouvert : seule la ligne « Tous droits réservés » y figure ; mentions légales introuvables (404) ; organisation absente de data.gov.ma. |
| MA-SANTE | D | <https://www.sante.gov.ma/EtsSante/Pages/default.aspx> | Page de la carte sanitaire ouverte : seule la ligne « Tous droits réservés » y figure. Le ministère publie 8 autres jeux sous ODbL sur data.gov.ma, qui ne couvrent pas la carte sanitaire. |
| MA-INTER | C | <https://data.gov.ma/data/organization/les-collectivites-territoriales> | Quatre jeux ODbL, sans découpage ni équipements ; le site des collectivités territoriales n'a pas répondu. |
| MA-ROAD | C | <https://data.gov.ma/data/organization/ministere-de-l-equipement-et-de-l-eau> | Deux jeux ODbL (ports, phares), aucun sur les routes ; equipement.gov.ma refuse la connexion. |
| MA-ONEE | C | <https://www.onee.ma/fr/medias/publications> | Rapports d'activités en PDF seulement ; aucune donnée ni condition de réutilisation. |
| GL-UNESCO | D | <https://data.unesco.org/explore/dataset/whc001/information/> | Fiche du jeu ouverte : aucune licence affichée. Les conditions générales de l'UNESCO réservent l'usage commercial, sauf licence propre au contenu ; whc.unesco.org refuse la lecture (403). |
| GL-GEDI | D | <https://gedi.umd.edu/data/download/> | Page ouverte : accès public déclaré, aucune licence écrite ; les pages de la NASA refusent la lecture (403). |
| GL-FIRMS | D | <https://firms.modaps.eosdis.nasa.gov/download/> | Pages ouvertes : aucune licence écrite ; elles renvoient aux pages de la NASA, qui refusent la lecture (403). |

## Pages illisibles : licence non lue

| Id | Niveau | Page | Motif |
|---|---|---|---|
| MA-PERMIT | C | <https://www.rokhas.ma/> | Aucune réponse du site, deux essais. |
| MA-DOM | C | <https://www.domaines.gov.ma/> | Aucune réponse du site, deux essais ; finances.gov.ma non plus. |
| MA-SEISM | C | <https://www.cnrst.ma/> | Certificat du site invalide : page non lue ; ing.cnrst.ma n'existe pas. |
| MA-SOIL | C | <https://www.inra.org.ma/> | Certificat du site invalide : page non lue ; fertimap.ma refuse la connexion. |
| MA-RAIL | C | <https://www.oncf.ma/> | Aucune réponse du site, deux essais. |
| MA-AIR | D | <https://www.onda.ma/> | Lecture refusée (403) ; organisation absente de data.gov.ma ; DGAC non consultée. |
| MA-TRANSIT | C | <https://www.casatramway.ma/> | Lecture refusée (403). |
| MA-AVITO | C | <https://www.avito.ma/> | Lecture refusée (403), aide comprise. |
| GL-WPP | D | <https://population.un.org/wpp/> | Page servie sans texte ; un.org refuse la lecture (403). |
| GL-GWA | R | <https://globalwindatlas.info/en/about/TermsOfUse> | Page servie sans texte (« Loading application... ») ; data.dtu.dk et energydata.info refusent la lecture (403). |
| GL-MIN | R | <https://mrdata.usgs.gov/mrds/> | Lecture refusée (403), comme sur data.usgs.gov et sciencebase.gov. |

## Millésimes

Chaque référence porte `millesime` : `affiche` (35, avec la citation), `non_affiche` (17, page lue sans édition) ou `non_evalue` (57, avec le motif). Une date de page, de mise à jour ou de droit d'auteur n'est jamais prise pour un millésime. La valeur décrit la page citée, pas les données que Fadi sert déjà. Deux pages se contredisent entre leur titre et leur adresse (MA-FISH, MA-ANRT) et deux portent l'année sur le seul fichier (MA-EDU, MA-TOUR) : la valeur suit la citation.

| Id | Millésime | Citation |
|---|---|---|
| MA-HCP-RGPH | 2024 | RGPH 2024 \| Téléchargements (<https://www.hcp.ma/downloads/RGPH-2024_t22752.html>) |
| MA-HCP-CEE | 2023/2024 | Cartographie des Établissements Économiques (CEE 2023/2024) (<https://www.hcp.ma/downloads/RGPH-2024_t22752.html>) |
| MA-MEF | 2010 | Répartition des dépenses du budget général de l'Etat par région 2010 (<https://data.gov.ma/data/dataset/repartition-des-depenses-du-budget-general-de-l-etat-par-region-2010>) |
| MA-AGRI | 2010-2022 | Production végétale 2010-2022 (<https://data.gov.ma/data/dataset/production-vegetale-2010-2022>) |
| MA-FISH | 2015-2022 | l'évolution de la production halieutique nationale de 2015 à 2022. (<https://data.gov.ma/data/dataset/mer-en-chiffre-2020-production-halieutique>) |
| MA-SANTE | 2023 | Cette page présente la situation, en 2023, de l'offre de soins de santé (<https://www.sante.gov.ma/EtsSante/Pages/default.aspx>) |
| MA-EDU | avril 2011 | Liste des établissements scolaires publics Avril 2011 CSV (<https://data.gov.ma/data/dataset/liste-des-etablissements-scolaires-publics>) |
| MA-CULT | décembre 2021 | à fin décembre 2021 (<https://data.gov.ma/data/dataset/sites-archeologiques-et-batiments-historiques-de-la-region-casablanca-settat-decembre-2021>) |
| MA-TOUR | 2010 | Etablissements d'hébergement touristique 2010 (<https://data.gov.ma/data/dataset/liste-des-etablissements-d-hebergement-touristique>) |
| MA-NARSA | 2024 | présente les statistiques définitives de l'année 2024 (<https://data.gov.ma/data/dataset/statistiques-des-accidents-de-la-circulation-routiere-2024>) |
| MA-ANRT | 2006-2026 | Informations sur l'évolution du marché de la téléphonie mobile au Maroc de 2006 à 2026 (<https://data.gov.ma/data/dataset/parc-de-la-telephonie-mobile-2006-2022>) |
| MA-COST | 2017-2023 | de 2017 à 2023 (<https://data.gov.ma/data/dataset/indice-du-cout-de-construction-des-agglomerations-de-la-region-casablanca-settat>) |
| MA-FEEN | 24 décembre 2026 | Données au 24 décembre 2026. (<https://feenway.com/prix-immobilier/casablanca>) |
| GL-OVERTURE | 2026-12-16.0 | The latest Overture data release is: 2026-12-16.0/ (<https://docs.overturemaps.org/release-calendar/>) |
| GL-GEOB | 2017 | boundaryYearRepresented : « 2017 » (<https://www.geoboundaries.org/api/current/gbOpen/MAR/ADM1/>) |
| GL-LANDSAT | Collection 2, depuis 1972 | Collection 2 contains Landsat Level-1 data for all sensors since 1972. (<https://www.usgs.gov/landsat-missions/landsat-collection-2>) |
| GL-GEDTM | v1.2.0 | Published March 6, 2026 \| Version v1.2.0 (<https://zenodo.org/records/18887460>) |
| GL-COPDEM | 2021 | comes from Copernicus DEM 2021 release. (<https://registry.opendata.aws/copernicus-dem/>) |
| GL-HYDRO | HydroBASINS version 1 | HydroBASINS (version 1) (<https://www.hydrosheds.org/products/hydrobasins>) |
| GL-GEBCO | 2026 | GEBCO’s current gridded bathymetric data set, the GEBCO_2026 Grid (<https://www.gebco.net/data-products/gridded-bathymetry-data>) |
| GL-ERA5 | depuis 1940 | ERA5 hourly data on single levels from 1940 to present (<https://cds.climate.copernicus.eu/datasets/reanalysis-era5-single-levels?tab=overview>) |
| GL-ERA5L | depuis 1950 | ERA5-Land hourly data from 1950 to present (<https://cds.climate.copernicus.eu/datasets/reanalysis-era5-land>) |
| GL-CHIRPS | version 2, depuis 1981 | ranging from 1981 to near-present (<https://chc.ucsb.edu/data/chirps>) |
| GL-WC | 2020 (v100) et 2021 (v200) | WorldCover 2021 produced using v200 of the algorithm (<https://esa-worldcover.org/en/data-access>) |
| GL-WPOP | 2015-2030, R2025A v1 | Global mosaics 2015-2030 ( 1km resolution ) R2025A v1 (<https://hub.worldpop.org/geodata/summary?id=80031>) |
| GL-WDI | 1960-2025 | Temporal Coverage 1960 - 2025 (<https://datacatalog.worldbank.org/search/dataset/0037712/world-development-indicators>) |
| GL-GFW | 2000-2024, version 1.12 | Global Forest Change 2000-2024 (<https://storage.googleapis.com/earthenginepartners-hansen/GFC-2024-v1.12/download.html>) |
| GL-CANOPY | version 2 | Version 2 Global and regional Canopy Height Maps (CHMv2). (<https://registry.opendata.aws/dataforgood-fb-forestsv2/>) |
| GL-FIRMS | MODIS Collection 6.1, depuis le 1er novembre 2000 | MODIS Collection 6.1: Temporal Coverage: 1 November 2000 - present (<https://firms.modaps.eosdis.nasa.gov/download/>) |
| GL-GEM | version 2023.1.0 | Published October 13, 2023 \| Version v2023.1.0 (<https://zenodo.org/records/8409647>) |
| GL-CLIMATECENTRAL | version 3.0 | CoastalDEM® v3.0 corrects the positive bias in satellite-derived terrain data (<https://www.climatecentral.org/climate-services/coastaldem>) |
| GL-VIIRS | VNL v2.2 | The latest update is VNL v2.2. (<https://eogdata.mines.edu/products/vnl>) |
| GL-FR-IGN | 19 avril 2005 au 31 décembre 2018 | Couverture temporelle : Du 19 avril 2005 au 31 décembre 2018 (<https://www.data.gouv.fr/datasets/referentiel-a-grande-echelle-rge/informations>) |
| GL-FR-DVF | second semestre 2021 à premier semestre 2026 | Valeurs foncières 2026 - Premier semestre […] Valeurs foncières 2021 - Second semestre (<https://www.data.gouv.fr/datasets/demandes-de-valeurs-foncieres>) |
| GL-CH-SWISSTOPO | swissTLM3D 2.4 | The current release has the version name swissTLM3D 2.4. (<https://www.swisstopo.admin.ch/en/landscape-model-swisstlm3d>) |

## Les 52 exigences bloquées pour source ou droit (V01)

[BLOCAGES-V01.tsv](BLOCAGES-V01.tsv) rattache chaque exigence `SOURCE_DROIT` de la [matrice V01](../../V01-MATRICE-CLOTURE.tsv) aux références du registre qui la concernent. Le rattachement est un choix de lecture de ce lot, à relire.

- 36 ont au moins une référence dont la consultation, le stockage et le calcul sont autorisés par la licence lue. Il leur reste le connecteur, la couverture, la qualité et la fonction elle-même.
- 9 n'en ont aucune : A06, B10 à B14, M08, M09, R06 (cadastre, prix, règlement d'urbanisme, trafic).
- 7 ne dépendent pas d'une licence de source : A15, A16, V07, X07, X08, X11, K04.

**Aucun verdict de V01 ne change** : une licence lue ne vaut pas une source qualifiée. V01 n'est pas rejoué ici ; il le sera après G11, G14, G18, G21 et G22, comme prévu.

## Suites de la relecture (25.12.2026)

1. **GL-GSA** : la page de téléchargement annonce, en plus de CC BY 4.0, une condition obligatoire décrite dans les conditions d'utilisation. Elle n'a pas été lue. La source ne s'active pas avant cette lecture. À traiter en premier.
2. **MA-FEEN** : la page des prix porterait une licence CC BY 4.0 dans ses métadonnées. À ouvrir ; si elle se confirme, la citer à la place de la phrase actuelle.
