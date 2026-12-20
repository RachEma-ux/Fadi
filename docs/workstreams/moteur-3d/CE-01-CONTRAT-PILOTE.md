# Lots 01–02 · contrat CE-01 du pilote de diagramme

**Décision proposée** pour #682, à intégrer sous la supervision de Claude. Base auditée : `ef6cd648eeac777d41f830d4535f7cb47bf6a11e`. [Mandat Dot](MISSION-DOT-FADI.md), [décisions des deux moteurs](3D-ENGINE-ET-COMPUTE-ENGINE.md), [spécification GDE](GEOSPATIAL-DIAGRAM-ENGINE.md), ADR-MOTEUR3D-01.

## Lot 01 · frontières

GeoData demeure la source des zones, compositions, versions, politiques d'usage et attributions. Les hôtes réutilisent `@parcours/geodata-model` ; le noyau 3D prend des primitives déjà résolues, jamais un client réseau ni une dépendance vers GeoData/Studio/Atelier/Planche. Les types de tâche et d'engagement de l'ordonnanceur Studio restent dans l'hôte : même classe et même remplacement interactif, sans leur donner valeur d'identité du résultat durable. Aucun nouveau moteur, client ou stockage.

## Lot 02 · contrat effectivement exercé

- `geospatial-diagram-reference/1` est **l'entrée du pilote CE**, pas un format publié concurrent de la définition de présentation GDE. Elle référence une zone/révision et une composition/révision, plus une méthode/version. `geospatial-zone-plan/1` reste inchangé ; son lecteur valide le repère de la zone. La composition conserve `geodata-composition/1`.
- L'adaptateur reçoit du contexte authentifié une portée GéoData et une cloison d'accès, jamais d'une définition sauvegardée. Il atteste méthode/version, résout la carte et la zone exactes, puis chaque version de couche visible. Il normalise les droits avec `lireDroits` et vérifie l'usage natif, distinct pour consultation, calcul et export. Licence et attribution accompagnent les références résolues; la définition ne fournit aucun droit. Un fond configuré est une décision de présentation ; son droit d'export doit être vérifié par l'hôte avant tout export réel.
- La réponse de consultation ne retourne pas les références masquées et n'émet pas de clé de calcul. Les raisons retournées au module utilisateur ne doivent jamais divulguer le contenu de ressources non autorisées. Une copie de référence, même valide, ne vaut ni jeton d'accès ni autorisation future.
- Pas de prétendue relecture historique. Si une route ne peut fournir que la révision courante, un écart donne « indisponible », sans substituer la plus récente. Le résultat d'analyse persisté pourra apporter **sa propre** géométrie figée, pas constituer un historique générique de zones.
- Pour le pilote seulement, la méthode traite les géométries entières des calques visibles. Il n'existe pas de filtre analytique dans cette méthode. La clé de calcul dépend du repère, de la révision de zone, des versions de couches, de la méthode et de la cloison. Réordonner la carte, changer une couleur, une caméra, un filtre d'affichage ou l'opacité ne change pas la clé si ce jeu de couches est identique ; masquer un calque modifie les sources. La révision de composition est toujours conservée dans la provenance, même lorsque le calcul peut être réemployé.
- L'engagement ou l'export effectif devra revalider les droits et les références sous le contrôle de l'hôte. Cette tranche ne remplace ni l'invalidation de l'ordonnanceur, ni l'application des conditions d'export, ni les limites P.118.

Tests : lecture canonique, aucune résolution sans autorisation, retrait d'accès pendant la résolution, absence de repli sur une version courante, sélection visible, droit inconnu/refusé, provenance/clé et séparation consultation-calcul-export. Le premier gabarit natif de contour reste couvert par la suite existante.
