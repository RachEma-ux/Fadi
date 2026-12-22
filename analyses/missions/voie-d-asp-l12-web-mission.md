# Voie D · ASP-L12/J4 · Raccord Web

Le [plan général, Voie D et S01](https://github.com/RachEma-ux/Fadi/blob/4f3aadab/analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md#L122-L139) et le [plan Studio 05, Comparer](https://github.com/RachEma-ux/Fadi/blob/4f3aadab/Studio/05%20Analyse%20de%20sites%20de%20projets/Fadi-05-Plan-Implementation.md#L271-L279) fixent le périmètre. [Maquette visée](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7913092646) · [Arbitrage sur les définitions](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7914774844)

La branche locale part de `main@4f3aadab` avec le fragment serveur `490217f4` rejoué à l’identique. La [contre-revue de F2](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7914701038) est favorable. Le raccord consomme les opérations de révision d’étude ASP-L03, le contexte L04 et la projection L12. L11 et les producteurs ASP-L05 et L07 à L11 gardent leurs propres dépendances.

## Raccord

- Remplacer le prototype « Comparer » par la structure visée. Les titres viennent de la projection attestée. Les critères et les variantes indisponibles sont signalés avec leur motif. La matrice montre les preuves autorisées et la sensibilité uniquement lorsque la lecture de la révision les porte.
- Relire le couple exact étude/révision quand Comparer s’ouvre avec une révision liée. Annuler une lecture devenue obsolète. Une réponse occultée ou indisponible retire les titres, les valeurs et les scores précédemment affichés. La lecture historique reste épinglée et l’export utilise le parcours d’export de la révision.
- Le brouillon /1 ou /2 conserve ses poids et contraintes historiques pour sa compatibilité. Ils ne participent pas à une déclaration ASP-L12. Une configuration historique importée ou réutilisée ne transmet pas les champs réservés au scellement.
- Cette tranche n’a aucune source de définitions désignée. La saisie attend une définition qualifiée, conformément à l’arbitrage. Les écritures d’étude conservent leur format et le serveur garde l’intention de comparaison lors d’un PUT hérité.
- Les détails de la base commune et des contraintes restent des éléments natifs, avec chevron Tabler et marqueur du navigateur masqué. FR/EN, 1280 et 390 px. À 390 px, la matrice défile dans sa propre zone et demeure accessible au clavier.

## Vérifications

- Décodeur du client et raccord de la révision exacte, contrôle d’indépendance Studio 05.
- Recette Chromium Studio 05 sur l’état vide, l’absence des valeurs de prototype, la présentation des preuves et titres attestés par une réponse synthétique, la révocation, la lecture historique et le clavier.
- Build, contrôle des types, suite locale, fusion à blanc avec `main` et continuité. La preuve PostgreSQL réelle relève de DB-3 en CI.
