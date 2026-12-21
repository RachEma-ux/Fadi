# Studio 06 · Matrice d'acceptation ECO-A01 à ECO-A22 (ECO-L09)

**21 décembre 2026.** Référence : [concept 06](../Fadi-Concept-Analyse-Economique.md) §13, [plan 06](Fadi-06-Plan-Implementation.md). Pile `claude/project-thread-3as8t1`.

Cette matrice relie chaque critère à sa preuve et à son état. Elle ne déclare aucun critère accepté : l'acceptation appartient au maître d'ouvrage.

Les états possibles :
- **Vérifié** : la preuve a tourné. Les tests de modèle et d'interface et les recettes ont tourné en local. Les tests de routes DB-3 tournent en CI, qui fait foi.
- **Modèle seul** : le modèle est testé, mais l'interface n'y donne pas accès, par décision.
- **En attente** : le lot qui porte l'interface n'est pas encore sur la pile.

Les recettes citées sont dans `apps/web/e2e/`. Les tests de modèle sont dans `packages/domain-model/src/`, et les tests de l'interface dans `apps/web/src/modules/studio/etudes/economie/`.

| Critère | Épreuve | Preuve | État |
|---|---|---|---|
| ECO-A01 | Ouvrir 06 sans site ni projet | `studio06-transversale.mjs` (autonomie : aucun appel projet, site ni planche ; étude autonome réenregistrée) ; `studio06-cadrer.mjs` | Vérifié |
| ECO-A02 | Importer un métré sans session 04 | `studio06-metres.test.ts` ; l'API refuse tout lien de métré (422 `metre_origin_not_connected`, `analyse-economique-etudes.test.ts`) | Modèle seul : raccordement K2 réservé au maître d'ouvrage, quantités ressaisies |
| ECO-A03 | Enregistrer puis rouvrir | `studio06-transversale.mjs` (reprise après rechargement, document réenregistré identique) ; `studio06-cadrer.mjs` ; `analyse-economique-etudes.test.ts` (DB-3) | Vérifié |
| ECO-A04 | Prix absent, nul, non applicable | `studio06-etude.test.ts` | Vérifié |
| ECO-A05 | Unités incompatibles | `studio06-etude.test.ts`, `studio06-metres.test.ts` | Vérifié |
| ECO-A06 | Prestation déjà incluse | `studio06-etude.test.ts` (couverture « inclus dans », « remplacé par », renvoi circulaire refusé) | Vérifié |
| ECO-A07 | Modifier un prix | `estimation.test.ts` (révision du scénario, `changementPoste`) ; `studio06-metres.test.ts` (`modifierPrixUnitaire`, quantité inchangée) ; `studio06-cadrer.mjs` (révision affichée dans l'origine du montant) | Vérifié |
| ECO-A08 | Recevoir un nouveau métré | `studio06-metres.test.ts` (actualisation proposée, adoption explicite) | Modèle seul : raccordement K2 réservé au maître d'ouvrage |
| ECO-A09 | Devises ou taxes différentes | `studio06-etude.test.ts`, `comparaison.test.ts` | Vérifié |
| ECO-A10 | Agréger des pourcentages | `studio06-diagnostic.test.ts`, `diagnostic.test.ts` | Vérifié |
| ECO-A11 | Territoires ou périodes incompatibles | `studio06-diagnostic.test.ts` ; `studio06-cadrer.mjs` (agrégation refusée, transformation déclarée) | Vérifié |
| ECO-A12 | Demande déduite d'une population | `studio06-diagnostic.test.ts` ; `studio06-cadrer.mjs` (étapes nommées, étape sans taux) | Vérifié |
| ECO-A13 | Changer couleur, colonnes ou caméra | `studio06-transversale.mjs` : onglets, scénario et largeur changés sans écriture ni changement du résultat. Studio 06 n'a pas de vue 3D, donc pas de caméra à éprouver | Vérifié (sans vue 3D) |
| ECO-A14 | Un ancien calcul termine après un nouveau | `studio06-etude.test.ts` (`peutEngagerResultat`) ; `studio06-transversale.mjs` (deux onglets : 409, rien d'écrasé) ; `analyse-economique-etudes.test.ts` (DB-3, révision attendue) | Vérifié |
| ECO-A15 | Réexécuter les mêmes entrées | `studio06-etude.test.ts` (clé de calcul canonique) ; `studio06-transversale.mjs` (résultat identique après reprise) | Vérifié |
| ECO-A16 | Origine d'un montant | `estimation.test.ts` ; `studio06-cadrer.mjs` (colonne et détail de l'origine) ; `studio06-metres.test.ts` (`origineMontant`) | Vérifié |
| ECO-A17 | Révoquer une source privée | `studio06-transversale.mjs` (version retirée : relue indisponible, 422, retrait puis révision ; API Studio 06 hors cache du service worker) ; `analyse-economique-etudes.test.ts` (DB-3) | Vérifié pour l'étude. Publications : preuves écrites, à confirmer par la CI (ni le DB-3 ni la recette n'ont tourné en local) : `analyse-economique-publications.test.ts` (DB-3, source au calcul refusé puis version retirée : 422 à la publication, détail toujours lisible avec le motif relu, liste inchangée, 404 pour un autre compte) ; `studio06-publier.mjs` (bloc « Sources de la publication » de Publier : droits relus, alerte de la source retirée, aucun Retirer) |
| ECO-A18 | Publier puis modifier | `studio06-publication.test.ts` ; `analyse-economique-publications.test.ts` (DB-3, « garde la publication historique quand l'étude change ») ; `studio06-transversale.mjs` (volet « publier puis modifier » : publication de la révision 5, révision 6 enregistrée, publication 1 toujours en révision 5 signalée « Révision postérieure » avec le scénario modifié, nouvelle publication 2 distincte en révision 6, aucune publication réécrite) | Vérifié |
| ECO-A19 | Dossier 04 puis Parcours | `studio06-publication.test.ts` ; `studio06-publier.mjs` (transmission proposée par la seule référence de la publication figée et la conclusion jointe : corps `requestId` et `conclusion`, sans montant ni limite ressaisis ; l'administration voit la référence et la même empreinte) ; `analyse-economique-transmissions.test.ts` (DB-3 : décision K5 approuvée, le Portfolio du projet reçoit la référence et l'empreinte de la publication, une version du Portfolio s'enregistre avec cet élément tel que servi, empreinte altérée refusée, refus après retrait) | Vérifié : le « dossier 04 » est ici la publication figée de Studio 06, reçue par le Parcours (Portfolio) sans ressaisie ni recalcul |
| ECO-A20 | Fourchette et simulation probabiliste | `comparaison.test.ts`, `studio06-cadrer.mjs` (plage exploratoire « pas une probabilité ») | Vérifié pour les plages. Aucune simulation probabiliste n'est dans le périmètre livré |
| ECO-A21 | Changer un calendrier de paiement | `studio06-flux.test.ts`, `flux.test.ts` ; `studio06-cadrer.mjs` | Vérifié |
| ECO-A22 | Poste incomplet | `studio06-etude.test.ts` ; `studio06-transversale.mjs` et `studio06-cadrer.mjs` (total partiel, couverture n / m) | Vérifié |
