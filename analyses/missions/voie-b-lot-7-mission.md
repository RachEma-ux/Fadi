# Voie B · B7 / CE-07 · Pilote P.118

**Statut** — Fiche pour visa du coordinateur. Charge **L**, phase **P3**. Constat établi sur `main@849aeda5e189fc455dd88b5fb46db61e67c6abb6`. Responsable de l'implémentation à désigner par Claude dans [#692](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7473755523).

Le [plan exhaustif V1, §3, §7 et §8](../concepts/Fadi-Plan-Implementation-Exhaustif-V1.md#3-voie-b--compute-engine) prévoit une analyse ou un import lourd sur P.118, après B2 à B6. B7 doit prouver la réactivité de l'interface et mesurer les gains sur un cas comparable. La fiche propose une seule analyse pour le pilote.

## Candidat à faire viser

Calculer les **statistiques d'altitude du MNT sur la parcelle P.118** à partir d'une zone enregistrée et d'une version du terrain explicitement choisie. Reprendre le parcours GeoData **Terrain** et le calcul serveur existants. La comparaison porte sur la chaîne actuelle puis sur le raccord aux primitives serveur et aux artefacts approuvés des lots B5 et B6. L'analyse ne change ni le calcul numérique ni la géométrie fournie. Les gestes de navigation et de sélection restent disponibles pendant le travail de fond.

Le parcours cible va de la sélection de la révision de zone à la demande API, au calcul serveur, au résultat versionné relu en base, puis à l'affichage avec provenance et couverture valide. Le serveur doit vérifier les droits à la demande, à l'exécution et à la restitution. Une modification de source, de révision ou de droits empêche l'affichage d'un résultat devenu périmé ou inaccessible.

Une mesure initiale devra établir que ce cas sollicite réellement le chemin coûteux sur le corpus autorisé. Si P.118 est trop petit pour montrer un gain avec une résolution qualifiée, le résultat sera déclaré non concluant. Tout autre candidat P.118 revient au coordinateur. Le pilote ne lance ni extension B8, ni étude multithématique, ni publication.

## Dépendances et sources à qualifier

| Préalable | État de la preuve et action à fermer |
| --- | --- |
| B2 et B3 | Fusionnés dans [#756](https://github.com/RachEma-ux/Fadi/pull/756) sur la base observée. Le pilote B3 de réduction de maillage documente le protocole côté navigateur. L'analyse terrain reste sur le plan serveur de l'[ADR-COMPUTE-01](../../docs/continuity/decisions/ADR-COMPUTE-01.md). |
| B4 | Faire pointer le visa vers la preuve d'acceptation des noyaux et du cycle de vie. B7 n'en redistribue pas les tâches. |
| B5 | Vérifier le résultat du lot sur les files durables. [#753](https://github.com/RachEma-ux/Fadi/pull/753) traite les exports terrain, en revue au relevé. Le visa doit confirmer que le raccord de l'analyse à la file existante entre dans le contrat retenu. |
| B6 | Exiger la décision sur l'identité des artefacts, les portées, la restauration, la purge et les preuves correspondantes avant de réutiliser un résultat persisté. |
| B0d et B0e | B0d doit fournir les conditions de référence et les traces comparables. Les [essais B0e sur serveur local](../../docs/workstreams/moteur-3d/ce-00/B0E-SERVEUR-LOCAL.md) sont explicitement non qualifiants. Obtenir la qualification serveur prévue avant toute recette ou revendication de gain sur la préproduction. |
| P.118 | Le §8 exige la vérification de la parcelle, du relief, des modèles architectural et structurel et des droits. Le pilote ne consomme que la parcelle et le relief. Recenser les modèles dans la qualification P.118, sans les ajouter comme entrées de ce calcul. |

- **Parcelle** — [Source versionnée](../../apps/api/src/data/examples/p118-parcel.json) et [audit du contour 8.0](../../docs/workstreams/moteur-3d/AUDIT-8-0.md). Les quatre bornes S01 et leur ordre y sont tracés, la transformation est documentée comme hypothèse. Rejouer le contour à partir de la source autorisée et consigner la révision GeoData. Conserver le repère et la notice de transformation. N'insérer aucune coordonnée dans le client, une recette versionnée ou un commentaire de suivi.
- **Relief** — Choisir dans le catalogue GeoData une version publiée du MNT dont la couverture recoupe le polygone. Attester le droit de calcul, le droit de présentation dans le contexte privé, la licence, le CRS horizontal, la référence verticale, la version ou l'empreinte du raster, la résolution, l'unité, la qualité et le traitement du NoData. Le contour seul ne prouve ni la présence ni le droit d'usage d'un MNT. Le choix et ses preuves restent en attente de visa.
- **Données de recette** — Conserver les entrées P.118 et les traces qui en révèlent la géométrie dans l'espace privé autorisé. Un jeu synthétique étiqueté peut prouver annulation, concurrence, trous, couverture ou NoData. Le résultat synthétique figure dans une série distincte et ne valide pas le gain P.118.

## Fichiers à examiner et livrables après visa

| Point d'entrée déjà vérifié | Travail borné proposé |
| --- | --- |
| [Écran Terrain](../../apps/web/src/modules/geodata/panneaux/Terrain.tsx) et [client GeoData](../../apps/web/src/modules/geodata/client.ts) | Reprendre la sélection de zone et la méthode `terrainStatistiques`. Consommer les états de tâche et vérifier la révision avant affichage, en réutilisant les états et composants disponibles. Toute nouvelle lecture suit la garde d'indépendance de l'hôte. |
| [Route Terrain](../../apps/api/src/routes/geodata/terrain.ts) et [service serveur](../../apps/api/src/lib/geodata/terrain/services.ts) | La route `POST /terrain/statistiques` calcule à partir d'un polygone fourni et d'un `versionId` facultatif. Elle renvoie le résultat sans le conserver et sans résoudre une zone stockée. Préserver les contrôles de la source publiée et la lecture raster bornée. Faire viser la résolution de la zone et de sa révision côté serveur, le contrôle de la portée et des droits, puis la persistance selon le contrat B6. |
| [Traitements en base](../../apps/api/src/db/geodata-terrain.ts), [orchestration terrain](../../apps/api/src/lib/geodata/terrain/traitement.ts) et [stockage terrain](../../apps/api/src/lib/geodata/terrain/stockage.ts) | Faire viser le mécanisme d'exécution durable pour l'analyse. La file #753 est celle des exports et sa réutilisation pour une analyse demande une décision. L'hôte engage le résultat. Toute migration éventuelle fera l'objet d'un visa distinct après vérification des contrats existants. |
| [Tests API terrain](../../apps/api/src/routes/geodata-terrain-services.test.ts), [recette terrain](../../apps/web/e2e/geodata-terrain.mjs) et [recette contour](../../apps/web/e2e/geodata-diagramme-p118.mjs) | Étendre les contrôles existants si possible et préparer un protocole de mesure reproductible avec traces expurgées. La recette terrain utilise des réponses simulées. La recette contour prouve l'ouverture du plan avec la source S01, sans mesurer cette analyse. |

## Protocole comparatif et critères d'acceptation

1. Figer les deux SHA, la zone enregistrée et sa révision, la version et les droits du MNT, le jeu d'entrée, le mode de traitement, le navigateur, le matériel, le profil réseau, l'état de cache et la concurrence. Exécuter les mêmes scénarios à froid et à chaud, après un échauffement documenté, avec des répétitions comparables. Définir le nombre d'essais et les critères avec Claude avant toute conclusion.
2. Chronométrer côté interface le geste jusqu'au prochain retour visible, la latence des gestes témoins pendant le calcul et le délai jusqu'au résultat. Relever tâches longues, cadence des images pendant le geste, mémoire accessible sur le navigateur et erreurs. Identifier séparément appareil réel et émulation. Une mesure indisponible reste signalée comme telle.
3. Instrumenter côté serveur l'attente en file, l'exécution, la relecture d'un artefact frais ou réutilisé, les octets lus et la mémoire quand ces mesures sont exposées. Conserver les échantillons bruts et résumer notamment la médiane et le p95 avec le nombre d'essais pour chaque scénario. Présenter les écarts avant/après, leur variabilité et les cas non concluants. N'annoncer ni gain ni seuil non étayé.
4. Vérifier la parité du calcul à révision et paramètres identiques. Contrôler les effectifs, la couverture et la provenance. Comparer les mesures flottantes à l'aide d'une tolérance explicite issue de la source ou du contrat visé. Conserver la distinction entre zéro et NoData.
5. Tester la chaîne de bout en bout sur une cible jetable et autorisée : demande privée, état visible pendant le calcul, navigation et sélection utilisables, engagement et relecture du résultat depuis la base, affichage de la version et de la couverture. Couvrir aussi l'annulation, le résultat tardif après changement de révision, la concurrence, la récupération conforme à B5/B6, le refus de droit et le manque de couverture.
6. Rejouer le cycle local de la mission sur la branche de réalisation. Les essais API sur base passent en CI sous DB-3. Toute évolution de `ci.yml` suit la file des fichiers chauds et préserve la correspondance avec `E2E_DEFAUT` selon la règle de veille. Attacher les commandes, les sorties et les SHA au rapport. Aucun parcours P.118 privé ne rejoint la CI publique.

**Visa demandé** — confirmer l'analyse d'altitude retenue, la source MNT et les droits, la disponibilité des preuves B2–B6, les seuils d'observation issus de B0d et la recette autorisée. La présente fiche ne valide ni l'accès aux données ni un résultat de performance.
