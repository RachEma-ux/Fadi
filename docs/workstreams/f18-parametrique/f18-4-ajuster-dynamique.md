# F18.4 — Ajuster un composant dynamique à la pose

Activer **Composants dynamiques** et sélectionner une seule occurrence dynamique déverrouillée dans le dessin principal. Lancer **Ajuster à la face** par le panneau dynamique ou **Ctrl+Maj+Espace, Maj+Q, A**.
- **Dimensions de la face** : pointer une face plane. Le premier bord fixe l’orientation tangente de l’aperçu, et les dimensions suivent les deux axes du plan, pas l’orientation de la caméra. Les valeurs LenX et LenY sont dans les unités natives ; la cote d’aperçu suit l’unité affichée du projet.
- **Écart entre deux faces** : pointer deux faces planes parallèles distinctes. LenX mesure l’écart normal ; les autres dimensions de l’occurrence gardent leur échelle sauf ce que demandent ses règles. La position le long de la première face est préservée.

La prévisualisation utilise le vrai modèle Planche sans écrire ; les bords des faces pointées sont surlignés. La validation soumet les mesures au moteur de règles natif et fait un seul pas. Une instance sœur reste inchangée. Une règle absolue sur un Len incompatible n’est pas contournée par une seconde mise à l’échelle. Une règle invalide, un plan non qualifié ou un réglage hors plage affiche un refus sans mutation. Pas de liaison automatique après la pose et pas de changement de l’outil d’agence **Ajuster à la baie**.

Une option exposée peut être une liste **ou** une plage numérique min/max/pas. Saisir les trois bornes dans l’unité native du paramètre ; la valeur actuelle doit déjà être compatible. On peut régler le curseur dans le panneau ou dans la vue. Dans la vue, le déplacement donne un aperçu sans historique ; relâcher, valider via clavier ou terminer l’édition fait un seul pas, Échap annule un brouillon. Les anciennes valeurs sans plage se lisent comme avant. Les composants exemple ne sont que dans les fixtures.

## Vérification
- Tests modèle : face inclinée géoréférencée, vraie distance normale, refus non parallèle/coplanaire et règle absolue contradictoire, non-mutation d’un sibling et relecture du modèle, pas numérique et valeur hors grille.
- Recette Playwright : `apps/web/e2e/planche-ajuster-dynamique.mjs`, fixture synthétique de pose. Intégrer en **p2**, après `planche-variation-loi.mjs`. Garder un appel `node apps/web/e2e/planche-ajuster-dynamique.mjs` pour le collecteur `E2E_DEFAUT`.
