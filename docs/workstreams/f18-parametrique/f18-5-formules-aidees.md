# F18.5 — Formules aidées et graphe

Dans le panneau **Composants dynamiques**, les champs des paramètres et règles proposent une complétion à l’endroit du curseur : paramètres, objets et attributs, fonctions du moteur et paramètres du projet avec `Projet!`. Insérer avec Entrée ou en touchant une proposition ; flèches verticales pour la parcourir. Entrée hors liste ou sortie du champ conserve la validation habituelle. Échap ferme la liste, puis permet d’annuler l’édition non validée. Une proposition ne modifie pas la Planche avant la validation.

Le diagnostic s’affiche sous le champ pendant la frappe. Il utilise la grammaire et les règles existantes, sans évaluer du JavaScript ni modifier le modèle du projet. Les unités, paramètres de projet, noms et balises suivent les règles actuelles. L’édition groupée n’est pas modifiée.

Le graphe lit les références selon la grammaire native puis affiche « source → cible ». Les références entre guillemets ne sont pas prises pour des paramètres, sauf l’argument de nom des fonctions OPTIONINDEX et OPTIONLABEL. Une composante circulaire est signalée avant les liens ; les objets absents, ambigus ou attributs inconnus ne sont jamais substitués. La réorganisation des colonnes et le retour à la ligne permettent la lecture sur écran étroit.

Recette **p2** : ajouter `planche-formules-aidees.mjs` après `planche-ajuster-dynamique.mjs`. L’entrée `node apps/web/e2e/planche-formules-aidees.mjs` est reprise par E2E_DEFAUT. Le témoin est la fixture synthétique F18.4 enrichie dans la recette, pas une nouvelle géométrie livrée avec l’application.
