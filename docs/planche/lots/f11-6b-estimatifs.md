# F11.6b — Affectations et estimatifs du projet

Visa #692, commentaire 7876340385. Dépend de F11.6a et des seules sources natives présentes sur main. Lot 6c (comparaison des variantes et export d'estimatif) distinct, non réalisé ici. Aucun calcul F08, Locaux ou Métrés n'est modifié.

## Autorité et parcours

1. Ouvrir **Chiffrage** par la colonne de la Planche ou **Outils, Bâtiment**, réservation **Maj+B puis Maj+4** après Ctrl+Maj+Espace. Le registre et la résolution physique `Digit4` (AZERTY/QWERTY) sont testés. Tabler `calculator` ; FR source et catalogue EN du Sandbox.
2. Choisir explicitement le projet et la révision du bordereau. Le Sandbox n'infère aucune appartenance au projet. Seul le dessin privé du compte, déjà enregistré, est relu par le serveur pour sa **version et incarnation exactes**. Le panneau annonce que les changements locaux non enregistrés sont exclus. La consultation, la session collaborative et la vue temporaire ne transmettent pas de dessin.
3. Choisir une portée indépendante (débit bois/panneaux, locaux, métrés d'assemblages). Pas de total commun entre portées : leur chevauchement n'est pas attesté. Ne pas reconstruire classé M4, matière/balise ou métrés indisponibles. Bois : nombre, longueur et masse native seulement. Panneaux : nombre et surface de débit selon la fonction native, sans reconstituer le résultat refusé. Locaux : aire, périmètre, volume natifs. Métrés : groupes/composants, arêtes, faces et volume ; pas de valorisation automatique de la géométrie nue. Les limites de complexité refusent la portée au lieu d'en tronquer une partie.
4. Retenir des lignes, une grandeur et un lot par ligne, puis éventuellement un code prix. Le serveur refuse les saisies dupliquées et les grandeurs non natives, applique l'égalité stricte des unités et détecte un chemin d'occurrence ancêtre/descendant. Les motifs quantité absente, prix absent, unité différente ou chevauchement excluent le poste du total. Un prix zéro importé reste évalué. Aucune conversion ni aucun arrondi métier. Le calcul multiplie et additionne les représentations décimales avec des entiers BigInt puis stocke les montants exacts ; le format monétaire visible est adapté à la langue. Un coefficient positif exige un motif, affiché, et ne s'applique qu'une fois au sous-total connu. Chaque lot affiche la couverture ; le total incomplet est explicitement partiel.
5. L'aperçu précède le partage et montre ce qui sera visible. Les identifiants, noms natifs et géométries du dessin ne sont pas renvoyés aux lecteurs du projet ; seul le libellé facultatif saisi pour le partage est conservé. La validation serveur lie chaque confirmation à l'aperçu relu et aux identifiants de version ; une Planche modifiée requiert un nouveau calcul. Le propriétaire du projet ou l'auteur gardant le droit de modifier peut retirer un estimatif. Le bordereau est inchangé.

## Contrat et stockage

Base : `/projects/:projectId/sandbox/chiffrage/estimatifs`.
- `POST /lignes` {planche, incarnation, version, portee} : lecture projet + dessin **propre** au compte. Réponse de candidats sans chemins privés. Le couple version/incarnation doit correspondre au serveur. IDs de lignes valides uniquement dans ce cliché.
- `POST /apercu` : mêmes champs, plus `bordereau`, `affectations` [{id, unite, code, lot, libellePartage?}], `coefficient` (null ou {valeur, motif}). Aucune quantité ou valeur prix reçue du navigateur. Retourne `vue` calculée et `empreinteApercu`. Les contrôles de droits sont sans rapport avec cette empreinte.
- `POST /` {brouillon, confirmation:true, empreinteApercu} : droit de modification vérifié deux fois ; recalcul sous transaction sur le projet et la Planche. Réponse 201 ; rien n'est inscrit pour un aperçu ou un refus (422/409 selon le cas).
- `GET /` : 30 estimatifs récents, poste par poste, dans le projet vérifié. Les lecteurs obtiennent uniquement les données partagées et le droit de retrait calculé, jamais le propriétaire ou la source privée. `DELETE /:id` : retrait explicite sous droit de modification et auteur/propriétaire ; cascade limitée aux affectations de cet estimatif.

Deux tables SQL dédiées (estimations et affectations), FK avec le projet du bordereau, valeurs exactes en JSON et colonnes SQL numériques dérivées. Cohérence des tables SQL seules enregistrée dans l'inventaire. **0060 attribué par le coordinateur, après 0059 (F11.6a).** Aucun changement à la chaîne historique d'export.

## Recettes

- Modèle : grand prix décimal exact, prix zéro, absence de prix/quantité, unité différente, lot/total partiels, facteur et motif, confidentialité du libellé, chevauchement.
- HTTP réel DB-3 : Planche d'origine exacte, refus intercomptes et interprojets, aperçu non mutateur, refus d'empreinte altérée, apport explicite et retrait.
- Chromium : Planche réelle en FR/EN à 1280/390 px, clavier/tactile, réponse d'aperçu et autorisations simulées ; `planche-chiffrage.mjs` inscrit à la CI et découvert par E2E_DEFAUT depuis `ci.yml`. Ne remplace pas la recette DB‑3 intégrée.
