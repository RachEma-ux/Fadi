# ASP-L09 · QA-18

La famille Champs environnementaux lit les versions qualifiées du service GeoData existant. La projection de contexte expose grille, repère, méthode, rapport qualité, sources et période. Chaque lecture au point repasse par le serveur avec la révision choisie. Les coordonnées et le pas maximal de lecture sont exprimés dans le repère source.

Le niveau de preuve gouverne les valeurs et le parcours temporel. Les contrôles de couverture, de période et de résolution restent indépendants. Le lecteur réclame un pas maximal explicite avant de montrer une valeur. Le résultat distingue une cellule absente et un zéro. L'incertitude renvoie au rapport qualité identifié par la source car le contrat courant ne fournit aucune incertitude numérique.

26 tests des trois suites de modèle passent, ainsi que le contrôle de types du paquet. Chromium 156.0.8078.79 a exercé le composant React avec HTTP simulé aux quatre niveaux, incluant une résolution refusée, un point hors couverture et une cellule NoData. Les assertions ajoutées à la suite API PostgreSQL pour la projection E0 et le retrait d’une source seront exécutées en CI attestée DB-3. Aucune donnée environnementale privée ou réelle utilisée.
