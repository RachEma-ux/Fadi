# K1 — Contrat GeoData → Atelier / Planche : clôture / closure

**Base / Baseline** : `main@465f026c` (20 décembre 2026). Lot documentaire et de contrôle : aucun changement de produit.

**Plan** (`analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md`, §5, ligne K1) : « Contrat GeoData → Atelier / Planche | Site, terrain, contexte, repères (étend C3 étape 1) | G25 en cohérence | Contrat versionné, test aller-retour | M ».

## Mise à jour du 22 décembre 2026 (K1-R)

K1-M1 et K1-M2 sont levés ; la suite de la fiche décrit l'état du 20 décembre.

| ID | Raccord livré |
|---|---|
| K1-M1 | Producteur unique : `apps/api/src/lib/geodata/terrain/raccord-k1.ts` (`POST /geodata/api/terrain/k1`). Le format est défini une fois, dans `packages/geodata-model/src/contrats.ts`, et repris par le contrat. Une lacune, même d'un rang entier, reste une lacune : ce qui est couvert se charge ; rien de couvert est un refus. |
| K1-M2 | Appelant unique de `preparerTerrainSceneA10` : `apps/web/src/lib/contrats-projet/lecture-k1.ts`. Avant toute pose, `comparaison-k1.ts` compare l'emplacement (1 m), le nord vrai (0,01°), le ±0,00 (0,01 m) et le système vertical du document à ceux du dessin. Un écart est affiché et le relief n'est pas posé ; une valeur non déclarée donne « Non évalué ». |

Limites : l'Atelier ne déclare ni position géographique, ni nord vrai, ni altitude du ±0,00 ; il n'a donc plus de section « Terrain du site » (visa du 22 décembre). La Planche est le seul hôte. La scène 3D de l'Atelier sait toujours poser un relief (`poserRelief`, témoin A10), pour le jour où il déclarera sa position. K1-M3 (sources des points de contrôle) reste ouvert : le positionnement est « non évalué ».

## Verdict

**Contrat, lecteur et reçu de lecture livrés ; document K1 et raccord des hôtes non livrés.** Les deux preuves écrites au plan sont présentes. Le reçu de lecture numérique versionné, attendu de GeoData par la mission A10, est sur `main`. La chaîne réelle n'est pas raccordée : aucun code du produit ne fabrique un document K1, aucun client web ne demande le reçu versionné, et ni l'Atelier ni la Planche ne lisent K1. K1 reste donc ouvert pour son usage.

## Ce qui est sur `main`

| Exigence du plan | Fichier | Preuve (jouée pour ce lot) |
|---|---|---|
| Contrat versionné | `apps/web/src/lib/contrats-projet/contrat-geodata-k1.ts` : format `geodata-vers-atelier-planche/1`, unités déclarées | `contrat-geodata-k1.test.ts`, 4 verts |
| Site, en cohérence avec G25 | même fichier : `site` est l'enveloppe au format `FORMAT_ENVELOPPE_SITE` (`geodata.enveloppe-site/1` une fois G25 fusionné ; `geodata.reference-site/2` sur `main@465f026c`) relue par `lireEnveloppeSite` (`packages/geodata-model/src/contrats.ts`) | `contrats.test.ts`, 5 verts |
| Repères | `repere` : EPSG:4326, axes lon-lat, origine = point d'entrée du site, nord vrai, zéro, système vertical ; conversions C3 dans `adaptateur-k1-terrain.ts` | `adaptateur-k1-terrain.test.ts`, 7 verts |
| Terrain | `terrain` : version, empreinte, MNT ou MNS, profils avec couverture (plafond C3 de 40 000 points) ; tuilage dans `tuilage-k1.ts` | `tuilage-k1.test.ts`, 11 verts |
| Contexte | `contexte` : indices des sources hors terrain, dans l'ordre | `contrat-geodata-k1.test.ts` |
| Test aller-retour | « aller-retour exact avec contexte, trou de couverture et zéro déclaré » | `contrat-geodata-k1.test.ts` |
| Refus | `lireContratK1` : format inconnu, site invalide, repère invalide, terrain invalide, contexte invalide, version inaccessible, vertical différent | `contrat-geodata-k1.test.ts` |

Total joué ici (Vitest, sans base ni navigateur) : 22 tests K1/A10 dans `apps/web`, 5 tests G25 dans `geodata-model`.

## Ce qui manque

| ID | Manque | Constat sur `main@465f026c` |
|---|---|---|
| — | Producteur du reçu (livré) | Désigné : G1 (20 décembre 2026). Livré sur `main` par `a7a23653` « A10, reçu de lecture numérique versionné du terrain » : `POST /geodata/api/terrain/profil` avec `versionId` et `empreinte` (SHA-256 du dérivé altitude) rend `recu` (version imposée, empreinte attestée, refus motivé ; `apps/api/src/lib/geodata/terrain/services.ts`, test `profil-verifie.test.ts`, suite sur base non jouée ici). Consommé par `tuilage-k1.ts` (`lireRecu`). Aucun client web n'envoie encore `versionId` et `empreinte` : `client.ts`, `planche/terrain-geodata.ts` et `studio/analyse-sites/ProfilTerrain.tsx` appellent la route sans eux. |
| K1-M1 | Producteur du document K1 | `FORMAT_K1` n'est écrit que dans des tests et le témoin `apps/web/e2e/a10-terrain-rendu-temoin.ts`. L'aller-retour relit un contrat fait à la main, pas un contrat émis par GeoData. |
| K1-M2 | Raccord des hôtes | `preparerTerrainSceneA10` n'est appelé que par ce témoin. L'Atelier (`AtelierNouveau.tsx`) et la Planche (`Planche.tsx`) reçoivent `terrainSceneSansRecu(...)`, donc « site non renseigné » ou « version numérique non attestée ». |
| K1-M3 | Sources des points de contrôle | `analyses/missions/voie-a-lot-10-mission.md`, « Décisions demandées » : le producteur du reçu est désigné (G1) et livré ; les « sources de référence qui serviront aux points de contrôle » restent à désigner. |

Reste à faire pour l'usage : l'hôte (Atelier, Planche) compose le document K1 depuis l'enveloppe G25 du site, demande le reçu versionné et appelle `preparerTerrainSceneA10` (K1-M1, K1-M2) ; puis les sources des points de contrôle (K1-M3), décision du coordinateur ou de Roch.

## Garde

`scripts/validation/k1-cloture.test.mjs`, raccordé à `npm run test:scripts`, refuse :
- un format K1 défini ailleurs que dans le modèle GeoData, une autre valeur de format, ou un contrat qui ne le reprend pas ;
- un fichier du produit (hors tests et témoins e2e) qui écrit `FORMAT_K1`, autre que le producteur nommé dans cette fiche (K1-M1) ;
- un import de `contrat-geodata-k1` hors de `lib/contrats-projet/` et des tests : les hôtes passent par `terrain-scene-a10.ts`, qui lit par `lireContratK1` ;
- un hôte qui appelle `preparerTerrainSceneA10` sans que cette fiche le dise : un seul appelant est admis, et il doit comparer le site avant de poser le relief (K1-M2).

**English summary.** K1 meets the two proofs written in the plan: a versioned contract (`geodata-vers-atelier-planche/1`) and an exact round-trip test, with site (G25), frame, terrain and context, and seven refusals. 27 tests pass here. The versioned terrain reading receipt (producer designated: G1) is on main (`a7a23653`), but no web client requests it, nothing in the product builds a K1 document, and neither Atelier nor Planche consumes one: both always show "no attested digital version". The control-point reference sources are still to be designated. A `node --test` guard makes the arrival of a producer or a host consumer visible.
