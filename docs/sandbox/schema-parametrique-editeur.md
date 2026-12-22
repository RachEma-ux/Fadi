# F18.6b · Schémas dans la Planche

L'onglet **Schémas** s'ouvre dans le panneau **Scripts**, sans commande de menu
ni raccourci supplémentaires. Sur ordinateur le graphe SVG montre les
dépendances ; la liste du nœud choisi permet de raccorder les ports au clavier.
Sur téléphone, le graphe est consultable et les paramètres sont ajustables,
mais les raccords restent réservés au grand écran. L'exemple coté est une
géométrie d'exemple, pas une lecture des dimensions du projet.

## Exécution et état

- Le validateur et le compilateur de F18.6a prennent toujours en charge les
  schémas v1. La v2 conserve les anciens nœuds et ajoute des ports typés,
  l'indexation, des appels natifs et des bornes/unités facultatives. Une
  fonction de dessin conserve l'API Planche ; aucune bibliothèque de graphe
  ni API géométrique parallèle.
- Les lectures de la sélection et du dessin proviennent de l'instantané
  fourni au Worker lorsque le calcul est déclenché. Les écritures ont lieu
  dans un dessin isolé à espace d'identifiants distinct ; une action visant un
  objet de l'instantané est refusée. Les mêmes bornes et règles d'isolement
  du Worker Scripts restent en vigueur. Le langage de script généré ne
  permet ni nœud personnalisé ni entrée de code libre.
- Le résultat se dessine en surbrillance filaire temporaire dans la vue de la
  Planche. Annuler ou fermer l'onglet libère l'aperçu. La surbrillance limite
  le nombre de traits dessinés, mais ne modifie pas le résultat. La pose
  vérifie encore le modèle et la sélection puis crée ou remplace le groupe
  en une opération d'historique. Quand le groupe existe, son identité et
  son placement sont conservés. Les groupes partagés ou verrouillés ne
  sont pas remplacés. L'édition d'un schéma est réservée au contexte racine.
- Unités (contrats géométriques CG v1.0, décision D5) : chaque nœud porte une
  dimension (exposants des degrés, des mètres et des radians) tirée des
  paramètres déclarés `degres` ou `m` et du nœud `rad`. `*` et `/` additionnent et soustraient
  les exposants : le quotient de deux angles en degrés est un rapport sans
  unité, un produit de deux angles n'est plus un angle (`(a × a) / a` reste en
  degrés). `+`, `-` et les séries gardent la dimension de leurs opérandes et
  refusent deux dimensions différentes (un angle plus une longueur, des degrés
  plus des radians). `rad` n'accepte qu'un angle en degrés et rend un angle en
  radians ; `sin` et `cos` n'acceptent qu'un angle en radians ou un nombre sans
  dimension (ni degrés, ni mètres). Un paramètre déclaré `sans` porte une
  dimension explicite : `90° + 1` est refusé quand `1` est déclaré `sans`.
  L'élément d'une série (`indice`) garde la dimension de la série. Le port
  `degres` de `tourner` n'accepte qu'un angle en degrés ou une valeur non
  annotée (convention historique), jamais des radians, des mètres ni un
  nombre déclaré `sans`. Tout écart refuse le schéma (`unite`). Un paramètre
  sans unité déclarée est lu tel quel et s'accorde avec toute dimension, comme
  avant. Les nœuds de lecture et les appels natifs ne portent aucune unité.
- Trace d'exécution : `schemas.executer` rend la version du schéma
  (`schema-v1` ou `schema-v2`), celle du paquet appelant (`paquet`,
  `identifiant@version`) et la version d'algorithme de la clé de calcul qui les
  associe (`versionAlgorithme`, `identifiant@version+schema-vN`,
  `versionAlgorithmeSchema`), sans changer le format du schéma.
- L'import JSON place le schéma lu dans le brouillon, aperçu éteint. Si le
  brouillon ouvert diffère du schéma appliqué, ou du nouveau schéma ou de
  l'exemple tel que posé, l'import,
  « Nouveau schéma », « Exemple » et le choix dans la liste demandent d'abord :
  garder le brouillon (choix proposé, Échap) ou le remplacer. Un fichier refusé
  ne touche jamais au brouillon. Changer d'onglet ou fermer le panneau garde
  le brouillon. Chaque Planche a le sien : il ne paraît pas dans une autre, et
  « Enregistrer sous » l'emporte dans la copie.
- L'export JSON contient le schéma et ses réglages, pas la sélection, le
  modèle, le script de la personne ni un fichier exécutable.

## Vérification

- Recette Worker existante `node apps/web/e2e/planche-schema-parametrique.mjs` :
  quatre cas de F18.6a et les nouveaux cas v2 (lecture réelle, composant
  imbriqué et refus d'effacer la face d'origine).
- Recette Chromium `node apps/web/e2e/planche-editeur-schemas.mjs` sur une
  instance de test Fadi : aperçu sans écriture, refus de la borne invalide,
  pose en un pas, relecture de la Planche et ergonomie à 412 px. À inscrire
  dans la tranche p2 après la recette Worker et dans E2E_DEFAUT.
