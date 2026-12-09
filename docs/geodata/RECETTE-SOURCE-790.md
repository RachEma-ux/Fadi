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
| 6. Quinze domaines | La génération importée porte le statut `proposition_soumise_validation`. | La taxonomie native reste seule disponible dans le parcours principal en attendant la validation de la correspondance métier. |
| 7. Famille de données | Regroupement utilisant les référentiels et les sous-familles de l’API. | Les libellés et relations proviennent de la génération chargée. |
| 8. Nature de la source | Facette et regroupement sur les natures importées, provenance des liens et preuve distincte. | Les références dont la nature est inconnue sont visibles via la facette du registre. |
| 9. Couches publiées | Catalogue autorisé, filtre par famille, fiche versionnée, attribution, licence, droits et cadrage lorsque l’emprise existe. | Les deux couches de démonstration sont remplacées par les publications accessibles. |
| 10. Fournisseurs | Trois catégories, treize entrées et les quarante types de la planche. Chaque couple fournisseur–type porte un identifiant stable. La révision est imposée côté serveur. | Les offres sont importées comme documentaires. Une fiche ou version qualifiée et un rattachement explicite sont nécessaires pour toute utilisation opérationnelle. |

L’application et le téléchargement utilisent le même document d’aide dans la langue active. La navigation
par les références conserve les filtres et le territoire. Le diagnostic de Fournisseurs et la porte SU-5
lisent les preuves territoriales côté serveur, au pays ou à l’unité courante. Les plans concernés conservent
leur espace et leur territoire de création. Les acquisitions existantes conservent leur parcours.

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
