# Voie D · ASP-L12/J4 · Contrat, méthode et serveur

Le [plan général, Voie D et S01](https://github.com/RachEma-ux/Fadi/blob/1f721425/analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md#L122-L139) et le [plan Studio 05, Comparer et porte J4](https://github.com/RachEma-ux/Fadi/blob/1f721425/Studio/05%20Analyse%20de%20sites%20de%20projets/Fadi-05-Plan-Implementation.md#L271-L279) fixent le périmètre de la comparaison. Le [plan visé](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7911694809) et le [visa de la maquette](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7913092646) autorisent ici le fragment contrat, méthode et serveur. Le raccord Web suit sa contre-revue.

## Périmètre et dépendances

- Utiliser des références de définitions et de scénarios révisionnés. Les critères viennent d’une définition déclarée. Les titres des variantes sont résolus depuis leurs définitions vérifiées.
- Comparer des preuves qualifiées sur la même base, en appliquant les contraintes dures avant le score. Conserver la valeur brute et le motif des résultats indisponibles. Les repères et poids sont des déclarations, y compris l’absence distincte d’un zéro.
- Évaluer au maximum deux jeux de poids sur les mêmes preuves. Une égalité reste une égalité, quel que soit l’ordre de présentation. Un veto exclut la variante avant le calcul d’un score.
- Réutiliser la persistance L03 et le contexte L04. Les raccords L05 et L07 à L11 pourront produire des preuves après leur intégration et leur qualification pour cet usage. Sur la base de cette branche, le serveur restitue les états non évalués. Les valeurs chiffrées des tests sont synthétiques.

## Persistance et réponse

L’intention facultative `comparaison` accompagne POST/PUT d’étude. Le serveur valide ses déclarations et références. La preuve produite et sa lecture évaluée sont scellées avec la nouvelle révision dans le JSONB L03 existant. Le format de stockage distingue une révision scellée des clés libres acceptées par les anciens brouillons. Il garde `references` et `cadre` à la racine pour le déclencheur L03 et les lecteurs existants. Aucune migration SQL.

Les GET courant, historique et export projettent la comparaison hors du brouillon. Une preuve devenue inaccessible et le score qui en dépend sont masqués pour l’usage demandé. Un rejeu exact compare son intention et référence la révision déjà écrite sans rappeler le producteur. Un PUT hérité peut conserver l’intention de la révision attendue. Une suppression explicite conserve l’historique.

## Fichiers et validation

- `packages/domain-model/src/studio05-comparaison.ts`, son test et l’export du paquet. Témoins de preuve absente, de zéro explicite, des totaux nuls ou libres, des bases incompatibles, des repères, du veto, de l’égalité, de la bascule et de l’invariance à l’ordre.
- `apps/api/src/lib/studio05-comparaison.ts` et son test. Capture unique, refus d’une preuve hors définition, relecture du sceau et droits courants.
- `apps/api/src/routes/analyse-sites-etudes.ts` et sa recette DB-3 existante. Frontière entre déclaration et preuve, compatibilité /1 et /2, confinement par compte, relecture de versions, conflits, rejeu et absence de réécriture.
- Build, contrôle des types, tests locaux, build API et fusion à blanc avec `main`. La recette PostgreSQL utilise la cible DB-3 en CI. Le fragment ne raccorde aucune interaction Web.
