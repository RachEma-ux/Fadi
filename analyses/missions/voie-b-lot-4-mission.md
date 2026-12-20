# Voie B · B4 / CE-04 · Worker commun OCCT navigateur

Branche `codex/voie-b-lot-4`, base `main@b1c093759feb1aeddfd07e458f213e3c65e13143`. Première tranche visée de la mutualisation OCCT Atelier/Studio. Le plan V1 place B4 après B2. B2/B3 sont fusionnés par #756, C05 et Manifold par #770, et le jalon des exports B5 par #753. La tranche du client commun est à cadrer après les preuves de compatibilité des Workers. [Plan V1, §3](../concepts/Fadi-Plan-Implementation-Exhaustif-V1.md#3-voie-b--compute-engine) · [Plan B4](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7875468963) · [Visa B4](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7875592251)

## Tranche et fichiers

| Périmètre | Travail |
| --- | --- |
| `apps/web/src/lib/calcul/` | Extraire l’initialisation à la demande et l’exécution communes d’OCCT dans le Worker. Un noyau par Worker actif, avec nouvelle tentative d’initialisation après un échec de chargement. Appliquer les frontières de l’ADR Compute. |
| `apps/web/src/modules/atelier/nouveau/exact/exact.worker.ts` | Conserver le point d’entrée, le format des réponses et le message STEP avec pose. Les délais, la relance bornée et l’URL de remplacement restent portés par le client existant. |
| `apps/web/src/modules/studio/exact/noyau-exact.worker.ts` | Conserver le point d’entrée, l’enveloppe de réponse et le suivi EX-062. Le client Studio conserve le réarmement explicite, l’annulation et le traitement des résultats périmés. |
| Tests et continuité | Ajouter un témoin du dispatch STEP Atelier et caractériser les deux adaptateurs. Consigner les preuves dans le suivi moteur-3d. |

Le WASM distribué, son chargement après entrée dans l’outil, l’URL de remplacement et la notice LGPL restent ceux de D-177. Les familles Manifold, l’API Studio et les imports STEP serveur conservent leur périmètre actuel. Cette tranche navigateur utilise les modèles et valeurs existants. Les durées et gains absents restent non évalués. [ADR Compute](../../docs/continuity/decisions/ADR-COMPUTE-01.md) · [D-177](../../docs/atelier/decisions.md)

## Validation

- Vérifier chargement concurrent initial, reprise après échec de chargement, opération exacte et export STEP avec pose. Vérifier la réponse historique Atelier et la télémétrie Studio, y compris le cas Resource Timing indisponible.
- Rejouer `moteur-exact.test.ts`, `client-exact.test.ts`, `ac006-echec-occt.test.ts`, `specification-redemarrage.test.ts`, `licence-occt.test.ts` et les tests du découpage des morceaux. Les recettes `p2-noyau-exact.mjs` et `studio-exact.mjs` vérifient les parcours existants. Leur export STEP par l’API est distinct du témoin du message STEP du Worker Atelier.
- Vérifier les frontières, le build et le typecheck, les suites locales, la distribution distincte du WASM et la notice via `controle-licence-occt.mjs`, puis la fusion d’essai contre main. Les suites avec base attestée sont réservées à DB-3 en CI. La remise du patch comporte le verdict des contrôles. Point à 23 h 40 et patch à 00 h 40, heure de Zurich. [Échéances et visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7875592251)

## Contrôles de la tranche

Les preuves d’exécution portent sur le commit de code `660412f2f7a45c914247b6d4b8ba7af2a89602f4`, dans un worktree issu de `main@b1c09375`.

| Contrôle | Verdict |
| --- | --- |
| Frontières, build Web/API, typecheck | Verts. La fusion d’essai avec `origin/main@f9320e12` et la vérification de continuité ont réussi. L’écart sur main entre les deux références concerne le workflow de matrice. |
| Tests ciblés OCCT et chargement | 74 réussis dans 13 fichiers avant la construction du WASM. Le test de l’artefact distribué a ensuite été exercé avec les autres tests de licence. La reprise de la suite de licence compte 5/5. |
| Distribution D-177 / TR-EX-096 | Contrôle autonome vert, 15/15. Un seul `occt-wasm` 5.6.1, SHA-256 `8ef471045ff9ce681a425462ab0e0c036423a105bc5ffceca49f2a0368263d68`, identique au paquet, hors bundle initial et précache. Notice et texte LGPL servis. Une invocation redondante a affiché les 15 succès puis a été interrompue car le processus ne rendait pas la main. |
| Recettes exactes sur le build du commit | `p2-noyau-exact.mjs` 14/14 et `studio-exact.mjs` 27/27, chacun avec code 0. Exécution séquentielle sur une application de boucle locale et PostgreSQL/PostGIS jetable. |
| Paquets purs/Web et garde locale | 7 684 réussis, 9 échecs liés aux délais et 3 cas que le dépôt ignore déjà. Garde sans base 253/253. |
| Tests API avec base attestée | Réservés à DB-3 dans la CI. Le cycle global reste ouvert. |

### Rejeu des neuf échecs sur la base de départ

Le checkout témoin est détaché sur `main@b1c093759feb1aeddfd07e458f213e3c65e13143`, avec le même verrou npm et sans compilation, recette ni autre suite concurrente. Les neuf cas ont été rejoués un par un avec les délais du dépôt, puis dans la même suite pure/Web que la branche. Les fichiers des neuf tests sont inchangés sur la branche B4.

| Fichier | Test en échec sur la branche | Rejeu ciblé sur main | Suite pure/Web sur main |
| --- | --- | --- | --- |
| `packages/atelier-model/src/studio/courbes.test.ts` | Studio — courbes : corrections de revue (#195) > budget d'écriture des extrusions de polylignes fermées : refus au-delà, révision existante lisible | Réussi | Échec reproduit |
| `packages/planche-model/src/effiler-loft-l22.test.ts` | L22 — revue de #135 : estimation comptée une fois, capuchons du loft > effilement tordu : 4 sommets × 125 tronçons = 1 008 triangles avec capuchons — accepté au plafond 1 008, refusé à 1 007 | Réussi | Échec reproduit |
| `packages/planche-model/src/revolution-l10d.test.ts` | R-01 — rectangle décalé de l'axe, +360° (EX-RV-01, 02) > toutes les parois sont posées, quels que soient le décalage et la résolution (ordonnées au bruit flottant près) | Réussi | Échec reproduit |
| `packages/sandbox-planche-model/src/echanges-menu.test.ts` | menu de la Planche — insertion > cas 4, étape 7a : construction quasi linéaire, hors du modèle, progression par paquets, puis pose | Réussi | Réussi dans la suite |
| `packages/sandbox-planche-model/src/inflate.test.ts` | Décompression deflate (FlateDecode) > zlib et deflate brut, blocs stockés, fixes et dynamiques, répétitions longues ; flux malformé refusé | Échec reproduit | Échec reproduit |
| `packages/sandbox-planche-model/src/revolution-l10d.test.ts` | R-01 — rectangle décalé de l'axe, +360° (EX-RV-01, 02) > toutes les parois sont posées, quels que soient le décalage et la résolution (ordonnées au bruit flottant près) | Réussi | Échec reproduit |
| `packages/geodata-model/src/colorgram/colorgram-proprietes.test.ts` | Colorgram — propriétés > invariants tenus sur 12 séquences aléatoires de 80 opérations, et rejeu déterministe | Réussi | Échec reproduit |
| `apps/web/src/modules/sandbox/planche/hote-extensions.test.ts` | fichiers en flux et délai (protocole 1.1) > le temps que la Planche passe à servir une demande ne compte pas dans le délai de la commande | Réussi | Réussi dans la suite |
| `apps/web/src/modules/studio/planche2d/accrochage-departage.preuves-c.test.ts` | départage identique quel que soit l'ordre de l'index (EX-053) > toutes les permutations d'insertion dans l'index incrémental : mêmes candidats, même ordre, même retenu que l'oracle linéaire | Réussi | Échec reproduit |

Le rejeu ciblé a reproduit le timeout du test de décompression et les huit autres cas ont réussi. La suite de base a reproduit **sept des neuf échecs** de la branche. Elle totalise 7 673 réussis, 14 échecs et 4 cas ignorés par ses conditions existantes. La licence sur artefact fait partie des cas conditionnés au build absent du témoin. Les deux cas restants de la branche ont réussi dans les deux formes de rejeu de ce témoin. Le cycle global reste ouvert.

Un second passage des suites Sandbox et Web sur la même base a donné Sandbox, 2766 réussis, 2 échecs et 1 ignorés, puis Web, 2124 réussis, 3 échecs et 2 ignorés. Le cas de progression du menu d’insertion a réussi. Le cas de délai du protocole 1.1 de la Planche a réussi. Deux des neuf échecs de la branche restent sans reproduction sur la base.

La fusion d’essai de livraison avec `origin/main@df56a1d161069320d51f6e90efa7c9fe13ffbdeb` a également réussi.
