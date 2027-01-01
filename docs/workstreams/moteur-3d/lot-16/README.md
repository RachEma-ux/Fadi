# Mission #682 · lot 16 — références locales de robustesse

> **Lecture au 1er janvier 2027.** Ces bancs sont figés sur la base ci-dessous : depuis main, leur garde refuse de
> démarrer, parce que l'ordonnanceur et le jeu P. 118 ont changé. Pour les rejouer, prendre ce commit ou mettre à jour les
> empreintes attendues. `statistiques.test.mjs` se lance à la main (`node --test`), aucune commande npm ne le joue.
> Rien n'est mesuré ici dans un navigateur, sur carte graphique ni sur téléphone : PLA-512 reste ouverte pour ces mesures.

Base figée `185fcbd8f464d3888b594a711d4ffdcaf51511da`, sans le lot 03.
Ce dossier ne modifie aucun code produit, ne fixe aucun budget et ne propose
aucune optimisation. Le lot 16 complète [CE-00](../ce-00/B0D-MESURES-REFERENCE.md) sans
utiliser le chiffre Mercator de 4,9 % comme mesure générale.

## Ce qui a été exécuté

- Deux processus indépendants A/A, deux sessions par processus et deux vrais
  Workers Node par session. Le script vérifie les blobs de l’ordonnanceur
  Studio et des empreintes, puis chauffe trois fois. Les charges sont
  synthétiques à taille fixe et calcul déterministe, les barrières verrouillent
  le moment où arrive une réponse sans la fabriquer.
- **4 sessions, 1 368 événements, 124 engagements attendus, 16 réponses
  périmées rejetées, 32 annulations, 16 expirations.** Le résultat de la
  tâche remplacée n’est jamais engagé ; une annulation coopérative ne remet
  la valeur tardive qu’en non-engagé, et un autre numéro de révision ou une
  vérification négative la refusent. La capacité réservée permet à une
  action interactive de se terminer pendant qu’une tâche de fond retenue
  conserve son emplacement. Le deuxième fond attend réellement.
- [Traces A](robustesse-worker-A.json), [traces B](robustesse-worker-B.json),
  [résumé recalculable](robustesse-resume.json). Quelques valeurs de ce seul
  matériel, sans comparaison produit :

| Trajet Node | n | p50 | p95 |
| --- | ---: | ---: | ---: |
| Démarrage de deux Workers | 4 | 72,43 ms | 99,67 ms |
| Interaction, petite charge | 16 | 0,38 ms | 2,06 ms |
| Interaction, charge moyenne | 16 | 1,64 ms | 2,06 ms |
| Fond : attente du deuxième | 32 | 1,73 ms | 2,19 ms |
| Fond : lancement à résultat | 64 | 4,74 ms | 8,36 ms |

Les barrières et le seuil d'expiration de 50 ms appartiennent au témoin ;
ce ne sont pas des réglages du produit. Trois premiers travaux de chauffe
sont tracés mais ne figurent pas dans ces durées par classe. Le p95 d'un
groupe minuscule peut correspondre au maximum.

**Six tests** du collecteur : absence ≠ zéro, comparabilité des repères,
tampon borné, disponibilité du résultat GPU après le chrono CPU, rejet
disjoint/expiré/perdu et garde instance locale. Le composant WebGL simulé
n’a ni GPU ni contexte Chromium : il ne prouve pas le capteur sur un vrai GPU.

## Recette navigateur à exécuter sur l’environnement de Claude

Utiliser une API et un PostGIS jetables avec un serveur issu du SHA et
le navigateur Chromium correspondant au dépôt. Le pilote exige l’opt-in
`CE16_INSTANCE_JETABLE=oui`, refuse les origines non locales, contrôle la
fixture P.118 (SHA-256 dans le JSON) et ne touche pas à la préprod. Si le SHA
est attesté par l’archive mais que Git est absent, donner `CE16_SHA_DECLARE`.
La version de l’application est confirmée séparément par `/version` quand
elle est disponible ; une réponse différente arrête le banc.

Exécuter depuis la racine Fadi :

```sh
export FADI_SOURCE="$PWD" BASE_URL=http://127.0.0.1:3001 CE16_INSTANCE_JETABLE=oui
D=docs/workstreams/moteur-3d/lot-16
node --test "$D/statistiques.test.mjs"
node --import tsx "$D/banc-robustesse-worker.mts" > /tmp/fadi-16-worker-A.json
node --import tsx "$D/banc-robustesse-worker.mts" > /tmp/fadi-16-worker-B.json
node "$D/resumer-worker.mjs" /tmp/fadi-16-worker-A.json /tmp/fadi-16-worker-B.json
CE16_OUT=/tmp/fadi-16-A node "$D/lancer-chromium.mjs"
CE16_OUT=/tmp/fadi-16-B node "$D/lancer-chromium.mjs"
CE16_OUT=/tmp/fadi-16-GPU CE16_GPU=oui node "$D/lancer-chromium.mjs"
CE16_OUT=/tmp/fadi-16-WebGPU CE16_HOTE=atelier CE16_WEBGPU=oui node "$D/lancer-chromium.mjs"
```

Les profils bureau et mobile **émulé** sont séparés. Ordre alterné entre
les profils et les hôtes. Froid est le premier montage dans la session ;
chaud le remontage dans le même contexte. Le routage bloque les origines
externes et désactive le cache HTTP, donc aucune mesure de cache disque
chaud. Charge Atelier : fixture P.118 du dépôt, pas des données privées du
projet. Charge Planche : rectangle natif de 4 × 3 m. Le manifeste du pilote
contient OS, CPU, écran CSS, DPR, navigateur, mode observé, corpus et
limites. Pour une vraie comparaison A/A, consigner cadence, alimentation,
charge de fond, pilote graphique, moteur et absence d’autre onglet actif ;
ne comparer qu’à repères identiques. Garder les collections avec et sans
sonde GPU distinctes, car une instrumentation peut coûter du temps.

- Temps du pilote (Playwright) ≠ durée d'une tâche du navigateur ≠ mesure
  GPU. Les séries `rendus` sont celles de l’Atelier ; le pilote garde
  également écart entre trames et longues tâches lorsque l’observateur
  est supporté. Absence de point ≠ zéro ; disponibilité et effectif figurent
  dans la trace. Les lectures `performance.memory` sont approximatives et
  séparées du RSS du processus Node.
- Le timer GPU WebGL2 est optionnel. Il encadre les premiers appels de
  dessin du canevas natif jusqu’à la fin du même tour JS (pas toute la
  trame), interroge seulement les résultats prêts et écarte les résultats
  disjoints, conflits, expirations et pertes. Tampons et textures comptés
  par contexte et par appels create/delete (pas des octets GPU, ni une
  valeur à comparer au compteur de géométries Three). Pour les deux
  remontages, relever la baseline chaude du même contexte et lire les
  comptes par état. La rétention interne réutilisée n’implique pas une
  fuite.
- Rejouer séparément `BASE_URL=http://127.0.0.1:3001 OUT=/tmp/fadi-16-studio-exact
  node apps/web/e2e/studio-exact.mjs` pour le vrai OCCT, le remplacement
  d’un résultat tardif et l’arrêt/reprise. Cette recette n’est pas la
  mesure de latence de la charge Node.

## Matrice de couverture réelle

| Indicateur | Local Dot | À lire sur le navigateur ou le matériel |
| --- | --- | --- |
| Attente, exécution, annulation, délai, révision, réponse tardive | Traces réelles Node / Workers, corpus fixe | Worker navigateur natif, vrai OCCT, mêmes règles de non-engagement |
| Temps de rendu, navigation froide/chaude, désignation, coupe Atelier | Non mesuré dans Chromium | Rapports bureau/mobile émulé ; séparer métrique de pilotage et CPU |
| Planche, clic et navigation | Non mesuré dans Chromium | Clic, molette bureau ; tactile multi-contact à part |
| Durée GPU directe et ressources | Mécanique testée sur doubles ; aucune mesure GPU réelle | WebGL2 et timer autorisé ; si extension absente, marquer indisponible |
| WebGPU et repli | Non mesuré | Mode observé seulement ; essai distinct, aucun gain déduit |
| Tas navigateur/mémoire GPU réelle | Non mesurés | Tas Chromium conditionnel, compteurs documentés, octets GPU non déduits |
| Ressources après démontage et remontage | Workers Node réellement démontés, RSS sans garantie de retour immédiat | Deux remontages des hôtes, mémoire après stabilisation |
| Téléphone physique, autonomie, tactile multi-contact | Non mesurés | Essai physique séparé, ne pas remplacer par l’émulation |
| Préproduction | Non consultée par ce banc | Vérification séparée du journal si nécessaire |

Ne pas changer les seuils CI depuis ce relevé ; faire d’abord un second
relevé de référence dans des conditions strictement identiques.
