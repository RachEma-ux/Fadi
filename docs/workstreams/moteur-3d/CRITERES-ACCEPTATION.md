# Critères d'acceptation du moteur 3D, relevés un à un (lot E08)

Relevé du 25.12.2026 sur `main@fc211bfcc` (fusion de #954). Demandes PLA-513, PLA-002, PLA-418 et STU-001.

## Quelle liste

Le volet Mission Dot (`MISSION-DOT-FADI.md`, dernière ligne) renvoie à « 20 critères d'acceptation globaux ». Cette liste de
20 n'a été retrouvée ni dans le dépôt et son historique, ni dans les Issues #682 et #692, ni dans les concepts conservés,
ni par une recherche dans le Drive. La seule liste écrite est le §13 du concept « 3D Engine et Compute Engine V3 » : elle
compte **18 critères**, relevés ci-dessous. Les deux autres ne sont pas inventés.

**Décision du 25.12.2026 (coordination) : ces 18 critères font foi.** PLA-513 se ferme quand les 18 sont prouvés, pas avant.

**Bilan : 11 prouvés sur main, 7 prouvés en partie ou non prouvés.**

## Comment lire

- Une case n'est cochée que si tout le contrôle demandé est prouvé sur main. Un critère prouvé en partie reste décoché, avec
  son manque et le lot qui le porte (plan ENGINES-100).
- **CI** : [exécution 51839468562](https://github.com/RachEma-ux/Fadi/actions/runs/51839468562), jouée sur `babb1b256`. Son
  contenu est exactement celui de main (même arbre `b310d985`). Dix tranches de recettes, toutes vertes ; essais du serveur
  avec base : 3 060 verts.
- **Local** : essais ciblés rejoués le 25.12 sur `fc211bfcc`.
- Les recettes se nomment par leur fichier dans `apps/web/e2e/`. Les gestes tactiles y sont simulés, et le rendu y passe par
  un processeur, sans carte graphique.

## Les 18 critères

### Moteur 3D

- [x] **1. Architecture** : frontières respectées, aucun import du domaine par le noyau.
  - `check-module-deps` conforme : 4 174 fichiers, 22 659 imports. `check-frontieres.test.mjs` : 43 verts.
  - `apps/web/src/lib/moteur-3d/` n'importe que `three` et ses propres fichiers (relevé des imports).
- [x] **2. Non-régression** : essais, types, construction et recettes verts.
  - CI ci-dessus, tous les contrôles joués sont verts. Quatre tâches y sont sautées par construction : corpus Studio
    lourd, essais simulés DB1/2, Mission 004 sans base et reprise du résultat de la PR (main seulement).
- [x] **3. Navigation** : souris, trackpad, tactile, préférences et sensibilités.
  - `navigation.test.ts` : souris, trackpad, bornes et préférences enregistrées. `atelier-nouveau` : au téléphone simulé, un
    doigt tourne, deux doigts zooment.
  - Limite : aucun vrai téléphone ni vrai trackpad.
- [ ] **4. Rendu** : mesures `window.fadiMesures3D` et référence P.118 préservées.
  - Les mesures existent et sont lues par `atelier-nouveau` et `moteur-3d-sans-gpu`.
  - **Écart de 69 088 à 67 624 triangles, expliqué** : il vient de l'exemple, pas du moteur. Le 22.12.2026, la façade du projet
    retenu a remplacé l'ancienne (`181945f56`, puis `eec681430`). Ses fenêtres sont à toute hauteur, sans allège ; l'ancienne
    en avait une de 0,80 m sous chacune.

    | Ce qui change | Triangles à l'écran |
    |---|---:|
    | Morceaux de mur sous les fenêtres, en moins ; murs des deux portes 11 et 12, redécoupés | −1 488 |
    | Une fenêtre de plus (127 au lieu de 126), vitrage dessiné deux fois | +24 |
    | **Total** | **−1 464** |

    Tous les autres objets ont le même nombre de triangles avant et après. Les appels de dessin n'ont pas bougé : 303.
  - **Référence contrôlée** : `reference-p118.test.ts` compte objets et triangles de chaque classe ; la recette
    `moteur-3d-sans-gpu` exige 67 312 triangles en 303 dessins, avant et après repli : depuis les imports IFC, les
    26 ouvrages de la rampe (312 triangles) sont dessinés pleins, donc une fois au lieu de deux ; le modèle garde ses 65 019. À cocher quand ce lot est sur main.
- [x] **5. Géométrie** : ni le rendu ni la consultation ne changent le modèle.
  - `planche-lecteur-presentation` : quatre objets avant et après, Ctrl+Z et Suppr sans effet. `planche-designer-presentation` :
    rien n'est écrit avant « Accepter ». `gde-timeline` : aucune requête de calcul pendant la lecture.
- [ ] **6. Repères** : contrôles SIG et BIM sur coordonnées connues, unités explicites.
  - Prouvé : conversions aller-retour, unités et refus (`repere-diagramme-site.test.ts`, `contrat-geodata-k1.test.ts`,
    `studio/reperes.test.ts`, `crs-diagramme.test.ts`). Relief dessiné dans la Planche et dans l'Atelier sur P.118
    (`a10-terrain-scenes`), avec un témoin de recette.
  - **Manque 1** : l'écart entre parcelle et bâtiment sur des points de contrôle. **Lot E07**. Le levé lui-même est reporté
    après la version 1 (décision Q04) : Fadi dit « non vérifié sur le terrain ».
  - **Manque 2** : sur main, l'Atelier et la Planche ne reçoivent pas encore le relief du site (K1-M1 et K1-M2,
    [K1-CLOTURE](K1-CLOTURE.md)). Pour l'Atelier : demande PLA-015, codée (`0c32fe80e`), en relecture.
- [ ] **7. Données** : source, millésime, licence, résolution et incertitudes documentés.
  - Prouvé pour les diagrammes : `gde-p118` lit des fiches qualifiées ; `geodata-gde11` rend huit verdicts de droit ; garde
    `gde-l09-0-sources` : 5 verts.
  - **Manque** : contrôles du registre des sources joués en CI, **lot E33** ; licences lues et millésimes à jour,
    **lot E58** ; provenance absente des cartes d'ombre de la Planche, **lot E04**.
- [x] **8. Visite** : itinéraires et collisions validés, références invalides signalées.
  - `planche-visite-immersive` : passage, refus, parcours ordonné, pause et réouverture, sur ordinateur et téléphone simulé,
    en français et en anglais. `graphe-visite.test.ts` : porte trop basse, trou et changement de niveau sans liaison refusés.
  - Limite : jouée sur un petit dessin d'essai. Pour P.118, voir J5 plus bas.
- [x] **9. Présentation** : progression réversible, modèle non modifié, navigation alternative.
  - `planche-lecteur-presentation` : retour au premier plan, flèches, boutons, préférence de mouvement réduit respectée.
    `gde-timeline` : deux lectures identiques, dont une en mouvement réduit.
- [ ] **10. Performance** : comparaison avant et après reproductible, budgets approuvés.
  - Protocole et référence Studio P.118 ([B0D](ce-00/B0D-MESURES-REFERENCE.md)) ; réactivité, image et mémoire
    ([E26](ce-07/MESURES-P118-E26.md)). Le premier chargement ne contient pas `three`.
  - **Avant et après** : [DESSIN-P118](ce-07/DESSIN-P118.md), deux versions en alternance, banc `scripts/bench/dessin-p118.mjs`.
  - **Budgets approuvés** le 01.01.2027, dans la même fiche : les comptes de dessins et de triangles bloquent la CI, durées et
    mémoire se contrôlent au banc local. À cocher quand ce lot est sur main. Carte graphique et téléphone restent non
    évalués (PLA-512, décision Q11).
- [x] **11. Sécurité** : permissions, isolation des projets, publication sans fuite.
  - `sandbox-presentations.test.ts` (6, avec base) : privée par défaut, révocation, copie sans position. `planche-publier-presentation`
    et `planche-publication-interactive` : sans compte, autre compte et membre d'organisation. Contrôle des secrets vert en CI.
- [x] **12. IA** : commandes validées, hypothèses déclarées, refus.
  - `planche-agents-propositions` : hors portée et mauvaise version refusées, accord humain seul. `sandbox-agents.test.ts` (21)
    et `studio-agents.test.ts` (16), avec base. `agents-planche.test.ts` : hypothèse gardée avec son motif. Garde
    `a15-cartographie` : 4 verts.
  - Suite hors critère : emprises manquantes de certains objets Studio, dites « non évaluées ». **Lot E06**.
- [ ] **13. Continuité** : Issue, PR, preuves, STATUS et HANDOFF à jour.
  - Prouvé : `check-continuity` vert ; Issues #558 et #682 ouvertes.
  - **Manque** : la matrice des vues 3D datait du 6 décembre et TASKS disait « à faire » des étapes livrées. Corrigé par **ce
    lot, E08** ; à cocher quand il est sur main.

### Calcul

- [ ] **14. Réactivité** : les tâches lourdes n'immobilisent pas l'interface.
  - Prouvé : répartition entre gestes et fond, exécution hors du fil principal et délais (`ordonnanceur.test.ts`,
    `hote-worker.test.ts`).
  - **Manque** : documents de l'Atelier et image d'un champ GeoData sont encore calculés dans le fil principal sur main. Leur
    déplacement arrive avec la **PR #955**. Mesures de réactivité : **lot E26**.
- [x] **15. Cohérence** : résultat périmé ou annulé jamais engagé.
  - `ordonnanceur.test.ts` : résultat ancien arrivé après le nouveau, jamais remis ; nouvelle révision, tâche annulée.
    `cle-calcul.test.ts` : clé canonique des paramètres.
  - Suite hors critère : version du calcul dans toutes les clés du cache. **Lot E25**.
- [ ] **16. Résilience** : panne, délai, annulation, reprise, quotas et concurrence.
  - Prouvé : plantage, délai et annulation dans le navigateur ; reprise des exports de terrain (`exports-reprise.test.ts`, 13).
  - **Manque** : travaux Studio et courriels repris après un arrêt, **PR #955** ; coupure du réseau et deux serveurs à la
    fois, **lot E27**.
- [x] **17. Sécurité du calcul** : droits, purge, isolation et intégrité des fichiers produits.
  - `stockage-objet.test.ts` (20) : écart d'empreinte ou de taille refusé. `exports-reprise.test.ts` : export expiré effacé.
    `contraintes-site.test.ts` : rien n'est lu pour une zone d'un autre espace. `geodata-diagrammes-exports.test.ts`, avec base.
  - Suite hors critère : fichiers de terrain dans le stockage objet. **Lot E28**.
- [x] **18. Mutualisation** : aucune infrastructure nouvelle sans preuve de lacune.
  - [ADR-COMPUTE-01](../../continuity/decisions/ADR-COMPUTE-01.md) acceptée ; services communs dans `apps/web/src/lib/calcul/` ;
    `registre-caches.test.ts` recense tous les caches. Aucun Redis, aucune seconde base.

## Critère de sortie de la phase P4 (PLA-418)

« Visite et designers recettés ; IA traçable ; J4 à J6 démontrés. »

| Élément | État sur main | Preuve ou manque |
|---|---|---|
| Visite | Prouvé | Critère 8 |
| Designers de présentation et de visite (A16a, A16b) | Prouvé | Fusionnés ; `planche-designer-presentation` et `planche-visite-immersive`. La fiche PLA-418 les disait encore hors de main |
| IA traçable | Prouvé | Critère 12 |
| J4, niveaux et inspection sur P.118 | Prouvé | `atelier-nouveau` : 7 niveaux en 3 présentations, dont l'éclaté, aucune vue vide ; un clic sur un mur ouvre sa fiche |
| J5, visite de P.118 | **Non prouvé** | Le parcours de P.118 d'un bout à l'autre arrive avec la **PR #956** (avec la correction des fenêtres `0e3a41f6f`, demandée par la relecture). Aucune recette de CI ne le joue sur P.118 : lot E66, ci-dessous |
| J6, diagrammes sur P.118 | **En partie** | `gde-p118` : 9 lots vérifiés, 6 partiels, 0 échec. Manques nommés dans la matrice de l'[audit](AUDIT-8-0.md) |

P4 reste donc ouverte pour J5 et J6.

## Lot E66 : « Recettes P.118 du moteur 3D »

Pris le 25.12.2026. Un seul lot, sans changement d'écran, écrit sur la PR #956 puis reposé sur la troisième tête 3D :

1. J5 : une recette visite P.118 du rez-de-chaussée au dernier étage, sans traverser ni mur ni fenêtre.
2. J6 : axonométrie ouverte sans WebGL2 et depuis un brouillon créé à l'écran ; réglage et borne haute de l'éclaté ; récit
   enregistré puis relu ; refus d'un export GLB sans droit.
3. T11 : la chaîne GeoData, diagramme, Studio, Portfolio jouée d'un bout à l'autre, après E11 et E59.

**Écrit et joué en local le 25.12.2026** (tête locale sur la troisième tête 3D, rien sur main) : `gde-p118` passe de 9 à
14 lots vérifiés, 3 partiels, 0 échec, en 105 à 115 secondes au lieu de 80.

- J5 : P.118 est redessiné dans la Planche depuis l'exemple du dépôt, puis visité de l'accueil à la direction, cinq étages
  dans l'ordre et six portes franchies, aucun mur ni fenêtre.
- J6 : les manques du point 2 sont joués à l'écran, ainsi que le récit au clavier, au toucher et en mouvement réduit.
- T11 : la chaîne passe, sauf un geste sans écran, l'approbation d'une remise Studio 05 par l'administration.
- Défauts trouvés et corrigés : le récit d'un diagramme était effacé à l'enregistrement ; le catalogue thématique manquait
  sur une installation neuve, la migration le charge maintenant.
- Restent partiels : repères estimés, mesurés ou calculés (lot E23) ; nombre de familles du catalogue, relu de l'archive ;
  l'approbation ci-dessus.

J5 et J6 se cochent quand ce lot est sur main, CI verte.

## Ce qui n'est pas encore sur main

| Où | Ce que cela change ici |
|---|---|
| PR #956 (`d0f6bb797`) | J5 : visite de P.118. GDE-04 et GDE-11 : feuille composée exportée en SVG, PDF et DXF (X-191, PLA-514) |
| PR #955 (`ea776aafe`) | Critères 14 et 16 |
| Troisième tête 3D, locale (`357085b3d`) | E03, grandes scènes : critères 4 et 10, en partie. Calques animés de la présentation : GDE-09. Mini-plan et points de la visite |
| Lot E66, local | J5, J6 et T11, ci-dessus |
| PLA-015, locale (`0c32fe80e`) | Critère 6, relief du site dans l'Atelier |

Aucune de ces lignes n'est comptée comme prouvée.
