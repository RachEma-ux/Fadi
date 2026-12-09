# Sources de regroupement GeoData

Le lot SRC-0c reprend les sources de la [PR #769 au SHA 9e9228d5](https://github.com/RachEma-ux/Fadi/tree/9e9228d5ca9d205eddcbd5c43cc31d464774b9f2/analyses/concepts/donnees-source-v4) et le [visa PR-S1](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7473832285).

| Fichier livré | Provenance et transformation |
| --- | --- |
| `natures.json` | `natures-109.json` (blob `fc447a6985dbca896aadee47286df5607ff476c9`) et les définitions du concept V4.2 §4.3. Ajout du schéma de livraison et du tableau de définitions. Les lignes, chaînes d’origine, écarts et comptes de contrôle de la source sont conservés. Le rang principal est la nature du champ `nature`. L’ordre de `natures_supplementaires` donne les rangs suivants. |
| `referentiels-logiques.json` | Copie exacte de #769 (blob `edac8a3b4a3fdd13c5936986ecf3d52759746293`), avec les pistes dans l’ordre fourni. |
| `matrice-metier.json` | Matrice fournie par Roch (proposition d’origine au blob `97e170dc2eacead7b70de075c13dbb47471d9a1b`), validée par le maître d’ouvrage le 9 décembre 2026. Les 333 rattachements des 267 sous-familles vers les 15 domaines conservent leur règle et leurs identifiants natifs. La génération importée porte le statut `validee`. |

La nature et l’origine documentent le tri. Elles ne qualifient ni les droits, ni l’opposabilité, ni la couverture. Les domaines métier par famille se lisent à partir de la matrice. Le fichier de familles de la maquette de proposition ne constitue pas une deuxième projection.

`node scripts/geodata/verifier-regroupements.mjs` contrôle les identifiants, les rattachements, les rangs et les compteurs documentaires. Les paires de références qui partagent plusieurs sous-familles sont comptées une fois. Le contrôle utilise exclusivement les fichiers du dépôt.

## Import en base (migration 0043)

La chaîne `geodata-reference --archiver` range le registre SU-1 avant ses regroupements. L’import vérifie la génération courante et les identifiants, puis archive les trois fichiers et le registre SU-1 effectivement vérifié à leur adresse de contenu. Il insère la génération et ses lignes dans la même transaction que le journal. Une répétition du même ensemble de fichiers reste inchangée. Ces copies historiques sont distinctes des fichiers livrés courants. Leur date de retrait les exclut du balayage des livraisons, et les références de la génération gardent leurs octets accessibles pour l’audit.

Le retrait du code se fait par retour à l’image précédente. La migration ajoute des tables dont l’ancien code ne dépend pas. Le registre SU-1 et son mécanisme d’import restent utilisables. Les générations et archives déjà écrites sont conservées pour l’audit.

## Contrat de lecture (SRC-0e)

Les routes GET sous `/geodata/api/registre/` demandent un compte GeoData et partagent la même forme `regroupements` avec révision du chargement et du registre. Une génération absente ou incompatible avec les lignes du registre courant renvoie `regroupements: null` et un motif. L’ancien chemin `/registre-sources` reste disponible.

- `natures` donne le nombre de références par nature et la part principale. La nature inconnue garde son code nul.
- `metier` expose M01–M15 et les liens par sous-famille, leur règle, leur état et le statut de sa génération. La matrice est disponible lorsque le fichier livré actif et l’archive de la génération ont la même empreinte. Si elle est retirée ou remplacée sans nouvel import, `metier` renvoie `statut: null`, aucun domaine et le motif `matrice_metier_non_disponible`. La sélection signale le même motif dans `metier` et applique les filtres à la seule taxonomie native pour l’axe Familles. Les archives et les autres facettes du registre restent accessibles.
- `referentiels` donne les sous-familles et pistes dans l’ordre de leur fichier.
- `selection` combine `familles` (domaine ou famille native, sous-famille ou domaine métier), `natures` et `fournisseurs`. Les codes acceptent les paramètres répétés ou séparés par virgule. Les libellés de producteurs déclarés se répètent dans le filtre `fournisseurs`, avec conservation de la virgule dans un libellé. `territoire` compare un libellé déclaré du registre, sans couvrir ni évaluer un territoire. La disponibilité SU-4 reste indépendante. Le total global de paires se recalcule depuis les liens actifs. `Server-Timing` donne la durée de la lecture et du croisement.

Le compteur `fournisseurs` est « non évalué » (`null`) en l’absence d’identifiants qualifiés. `libellesProducteursDeclares` compte séparément les chaînes documentaires distinctes des références sélectionnées. Le compte `produits` reste « non évalué » quand une référence sélectionnée ne porte pas d’identifiant produit qualifié.

Pour chaque référence sélectionnée, `domainesMetier` donne les codes uniques et `liensMetier` détaille chaque couple sous-famille/domaine avec le statut de la matrice, la règle et l’état du rattachement. Deux sous-familles liées au même domaine conservent chacune leur preuve. Si la matrice courante est indisponible, les deux listes sont vides et le champ `metier` indique le motif.
