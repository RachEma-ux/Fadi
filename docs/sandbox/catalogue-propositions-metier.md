# F23.5 — Propositions métier natives de la Planche

La boîte Agents présente le catalogue existant, maintenant recherchable, en français et en anglais. Les lignes sont descriptives et ne sont pas des commandes de dessin. Un outil lié à la Planche, mais non exposé aux propositions, est affiché dans une section distincte. L’identifiant de l’action est le même dans le panneau, dans le catalogue MCP et dans le dialecte fermé de F23.4.

Ancrage des points d’entrée : main `9b3ddb27e5190cdac2179c21691fdef2dbe719ca`. Les tests d’égalité ont utilisé les mêmes blobs de ces fonctions.

| Proposition | Point d’entrée natif | Entrées explicites et portée |
|---|---|---|
| `declarerlocal` | `locaux.ts#creerLocal` (`0e984daf`) | Face horizontale comprise dans la portée, numéro et nom, usage facultatif |
| `rattacherniveau` | `niveaux.ts#rattacherAuNiveau` (`ace1bfec`) | Occurrence dans la portée ; niveau existant consulté seulement |
| `dimensionnerbaie` | `baies.ts#modifierBaie` (`c501bfdd`) | Mur dans la portée, baie de ce mur, largeur et hauteur en mètres |
| `epaissirdalle` | `dalles.ts#modifierDalle` (`b7d63c07`) | Dalle dans la portée et épaisseur en mètres ; trémies conservées |
| `epaissirtoiture` | `toitures.ts#modifierToiture` (`45b3040b`) | Toiture dans la portée et épaisseur en mètres ; pente et forme conservées |
| `elargirescalier` | `escaliers.ts#modifierEscalier` (`da1a1f5e`) | Volée droite du noyau dans la portée, intacte et libre ; largeur en mètres |

Les outils booléens restent utilisables dans la Planche mais leur adaptateur WASM local n’est pas intégré au Worker Scripts et au calcul canonique serveur. Les réglages de scènes sont globaux et ne sont pas exposés sous une portée d’objets. Débit, exports et contrôle de la maquette restent des parcours natifs distincts ; aucun fichier n’est émis et aucun rapport n’est simulé par une proposition. Pas de plan 2D vers bâtiment, pas d’API additionnelle, pas d’élargissement de jeton.

## Garanties et recette

- Les références annexes ne sont pas des cibles modifiables : un niveau doit exister et une baie doit appartenir au mur autorisé. Seules les fonctions natives sont appelées. Un verrou, une cible inexistante, un refus natif ou un effet imprévu rejette l’opération.
- Les changements sont comptés même sans déplacement de géométrie (métadonnées d’un local sur une face, définition partagée modifiée). La vérification remonte aux occurrences racines touchées et refuse les modifications étrangères à la portée. Les remplacements métier suivent le résultat natif ; aucun nouvel identifiant fourni par le client n’est accepté.
- Comparaison à la commande directe dans `agents-actions-natives.test.ts`, dont un refus hors portée et une baie impossible. La recette Chromium `apps/web/e2e/planche-agents-catalogue.mjs` utilise le vrai panneau, le vrai serveur et une Planche synthétique : filtre, aucune exécution du catalogue, refus, accord puis une seule étape. Elle requiert l’environnement de recette (compte et migrations actives), et n’utilise pas la préproduction.
