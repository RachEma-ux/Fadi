# F18.6a — Schémas paramétriques : modèle et compilation

Le format `version: 1` conserve l’identifiant, le nom et la liste des cinq types de nœuds : Paramètre (nombre), Lecture (paramètre existant du projet), Calcul (opérations numériques figurant dans le compilateur, angles en radians), Série (nombre entier, début et pas) et Géométrie (boîte ou segment natif). Une orientation ou un résultat absent ne reçoit pas de valeur de substitution. Les calculs travaillent sur des scalaires ou sur des séries de même longueur, et la géométrie répète les scalaires si nécessaire. Le schéma ne stocke ni script JavaScript libre, ni chemin, ni image.

`validerSchema` vérifie forme, références, types et cycles. `compilerSchema` produit un texte lisible et déterministe. Les limites de schémas, de nœuds, de séries, d’opérations et de script s’appliquent avant que le résultat soit posé. Les codes de refus sont stables et destinés au futur appelant ; aucune interface ni nouvelle permission dans ce lot.

`lancerSchemaParametrique` utilise le Worker Scripts existant, avec une copie de travail isolée. Après une exécution réussie, il propose un seul modèle à appliquer en un pas. Une relance garde le même groupe et son déplacement éventuel, remplace seulement son contenu, refuse un groupe verrouillé ou partagé et ne pose jamais un résultat calculé sur un modèle devenu périmé. Annulation, erreur ou refus laissent la Planche intacte. L’enregistrement et le rejeu de delta supportent le champ facultatif et les anciennes Planches. Les noms et dimensions des quatre exemples sont des données de recette uniquement.

## Recette

`node apps/web/e2e/planche-schema-parametrique.mjs` exécute le vrai code du Worker Scripts dans un fil Node : quatre graphes, deux relances par graphe, réouverture, delta, préservation de la géométrie étrangère, refus de cycle, annulation et résultat périmé. Ce contrôle ne simule pas une interface et ne vaut pas essai Chromium.

Dans la tranche `p2`, proposer la même commande après `planche-formules-aidees.mjs`, ainsi que dans `E2E_DEFAUT`. Le patch n’édite pas la CI.
