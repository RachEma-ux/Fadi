# F11.6c — comparaison des variantes et export du chiffrage

Tranche après F11.6a/6b. La migration 0065 ajoute deux gardes PostgreSQL après 0059 et 0060 : aucune publication ni poste publié ne peut être modifié directement. Les suppressions de retrait et cascades référentielles restent possibles. Aucune édition de Planche, affectation, donnée tarifaire ou export existant.

## Comparer les coûts dans Variantes (#572)

Ouvrir le comparatif natif depuis le panneau Variantes ou, sur écran tactile compact, via le bouton « Comparer les variantes » dans le sélecteur du dessin. Dans le comparatif, choisir le projet puis un estimatif publié par son auteur pour **la version enregistrée exacte** de sa Planche (incarnation comprise). Les estimatifs partagés par un tiers restent utilisables dans le projet, mais ne confèrent aucun droit sur sa Planche ni sur ses variantes. Une modification locale non enregistrée n'est pas confondue avec la version serveur.

Le serveur contrôle de nouveau le droit projet et la propriété du dessin, relit l'estimatif et le bordereau épinglé (révision, empreinte, date, devise), vérifie le calcul d'origine et applique les mêmes prix, unités et le même coefficient à chaque vue native. Les lignes sont rapprochées par leurs chemins d'occurrences et leur origine, **pas** par le nom, l'ordre ni par similarité. Couverture complète exigée des deux côtés. Une source ajoutée, retirée, ambiguë, partielle, une unité ou mesure incompatible, un chevauchement, une révision indisponible ou plus de 24 colonnes donnent « Non évalué », pas zéro ni classement. Une géométrie différente sans identité native persistante n'est pas assimilée à l'ancienne. Un vrai prix zéro reste un résultat valide.

Le CSV historique de comparaison ne reçoit ni ligne supplémentaire ni changement de format. L'indicateur Coût n'impose ni recommandation ni conversion. Les regroupements par matière/balise/M4 non fournis en natif restent hors périmètre.

## Sortie CSV du panneau Chiffrage

Bouton distinct dans chaque estimatif publié. API lecture seule : `GET /projects/:projectId/sandbox/chiffrage/estimatifs/:id/csv`. L'autorité du projet et l'état de la publication sont contrôlés à chaque appel (retrait ou droits perdus : plus de téléchargement). Le fichier ne contient que l'instantané publié, jamais noms ou identifiants privés de Planche/variantes/occurrences. Un nouveau bordereau ne réécrit pas la publication précédente.

Contrat `fadi.chiffrage/1` : en-tête fixe, ordre figé des postes, UTF‑8, séparateur point-virgule, guillemets doubles et fins d'enregistrement CRLF, nombres décimaux exacts, références de bordereau/date/devise/lot/source, cause de non-évaluation et couverture. Les champs de texte interprétables comme formules de tableur sont neutralisés. Aucun horodatage injecté. Le même instantané fournit les mêmes octets en français et en anglais. Ni le CSV F08, ni Métrés, ni le CSV #572 ne changent.

## Recette

- Modèle : correspondance par identité, quantités différentes et réordonnancement, couverture incomplète, plan natif avec variante, zéro valable, décimaux/CSV FR=EN, sécurité tableur et confidentialité.
- Navigateur : Planche réelle et services simulés, 1280/390 px FR/EN ; Cost/Coût avec un montant et un « Non évalué », CSV publié et CSV historique distincts, formulaire Chiffrage conservé lors d’un aller-retour vers la comparaison.
- PostgreSQL jetable : refus des mises à jour directes des deux tables, non-mutation de l’instantané, retrait et cascade projet.
- Intégration HTTP sur PostgreSQL attesté DB‑3 : recette fournie (droits de projet, isolation des variantes, relecture historique, octets, retrait). À exécuter avec la cible d'intégration ; une fixture navigateur / une base synthétique ne remplacent pas cette validation.
