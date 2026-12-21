# K1 — Contrat GeoData → Atelier / Planche : clôture / closure

**Base / Baseline** : `main@3aedba5a` pour la production K1-M1 du 21 décembre 2026. [Visa K1-M1](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7914775299)

**Plan** (`analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md`, §5, ligne K1) : « Contrat GeoData → Atelier / Planche | Site, terrain, contexte, repères (étend C3 étape 1) | G25 en cohérence | Contrat versionné, test aller-retour | M ».

## Verdict

**Le fragment K1-M1 produit l'enveloppe G25 et assemble le document K1.** L'API GeoData et la frontière neutre Web portent la production. Le reçu numérique versionné existe sur `main`. Le raccord de ce reçu à l'Atelier et à la Planche relève de K1-M2. Le calage parcelle/BIM reste en attente des sources de contrôle de K1-M3.

## Production K1-M1

- `POST /geodata/api/sites/:id/enveloppe` reçoit `{ revision, reference }` pour un site privé du compte authentifié. Le POST porte la référence G25 structurée en JSON dans le corps avec la limite commune de 256 ko. Il évite d'inscrire le point et les références dans l'URL et son historique. La transaction s'ouvre en `REPEATABLE READ, READ ONLY` et conserve une vue cohérente du site et des versions. À révision, demande et droits courants identiques, la réponse est identique. Elle reste privée, avec `Cache-Control: private, no-store`.
- Le POST conserve la validation commune des sessions. Il désactive l'écriture de l'échéance glissante pour cette seule route. Le témoin DB-3 compte les lignes modifiées pour une session valide ancienne et contrôle les réponses 401 après expiration et révocation. [Visa sur la session](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7915846874)
- Un point enregistré d'origine `emplacement` et concordant avec le point d'entrée permet la production. L'autorisation des couples version et empreinte se fait sur la version publiée, le registre GeoData, la qualification et les droits courants de consultation, de partage et d'export. Les métadonnées des lectures retenues sont reconstruites côté serveur. `compteRenduClient` isole la date de la lecture initiale, le rayon fourni et ses exclusions. L'enveloppe conserve la date d'origine pour son empreinte stable et contient les seules références requalifiées. Les exclusions initiales restent en dehors de l'enveloppe et de sa portée.
- Les indicateurs demandent un objet et des indicateurs de la version au point. Les services demandent le rayon de la lecture initiale, validé selon les mêmes bornes que `/proximite`, et une couche de points ou mixte publiée. La requalification porte sur le renvoi à la couche et sur les droits. Le compte de proximité relève de la lecture initiale. Les grilles demandent une emprise raster de la version au point. La couverture numérique relève du reçu de terrain. Les unités, les prix et le terrain de la lecture ordinaire n'ont pas de provenance V1 transmissible. La demande d'une référence de prix nécessite aussi la capacité GeoData `prix-exporter`.
- `constituerContratK1` assemble le document en mémoire à partir de l'enveloppe, de la portée relue, d'un nord déclaré et, si fourni, du terrain attesté. Il réutilise `lireContratK1`. Un nord explicitement égal à zéro est recevable. La planimétrie conserve `zero: null` et `terrain: null` en l'absence de preuve verticale. Une maille non couverte conserve son état.

| Vérification | Résultat en l'absence de preuve |
|---|---|
| Site et révision | `site-inaccessible`, `revision-perimee`. |
| Point et nord déclarés | `origine-non-declaree`, `origine-non-concordante`, `nord-non-declare`. |
| Référence et portée courante | `reference-invalide`, `version-inaccessible`, `qualification-absente`, `lecture-non-attestee`, `rayon-proximite-invalide`, `droits-inconnus`, `droits-refuses`, `capacite-prix-absente`. |
| Terrain facultatif | `zero-vertical-non-declare`, `datum-non-declare` ou `recu-terrain-non-atteste` pour une preuve manquante. `terrain-invalide` pour une grille absente ou irrégulière, `version-inaccessible` pour un couple divergent et `vertical-different` pour un datum incompatible. |

Les témoins synthétiques sont dans `contrat-geodata-k1.test.ts`, `geodata-sites.test.ts` et `k1-cloture.test.mjs`. La suite d'intégration API utilise la base DB-3 en CI.

## Ce qui est sur `main`

| Exigence du plan | Fichier | Preuve (jouée pour ce lot) |
|---|---|---|
| Contrat versionné | `apps/web/src/lib/contrats-projet/contrat-geodata-k1.ts` : format `geodata-vers-atelier-planche/1`, unités déclarées | `contrat-geodata-k1.test.ts`, 4 verts |
| Site, en cohérence avec G25 | `site` est l'enveloppe `geodata.enveloppe-site/1` relue par `lireEnveloppeSite` (`packages/geodata-model/src/contrats.ts`) | `contrats.test.ts` |
| Repères | `repere` : EPSG:4326, axes lon-lat, origine = point d'entrée du site, nord vrai, zéro, système vertical ; conversions C3 dans `adaptateur-k1-terrain.ts` | `adaptateur-k1-terrain.test.ts`, 7 verts |
| Terrain | `terrain` : version, empreinte, MNT ou MNS, profils avec couverture (plafond C3 de 40 000 points) ; tuilage dans `tuilage-k1.ts` | `tuilage-k1.test.ts`, 11 verts |
| Contexte | `contexte` : indices des sources hors terrain, dans l'ordre | `contrat-geodata-k1.test.ts` |
| Test aller-retour | « aller-retour exact avec contexte, trou de couverture et zéro déclaré » | `contrat-geodata-k1.test.ts` |
| Refus | `lireContratK1` : format inconnu, site invalide, repère invalide, terrain invalide, contexte invalide, version inaccessible, vertical différent | `contrat-geodata-k1.test.ts` |

Total joué ici (Vitest, sans base ni navigateur) : 22 tests K1/A10 dans `apps/web`, 5 tests G25 dans `geodata-model`.

## Ce qui manque

| ID | Manque | Constat sur `main@3aedba5a` avec le fragment K1-M1 |
|---|---|---|
| — | Producteur du reçu (livré) | Désigné : G1 (20 décembre 2026). Livré sur `main` par `a7a23653` « A10, reçu de lecture numérique versionné du terrain » : `POST /geodata/api/terrain/profil` avec `versionId` et `empreinte` (SHA-256 du dérivé altitude) rend `recu` (version imposée, empreinte attestée, refus motivé ; `apps/api/src/lib/geodata/terrain/services.ts`, test `profil-verifie.test.ts`, suite sur base non jouée ici). Consommé par `tuilage-k1.ts` (`lireRecu`). Aucun client web n'envoie encore `versionId` et `empreinte` : `client.ts`, `planche/terrain-geodata.ts` et `studio/analyse-sites/ProfilTerrain.tsx` appellent la route sans eux. |
| K1-M2 | Raccord des hôtes | `preparerTerrainSceneA10` n'est appelé que par ce témoin. L'Atelier (`AtelierNouveau.tsx`) et la Planche (`Planche.tsx`) reçoivent `terrainSceneSansRecu(...)`, donc « site non renseigné » ou « version numérique non attestée ». |
| K1-M3 | Sources des points de contrôle | `analyses/missions/voie-a-lot-10-mission.md`, « Décisions demandées » : le producteur du reçu est désigné (G1) et livré ; les « sources de référence qui serviront aux points de contrôle » restent à désigner. |

K1-M2 raccordera l'enveloppe, l'assemblage K1 et le reçu versionné aux hôtes Atelier et Planche via `preparerTerrainSceneA10`. Pour K1-M3, le coordinateur ou Roch doit désigner les sources des points de contrôle.

## Garde

`scripts/validation/k1-cloture.test.mjs`, raccordé à `npm run test:scripts`, refuse :
- un format K1 défini ailleurs que dans `contrat-geodata-k1.ts`, ou une autre valeur de format ;
- un format reconstruit hors du contrat ou un assemblage K1 dans un hôte. La garde vérifie la route GeoData et son producteur en lecture seule (K1-M1) ;
- un import de `contrat-geodata-k1` hors de `lib/contrats-projet/` et des tests : les hôtes passent par `terrain-scene-a10.ts`, qui lit par `lireContratK1` ;
- un hôte qui appelle `preparerTerrainSceneA10` sans que cette fiche le dise : la liste des appelants hors témoin est vide, et la garde le vérifie (K1-M2).

**English summary.** K1-M1 adds a read-only GeoData endpoint for an exact site revision and a neutral K1 document assembler. The caller supplies a declared north and may supply attested terrain. Site ownership, current version rights, reference integrity, terrain datum and coverage holes are covered by synthetic tests. Host integration and selection of real-world control-point sources remain open under K1-M2 and K1-M3.
