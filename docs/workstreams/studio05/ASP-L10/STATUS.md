# ASP-L10 — état

Les familles 12 et 13 croisent la zone d’étude retenue et sa révision avec la géométrie de référence d’une couche documentaire GeoData qualifiée. La lecture serveur exige les droits actuels de consultation et de calcul. Les zones des autres comptes, les versions retirées, provisoires ou synthétiques sont inéligibles. Un contact de bord ne compte pas comme un recouvrement surfacique.

L’adaptateur lit seulement les attributs exposés par la couche importée. Le profil documentaire utilise `studio05_nature` (`eau`, `risque`, `clause`), `document`, `repere_document`, `constat`, `juridiction`, `debut_validite`, et éventuellement `fin_validite` (dates civiles inclusives). Une observation d’eau ou de risque exige `scenario_source`. La contrainte dure provient exclusivement d’un booléen `non_compensable` explicite. Une absence d’information, de document applicable ou de géométrie ne produit aucun score favorable. La lecture porte sur une seule couche sélectionnée et ne statue pas sur la conformité juridique. Les méthodes de simulation hydrologique restent indisponibles.

12 tests Vitest passent sur la qualification documentaire. Le SQL produit a été exécuté sur PostgreSQL 16.9 / PostGIS 3.5.2 dans un conteneur jetable hors réseau. Il contrôle le périmètre, les bords, le filtrage d’attributs, le changement de révision, un autre compte et la révocation du droit de calcul. Les champs et les extraits des tests sont synthétiques.

La présence d’un document exploitable en préproduction et sa qualification par son responsable restent à vérifier.

Chromium 156 a vérifié sur le shell réel la sélection d’une zone révision 7, la lecture d’une clause dure, l’absence de constat dans l’autre famille, puis le refus après changement de date. Le serveur HTTP du scénario est simulé.
