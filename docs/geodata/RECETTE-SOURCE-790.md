# Relevé de recette GeoData Source — PR #790

La comparaison utilise le fichier joint `Fadi-GeoData-Source-Maquette-Validee.html`.
SHA-256 vérifié `96233bad01614615dbd061272ebafcd6b6f8fb6590f94ff9a53f630f64d1ab0b`.
Les dix planches ont été rendues aux dimensions prévues, 1 440 × 900 sur ordinateur et 390 × 844
pour le téléphone. La comparaison de l’application utilise un PostGIS jetable, le registre importé et
le pays synthétique de la recette GeoData.

| Planche | État d’application observé | Écart ou critère ouvert |
| --- | --- | --- |
| 1. Accueil Données | Titre, aide, trois lignes de synthèse, navigation, recherche, filtres et cartes de domaines à droite du globe. | Le globe utilise MapLibre 6.12.0 et les contours du découpage publié et consultable en base. La carte du site privé reste cadrée pendant la consultation de Source. Le fond mondial Natural Earth dépend d’une source de frontières autorisée en base. L’application conserve son chrome GeoData. |
| 2. Domaine C | Domaine et famille C01 dépliables, compteurs et états de la matrice. | Les totaux et les publications de démonstration sont remplacés par les résultats du territoire courant. |
| 3. Fiche C01.02 | Sous-famille, pistes ordonnées, provenance, licence, droits, état territorial et liens vers les références ou versions. | La recette L8-A doit établir la concordance d’une couche réelle au Maroc. |
| 4. Sources, Sentinel-2 | Résultat GL-S2 ouvert, rattachements, droits, diagnostic et plans SU-5. | Fiche native accessible au clavier et mise en page du registre Fadi. |
| 5. Téléphone | Quatre vues, contrôles tactiles, carte et panneau empilés. Le panneau reste disponible sans WebGL. | La disposition empilée suit le plan d’implémentation. |
| 6. Quinze domaines | La génération importée porte le statut `proposition_soumise_validation`. | Sur le commit de référence, le parcours affiche la taxonomie native. Le maître d’ouvrage a ensuite validé la matrice au démarrage des lots ci-dessous. |
| 7. Famille de données | Regroupement utilisant les référentiels et les sous-familles de l’API. | Les libellés et relations proviennent de la génération chargée. |
| 8. Nature de la source | Facette et regroupement sur les natures importées, provenance des liens et preuve distincte. | Les références dont la nature est inconnue sont visibles via la facette du registre. |
| 9. Couches publiées | Catalogue autorisé, filtre par famille, fiche versionnée, attribution, licence, droits et cadrage lorsque l’emprise existe. | Les deux couches de démonstration sont remplacées par les publications accessibles. |
| 10. Fournisseurs | Trois catégories, treize entrées et les quarante types de la planche. Chaque couple fournisseur–type porte un identifiant stable. La révision est imposée côté serveur. | Les offres sont importées comme documentaires. Une fiche ou version qualifiée et un rattachement explicite sont nécessaires pour toute utilisation opérationnelle. |

L’application et le téléchargement utilisent le même document d’aide dans la langue active. La navigation
par les références conserve les filtres et le territoire. Le diagnostic de Fournisseurs et la porte SU-5
lisent les preuves territoriales côté serveur, au pays ou à l’unité courante. Les plans concernés conservent
leur espace et leur territoire de création. Les acquisitions existantes conservent leur parcours.

## L0 — Contrats et écrans de référence au 9 décembre 2026

La branche des lots part du commit `d532fe7d6` de la PR #790. Les captures ci-dessous montrent le client React rendu par Chromium sur le territoire de recette ZZ, avec le serveur Fadi et un PostgreSQL 16 / PostGIS 3.4 jetable migré jusqu’à 0047. Le client utilise MapLibre GL JS 6.12.0. Les dimensions sont 1 440 × 900, sauf la planche 5 à 390 × 844. Les planches 1 à 5 et 7 à 10 représentent l’état de départ. La planche 6 a été reprise sur le commit L3 `8571dd94e`, avec sa propre copie de la base de recette. [Code de référence](https://github.com/RachEma-ux/Fadi/tree/d532fe7d6baff0576c5ee568dbb3cc3aaa8c9904) · [Recette Chromium sur ce commit](https://github.com/RachEma-ux/Fadi/actions/runs/48389860347/job/148610676118)

**Décision métier du 9 décembre 2026.** Le maître d’ouvrage a validé la matrice des quinze domaines fournie pour Source. La décision porte sur les 267 sous-familles et leurs 333 rattachements aux domaines M01 à M15 du blob Git `97e170dc2eacead7b70de075c13dbb47471d9a1b`. La taxonomie native conserve ses identifiants. Le statut `proposition_soumise_validation` observé dans la génération de départ décrit la version archivée avant cette décision. Sur l’instance locale du lot L3, `/version` a renvoyé `8571dd94ecdb0e08ab729180d8b93eea9101e6c4`. L’API `/geodata/api/registre/metier` a renvoyé le statut `validee`, les quinze domaines et leurs 333 rattachements. La génération de regroupements avait pour empreinte `dec93517f6036c2dfed7c9e8a61b1d9c8dca6135503efd13c09a586a3449dacf`. Dans Données, le passage de « Taxonomie native » à « Domaines métier » a affiché M01 à M15 dans l’ordre de l’API sur la même planche. [Matrice examinée](https://github.com/RachEma-ux/Fadi/blob/d532fe7d6baff0576c5ee568dbb3cc3aaa8c9904/docs/geodata/sources/registre/matrice-metier.json) · [Provenance des regroupements](REGROUPEMENTS.md)

| Source contrôlée | Observation sur la base jetable |
| --- | --- |
| [Registre SU-1](sources/registre/registre-universel-v2.json) | La somme SHA-256 du fichier est identique à `registre.empreinte` renvoyée par l’API, `67cfe6a845684f721d330e16dfaaac6af889fefad44745ad89da408208997906`. La réponse contient 109 références. La fixture compte 7 domaines, 33 familles, 267 sous-familles et 737 liens. |
| [Correspondances SU-4](sources/registre/disponibilite-correspondances.json) | La fixture associe 63 fiches à 141 rattachements et décrit 21 territoires déclarés. L’import a enregistré les 141 rattachements et les 21 territoires. La matrice calculée cible le pays de test ZZ. |
| [Regroupements](REGROUPEMENTS.md) | La génération `bdfa6b4357d9685ce5b48c7d26f0b08d6a8d1431128b3e3c8dd7ad5b565194d4` reçue sur `/registre/projections` porte la même révision de registre. L’import a enregistré 15 référentiels logiques. |
| [Catalogue publié](../../apps/api/src/routes/geodata/consultation.ts) | Le catalogue renvoie 10 versions consultables dans cet espace, dont « Provinces synthétiques (test) », couche `gdcou_3fdc520f-0c7a-408c-8359-37d99c95308e`, version `gdver_330ba6e1-1e3d-4560-98eb-3655a86dae07`. Ces identifiants appartiennent à cette base jetable. |

Les routes du tableau sont relatives à `/geodata/api`. « Lecture » désigne un compte connecté dans son espace GeoData. Le serveur applique le filtre de consultation des versions aux publications et protège les lectures en contexte de site privé. Les préférences et les actions d’acquisition ont des contrôles supplémentaires. [Authentification et montage des routes](../../apps/api/src/routes/geodata/index.ts) · [Client React](../../apps/web/src/modules/geodata/client.ts)

| Planche | Composant | Requêtes utiles | Capacité ou portée | État vide ou erreur | Capture de référence |
| --- | --- | --- | --- | --- | --- |
| 1. Accueil Données | PageGeoData, SourcePanel, Disponibilite | GET `/territoires/contours-pays`, `/registre-sources`, `/disponibilite?pays=ZZ` | Lecture, contours consultables | Territoire manquant, registre absent, calcul en erreur avec relance. La synthèse distingue couverture inconnue et absence vérifiée. | [Accueil](captures/source-790/01-donnees.webp) |
| 2. Domaine C → C01 | Disponibilite | GET `/disponibilite`, `/registre-sources` avec filtres | Lecture | Sous-familles sans résultat affichées comme résultat vide, erreur de calcul signalée. | [Topographie](captures/source-790/02-topographie.webp) |
| 3. Sous-famille C01.02 | FicheSousFamille, moteur MapLibre | GET `/disponibilite` renvoie les entrées et les emprises par version | Lecture, géométrie de version publiée accessible | Une piste documentaire peut avoir une disponibilité inconnue. Sans géométrie, aucune emprise de substitution. | [Fiche C01.02](captures/source-790/03-sous-famille.webp) |
| 4. Registre GL-S2 | SourcePanel, PlansAcquisition | GET `/registre-sources`, `/registre-sources/GL-S2/diagnostic`, `/acquisitions?source=GL-S2` | Lecture. Préparation ou lancement avec `preparer-acquisition`, autorisation avec `autoriser-acquisition`. | Registre vide, référence indisponible, erreur de lecture avec relance ou diagnostic indisponible. | [Sentinel-2](captures/source-790/04-sentinel2.webp) |
| 5. Téléphone | PageGeoData, SourcePanel, GuideSource | Mêmes lectures que l’onglet ouvert. Guide Markdown livré dans le client. | Lecture | Le sélecteur et le panneau restent utilisables sans WebGL. | [Affichage mobile](captures/source-790/05-telephone.webp) |
| 6. Domaines métier | Disponibilite, projections du registre | GET `/registre/metier` pour la génération du registre | Lecture | Génération absente ou incompatible, statut et motif API. Au point de départ, l’interface affiche le classement natif. | [Classement natif de départ](captures/source-790/01-donnees.webp). [Quinze domaines métier, lot L3](captures/source-790/06-metier.webp). |
| 7. Famille de données | SourcePanel, Disponibilite | GET `/registre/projections`, `/disponibilite` | Lecture, génération concordante | Référentiels absents ou erreur de lecture des regroupements. | [Famille](captures/source-790/07-famille.webp) |
| 8. Nature de la source | SourcePanel, Disponibilite | GET `/registre/projections`, `/registre-sources`, `/disponibilite` | Lecture, génération concordante | Nature inconnue, aucun résultat ou regroupements indisponibles. | [Nature](captures/source-790/08-nature.webp) |
| 9. Couches publiées | SourcePanel, PageGeoData | GET `/catalogue`, `/disponibilite` pour les familles par version | Lecture filtrée par version et espace | Catalogue vide, filtre vide, version retirée ou inaccessible, erreur de lecture. Cadrage désactivé sans emprise. | [Version publiée](captures/source-790/09-couches.webp) |
| 10. Fournisseurs | FournisseursSource | GET `/fournisseurs?pays=ZZ`, PUT `/fournisseurs/:id/preference` | Lecture. Écriture avec `regler-fournisseurs` dans l’espace. | Catalogue vide, offre documentaire sans jeu qualifié, erreur de lecture ou conflit de révision avec relecture. | [Catalogue fournisseurs](captures/source-790/10-fournisseurs.webp) |

## Contrôles locaux

- C01.02 sur le territoire d’essai ZZ. La publication synthétique `geodata-synthetique-regions`
  a rendu l’emprise Polygon de la version `gdver_150653e8-e0f0-4bf5-826c-e33046acf294`,
  couche `gdcou_6da5b64e-524a-4e29-b3b4-48a0c374fe06`. Le bouton de cadrage a conservé le territoire.
  Le rattachement temporaire de la fixture a été retiré à la fin.
- SU-7 avec KML synthétique. Le site privé garde son cadrage pendant la consultation de Source.
  La recette s’est terminée sans requête externe pendant l’activation, puis le site d’essai a été retiré.
- Régression de la carte. Le passage par le globe rend le zoom et la caméra de la carte à la sortie
  de Source. Une perte réelle du contexte WebGL, provoquée dans Chromium, laisse les vues Source
  accessibles et la restauration attend la reconstruction du style MapLibre.
- Catalogue L5. Deux imports consécutifs de la même archive sur PostGIS jetable ont conservé une seule génération,
  trois catégories, treize fournisseurs et quarante types. Dix couples fournisseur–type renvoient à cinq références
  documentaires du registre actif (GL-OSM, GL-NE, GL-LANDSAT, GL-GFW et GL-CANOPY). Par exemple, la rubrique
  d'accès de GL-LANDSAT cite EarthExplorer et la fiche attribue Landsat à USGS / NASA. Les autres types sont
  documentaires en attente de référence explicite. Le catalogue livré contient zéro rattachement opérationnel.
- Fournisseurs. La révision concurrente a produit HTTP 200/409, le rôle non habilité HTTP 403.
  Le contrôle SU-5 couvre séparément le droit de téléchargement manquant et la couverture
  non vérifiée. Ces contrôles utilisent des données d’essai.

## Préproduction

- L8-A — **Bloqué** avant lecture du SHA et identification d’une couche réelle C01 accessible au Maroc.
- L8-B — **Bloqué** avant lecture du SHA, disponibilité des deux jeux de recette autorisés et contrôle des préférences.
- La sonde `/version` retourne HTTP 401. La fusion, la CI de main et le déploiement automatique suivent le circuit de revue coordonné par Claude.

### Vérification L8 du 9 décembre 2026

La sonde HTTPS de préproduction du 9 décembre à 20 h 08 UTC a reçu HTTP 401 sur `/version`. Aucun SHA servi n’a pu être lu. L8-A et L8-B restent **bloqués**. Sur l’espace autorisé, consigner le SHA servi et vérifier que le commit testé appartient à son historique avant les parcours du [plan](PLAN-SOURCE-GLOBE-FOURNISSEURS.md).

- **L8-A** nécessite les identifiants de la référence, de la couche et de la version admise en C01 au Maroc, l’emprise vérifiée de cette version et la capture de son cadrage. La disponibilité de cette donnée reste indéterminée derrière le contrôle d’accès.
- **L8-B** nécessite les deux décisions réelles du serveur, les captures des motifs avec fournisseur et type cochés, la vérification de l’absence d’acquisition et la relecture des préférences restaurées.

Le témoin complémentaire `apps/web/e2e/geodata-source-refus.mjs`, appelé dans la recette GeoData, a réussi sous Chromium sur un PostGIS jetable. Les cases passent par les routes de préférence réelles et sont relues après rechargement. Seuls les deux diagnostics de jeu sont ajoutés à la réponse HTTP pour cet essai. Le témoin vérifie les deux libellés exacts et l’absence de requête d’écriture d’acquisition, capture le fournisseur dans `source-fournisseur-refus-synthetiques.png`, restaure la préférence par sa révision et vérifie sa relecture. Les décisions SU-5 sont couvertes séparément par les tests serveur `fournisseurs.test.ts` (5 réussites sur le commit de départ).
