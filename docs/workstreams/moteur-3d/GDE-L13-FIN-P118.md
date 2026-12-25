# GDE-L13 · Fin du démonstrateur P.118 : mesures, robustesse, récit

Suite de [GDE-L13a](GDE-L13a-P118.md) et [GDE-L13b](GDE-L13b-P118.md), 22.12.2026. Recette `apps/web/e2e/gde-p118.mjs`,
jeu `apps/web/e2e/donnees/gde-p118.json`. Aucune migration.

**État : codé, joué sur base jetable locale** (PostGIS 16, build de production, Chromium) : 14 lots vérifiés, 3 partiels,
0 échec. Avant ce lot : 9 vérifiés, 6 partiels. La CI fait foi.

## Ce qui est ajouté

| Étape | Contenu |
|---|---|
| D1 · Mesures | Appels de dessin, triangles, rendu médian, mémoire JavaScript après ramasse-miettes, trames de l'animation, calques rassemblés puis écartés depuis l'écran. Lues sur `window.fadiMesuresDiagramme`, présent seulement quand l'axonométrie est ouverte |
| D2 · Robustesse | Lecture annulée, réponse périmée jamais affichée, panne dite puis reprise, retour en 3D sans nouvel appel |
| D3 · Récit | Récit enregistré avec le diagramme, chapitres titrés « Démonstration … », lecture, pause, clavier, mouvement réduit |
| D4 · Partiels | Navigateur sans WebGL2, éclatement réglé à l'écran puis exporté, droit d'export refusé, translations horizontales du GLB |

## Mesures de référence

Aucun seuil : ces valeurs servent de point de comparaison sur le même banc. Le dessin est logiciel (SwiftShader) ; une
vraie carte graphique reste **non évaluée**. Le rapport de la recette (`gde-p118-rapport.md`) porte celles de chaque passage.

| Axonométrie P.118, 1280 × 900 | Appels de dessin | Triangles | Rendu médian | Mémoire JavaScript |
|---|---|---|---|---|
| Calques rassemblés | 4 | 8 | 0,5 ms | 29,2 Mo |
| Calques écartés | 4 | 8 | 0,5 ms | 29,3 Mo |

Seules deux égalités sont exigées, vues cadrées : écarter les calques ne change ni les triangles ni les appels de dessin.

## Défauts trouvés et corrigés

1. **Récit perdu à l'enregistrement** : le serveur reconstruisait la présentation sans `timeline`. Il garde désormais le
   récit de la définition, contrôlé par le contrat (calques connus, instants croissants). Il n'entre dans aucun calcul.
2. **Chapitre sans titre** : `timeline[].titre` est ajouté au contrat, facultatif. Sans titre, l'identifiant désigne le
   chapitre, comme avant ; aucun titre n'est inventé.
3. **Identifiants techniques dans le récit** : les calques visibles sont nommés par leur titre.
4. **Nouvel appel à chaque retour en 3D** : une lecture reçue pour la même révision est reprise. Une panne se relit.
5. **Colonnes trop étroites et bouton « Lire » illisible au survol** : mise en page du récit corrigée.
6. **Captures de la recette** : le masque de Playwright passait sous la fenêtre modale. Le dessin est maintenant masqué par
   un style posé avant la capture.

7. **Sections du récit** (retouche du visa) : Progression narrative, Chapitres, Calques visibles, Présentation et Révisions
   sont pliées par défaut, avec un résumé d'une ligne. La lecture, les alertes et les conflits restent visibles. Masquer un
   calque ou passer en Plan ne replie pas une section ouverte. Les dates des révisions sont en heure suisse.

8. **L07 et L10b levés** : le contrat ne déclare aucun espacement maximal, la seule limite est celle du dessin. Au-delà, l'écran
   refuse, le dit même section pliée, garde la vue et reprend avec une valeur admise. Le récit est joué au toucher sur un
   écran tactile de 390 px : chapitre, début, progression, lecture et pause.

9. **Légende pliée** (visa) : une ligne donne le nombre de calques et d'entrées, un calque de plus de six entrées est replié
   dedans. Les attributions des données restent visibles, légende pliée. Une légende inconnue s'écrit « non évaluées ».

10. **Récit gardé** (relecture) : changer le filtre, la version ou le gabarit effaçait le récit sans le dire. Il est maintenant
    mis de côté avec la preuve à refaire, puis remis avec la preuve nouvelle. Un calque disparu quitte ses chapitres ; seul un
    chapitre resté sans calque est retiré. « Actualiser les sources » nomme ces chapitres avant le geste, et s'annule.

11. **« Retour à la couche »** est sorti de la légende pliée : un seul bouton, visible hors de l'onglet Calques, ramène au
    dernier calque réglé, sinon au premier visible.

## Ce qui reste non évalué

- L06 : brouillon analytique créé depuis l'écran : levé ensuite par [GDE-L06](GDE-L06-VUE-3D-ECRAN.md).
- L08 : aucune version du jeu ne déclare d'indicateur de repère (estimé, mesuré, calculé).
- L09 : aucune famille du catalogue n'a de source qualifiée sur la sélection.
- Mesures sur une vraie carte graphique.

Le droit d'export refusé est vérifié avec une fiche de recette écrite dans un dossier temporaire (contours des communes, ce
seul droit changé), importée en base jetable seulement : aucune fiche réelle du jeu ne porte ce refus.
