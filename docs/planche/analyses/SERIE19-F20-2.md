# Série 19 — F20.2 · Les scripts et la sélection de la Planche

## Source et périmètre

- Coordination et visa de la maquette de la série 19 B : [Fadi #692](https://github.com/RachEma-ux/Fadi/issues/692).
- Extension « Scripts » existante : [documentation du module Sandbox](../../../apps/web/src/modules/sandbox/README.md) et [API du modèle](../../../packages/sandbox-planche-model/src/scripts.ts).
- Le script personnel tourne toujours dans le Worker existant de la Planche, sur la copie du dessin. Pas d’extension supplémentaire, de commande globale, de protocole, d’API distante ni d’accès ajouté au catalogue des agents.

## Appels disponibles

| Appel | Effet sur les éléments sélectionnés au lancement |
| --- | --- |
| `planche.peindre(nomMatiere)` | Applique au recto des faces nues et à la matière des occurrences sélectionnées. Ne repeint pas leur définition ni les autres objets. Une arête seule ou mêlée est refusée plutôt qu’ignorée. |
| `planche.changerBalise(nomBalise)` | Affecte la balise native à la sélection : occurrences, faces et arêtes. |
| `planche.mettreAEchelle(origine, facteur)` | Met la sélection à l’échelle autour de `[x, y, z]` en mètres. Le facteur est uniforme, positif et utilisable géométriquement ; la règle native des pièces/profilés et l’étirement natif de la géométrie nue connectée s’appliquent. |

Les noms de matière et de balise désignent des références existantes. Les espaces aux extrémités et la casse ne distinguent pas deux références ; un homonyme, un nom absent, une valeur vide ou nulle sont refusés. Aucun identifiant d’objet ne peut être fourni explicitement à ces méthodes. Une sélection vide, périmée, hors contexte ou protégée est refusée. Une balise verrouillée n’est pas une destination admissible et un contexte partagé protégé n’est pas contourné par une instance non verrouillée.

Le modèle de travail ne sort du Worker qu’en cas de succès. Les trois appels peuvent être enchaînés dans un même script : une erreur non interceptée ne publie aucun changement et un seul Ctrl+Z rétablit une exécution qui a modifié le dessin. Une opération sans changement ne publie pas un modèle modifié. Après une exécution réussie, la sélection suit le comportement historique de Scripts (créations encore présentes) ; il faut resélectionner en l’absence de création avant une autre exécution. L’aide existante expose les signatures, avec le français comme source et le dictionnaire D-163 pour l’anglais.

## Vérifications du candidat local

- 161 tests verts sur 6 suites ciblées (modèle Scripts, géométrie libre, agents, services d’extensions, client Worker et aide). Huit nouveaux tests couvrent la sélection mixte, les opérations natives, le refus de références ambiguës ou d’ID explicite, les verrous, le contexte, le facteur invalide et l’atomicité.
- TypeScript du modèle Planche : code 0.
- Worker de production regroupé et exécuté dans un thread Node avec le client réel et un pont MessagePort : 4 nouveaux scénarios verts (succès enchaîné, échec de la dernière étape sans modèle publié, sélection verrouillée, sélection vide). Ces preuves ne constituent pas une exécution Chromium ni une validation de sa CSP.
- Recette native `apps/web/e2e/sandbox-module.mjs`, bloc Scripts : la syntaxe a été vérifiée localement. Le scénario utilise les panneaux de matières/balises, le Navigateur, le Worker du navigateur et l’historique Ctrl+Z. Il crée deux témoins et vérifie que seul le sélectionné reçoit les trois changements. Aucun résultat Chromium, CI distante ou préproduction n’est attesté dans ce candidat local.

**Recette fonctionnelle locale :** six contrôles réussis avec Chromium 141.0.7390.37 sur la vraie Planche et le Worker navigateur. Le banc ciblé exécute les cinq contrôles du nouveau bloc de sandbox-module et vérifie l’absence d’erreur JavaScript ; il ne rejoue pas la recette globale ni le contrôle CSP du build de production.
