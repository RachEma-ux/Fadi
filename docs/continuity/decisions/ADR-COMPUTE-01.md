# ADR-COMPUTE-01 — Contrat commun des calculs et frontières du Compute Engine (CE-01)

Statut : **Accepté** (6 décembre 2026, 22 h 06, heure suisse).
Date : 6 décembre 2026.
Chantier : `moteur-3d`, Voie B Compute Engine ([`docs/workstreams/moteur-3d/`](../../workstreams/moteur-3d/CONTEXT.md)), lot B1 du plan exhaustif.
Issue / PR : [#692](https://github.com/RachEma-ux/Fadi/issues/692) (Voie B) ; PR à venir (B0e + B1).
Demande : coordinateur du projet, mode auto délégué par le maître d'ouvrage (6 décembre 2026, 18 h 46), décision de porte B0 → B1
(option A, 21 h 37) : « B1 en document (ADR + règle `frontieres.json`), sans code ».

> **Portée.** Cette ADR fixe le **vocabulaire commun** d'une tâche de calcul et de son résultat, la **séparation navigateur /
> serveur** et l'**emplacement** des primitives neutres que B2 déplacera. Elle n'écrit aucun type TypeScript, ne déplace aucun
> fichier, ne crée aucune table et ne change aucun comportement. Elle ne remplace ni ADR-MOTEUR3D-01, ni ADR-STUDIO-NAV-01,
> ni ADR-GEODATA-01/02, ni les décisions terrain (TER-D21, TER-D27).

## Contexte

Relevé de CE-00 sur `main@743dbb78` (B0a, B0b, B0c, PR #748 ; B0e local, non qualifiant) :

- **Deux familles d'orchestration sans lien.** Studio a un ordonnanceur (C01, deux classes `interactive` / `fond`,
  annulation, délai, remplacement, résultat périmé par révision), un hôte de Worker (C02), un pool (C03), des empreintes (C04),
  un gestionnaire de ressources (C05) et une discipline de transfert (C11). Les Workers de la Planche (C09, C10, C35 à C38) et
  de l'Atelier (C06, C39) ont chacun leur client et n'utilisent aucune de ces pièces.
- **Neutralité partielle.** Seuls C01, C04 et C11 n'importent rien de métier. L'hôte (C02) passe par `validation-messages.ts`
  (`STUDIO_TOOL_IDS`), le pool (C03) par le singleton `ressources-studio` et `TRAITEMENTS_STUDIO`, le gestionnaire (C05) par la
  liste `MOTEURS` de Studio (B0b §5, relecture Codex de #748).
- **Serveur.** Les tâches durables existent déjà, chacune avec ses tables : exports terrain (C18, `FOR UPDATE SKIP LOCKED`),
  traitements terrain (C17, verrou consultatif de session), file des courriels (C22, bail de 5 min, 3 tentatives),
  acquisitions (C43, bail de 30 min renouvelé). Aucune file n'est partagée entre calcul et courriel.
- **Robustesse (B0e).** L'API et le travailleur terrain s'arrêtaient à la coupure de la base (corrigé par la PR #751) ; un
  export garde sa transaction ouverte pendant `gdal_translate` et n'a pas de plafond de tentatives (constats ouverts).
- **Doublons d'algorithmes (B0c).** Position du soleil (NOAA `soleil-l5.ts` et déclinaison simplifiée de la vue de l'Atelier),
  deux adaptateurs Manifold, deux clients OCCT.

Le plan (§3) demande à B1 : « tâche, résultat, révision, priorités, erreurs ; navigateur / serveur ; règle de frontière ».

## Options examinées

- **Option A — un exécuteur universel** (une file pour tout, navigateur et serveur). Refusée : l'audit V2 (§4) et le concept V3
  (§2, principe 13 « exécution proportionnée ») l'excluent ; un geste de dessin ne passe pas par une file serveur et une tâche
  de session ne devient pas durable par mutualisation.
- **Option B — un paquet `packages/calcul`.** Refusée pour le plan navigateur : le pool crée ses Workers par
  `new Worker(new URL(…, import.meta.url))`, forme liée au découpage de Vite dans `apps/web`, et les primitives ont besoin des
  types DOM (`Worker`, `Transferable`) que les paquets purs ne doivent pas déclarer (`frontieres.json`, `modelePur.libDom` :
  exceptions « à retirer »). Un paquet resterait possible plus tard pour la seule partie sans Worker (ordonnanceur,
  empreintes) ; ce n'est pas nécessaire pour B2.
- **Option C — laisser les primitives dans Studio** et ouvrir une interface publique `modules/studio`. Refusée : Planche
  (sous `modules/atelier` et `modules/sandbox`) et GeoData n'importent pas Studio (ADR-STUDIO-NAV-01, `frontieres.json`).
- **Option D — un contrat commun écrit, deux plans d'exécution distincts, un dossier neutre `apps/web/src/lib/calcul/`
  verrouillé par une règle de frontière.** Retenue (proposition). Même raisonnement et même précédent que `lib/moteur-3d`
  (ADR-MOTEUR3D-01, option C).

## Décision

### 1. Contrat d'une tâche (vocabulaire, pas une API)

Une tâche de calcul est décrite par :

| Champ | Sens | Origine dans le code actuel |
|---|---|---|
| `nature` | Type de traitement (« maillage », « metre », « reduction », « export-terrain »…) | `DemandeTache.nature` (C01), `format` (C18) |
| `cle` | Clé logique : deux demandes de même clé se remplacent | `DemandeTache.cle` (C01) |
| `revision` | Identité et version des entrées ; un résultat d'une autre révision n'est jamais engagé | `Empreinte.revision` (C04), `ResultatNonEngage.revisionSource` |
| `parametres` | Paramètres canoniques (sérialisables, sans référence vivante) | Messages de Worker (C02, C09, C10) |
| `versionAlgorithme` | Version de l'algorithme qui produit la sortie | À ajouter là où un résultat est conservé (B6) |
| `classe` | Priorité : `interactive` (le geste attend) ou `fond` | `ClasseTache` (C01) |
| `budget` | Délai maximal ; mémoire quand elle est bornée | Délai de C01, 5 s de C10 |
| `portee` | Portée d'accès (compte, projet ou GeoData) ; obligatoire pour toute tâche serveur et toute clé de cache durable | Contrôles de route, `demandeur_id` (C18) |

### 2. États et issues

États communs : `en_attente`, `en_cours`, `annulation_demandee`, puis une issue finale parmi `terminee`, `echouee`, `annulee`,
`remplacee` (même clé, demande plus récente), `perimee` (révision dépassée), `delai_depasse`. Ce sont les états de C01
(`queued` … `stale`) nommés une seule fois ; un hôte qui garde ses propres noms fournit la correspondance.

Codes d'échec : `plantage` (Worker ou processus perdu), `calcul` (le traitement a échoué), `delai`, `annulee`,
`indisponible` (moteur non chargé, base injoignable) — ceux de C01 (`CodeEchec`), étendus au serveur.

### 3. Résultat et engagement

- Un résultat porte sa tâche, sa `revision`, sa `versionAlgorithme` quand elle existe, sa sortie (valeur, maillage, fichier
  ou référence d'artefact) et sa provenance.
- **Le Compute Engine n'écrit jamais dans un modèle.** Seul l'hôte engage un résultat, par une commande métier, après avoir
  vérifié que la révision est toujours celle de son modèle (principe 11 du concept V3, `ResultatNonEngage` de C01).
- Un résultat périmé, annulé ou remplacé est jeté sans effet ; il n'est jamais « presque juste ».

### 4. Deux plans d'exécution, un vocabulaire

| Plan | Pour quoi | Socle | Ce qui s'ajoute au contrat |
|---|---|---|---|
| Direct (fil principal) | Accrochage, aperçu, petits calculs bornés | Aucun | Rien : hors Compute Engine (exécution proportionnée) |
| Navigateur (Workers, WASM) | Calcul de session, annulable, périmé à la révision suivante | C01, C02, C03, C04, C05, C11 après B2 | Transferts (C11) : entrées copiées si rejouables, sorties transférées |
| Serveur (tâches durables) | Traitements longs, idempotents, repris après panne | Files PostgreSQL existantes (C17, C18, C22, C43) | `demandeur`, `portee` vérifiée, clé d'idempotence, réservation (`SKIP LOCKED` ou bail), tentatives et plafond, rétention, reprise après perte de la base |

Une tâche ne change pas de plan par mutualisation. Le serveur n'est pas sollicité pour un geste. Le moteur 3D ne calcule pas
la géométrie métier : il reçoit des maillages génériques (ADR-MOTEUR3D-01).

### 5. Emplacements et frontières

1. Les primitives neutres du plan navigateur vivent dans **`apps/web/src/lib/calcul/`** (créé par B2 avec son premier
   fichier). B2 y déplace C01 (ordonnanceur), C04 (empreintes) et C11 (transferts) tels quels, puis le **cœur** de C02 (hôte,
   enveloppe des messages), C03 (pool sans singleton) et C05 (gestionnaire de ressources sans liste de moteurs). Le câblage de
   Studio reste dans Studio et est **injecté** : table des traitements, validateurs de valeurs, liste des moteurs, chargeurs.
2. **Règle `lib/calcul`** de `scripts/frontieres.json` : le dossier n'importe aucun `modules/*`, aucune `routes/*`, ni
   `lib/api`, `lib/auth-context`, `lib/access`, ni `lib/moteur-3d`. Les modules l'importent ; il n'importe aucun d'eux.
3. **Règle `lib/moteur-3d` étendue** : le noyau 3D n'importe pas `lib/calcul` (concept V3, §9.5 : « le noyau 3D ne doit
   pas importer l'orchestrateur »). Les deux noyaux se parlent par l'hôte.
4. **Serveur** : aucune règle nouvelle dans cette ADR. Les files restent chez leurs propriétaires (`lib/geodata/terrain`,
   `lib/mailer`, `lib/geodata/acquisitions`) ; leur convergence éventuelle est le lot B5 et demande sa décision.
5. **Algorithmes** : ils restent chez leurs propriétaires (paquets purs, modules métier). Un algorithme partagé par plusieurs
   contextes (ensoleillement, B9) va dans un paquet pur, jamais dans `lib/calcul`.

## Justification

- Le vocabulaire est celui du code qui marche déjà (C01, C04, C18, C22) : rien n'est inventé, B2 le généralise.
- `lib/calcul` est le seul emplacement que Studio, l'Atelier, la Planche et GeoData peuvent tous importer sans contredire
  `frontieres.json`, ADR-STUDIO-NAV-01 ni ADR-GEODATA-01.
- La règle rend la neutralité vérifiable par la CI (`check-module-deps` dans `npm run typecheck`) au lieu de la laisser à la
  relecture : la relecture de #748 a montré qu'une neutralité apparente peut cacher un import transitif.
- Les deux plans restent séparés : on mutualise le vocabulaire et les primitives, pas les files.

## Conséquences et limites

- **B2** : déplacement à compatibilité stricte, tests de caractérisation de Studio identiques (`ordonnanceur.test.ts`,
  `pool-studio.test.ts`, `hote-worker.test.ts`, `transferts.test.ts` et les preuves C/E) ; l'injection du câblage change des
  signatures internes à Studio, pas son comportement.
- **B3** (pilote Planche) touche `Planche.tsx`, seul appelant de sept calculs Planche : fichier chaud, une PR à la fois.
- **B5 / B6** : la partie serveur du contrat (idempotence, plafond de tentatives, rétention, portée dans les clés de cache)
  est une exigence de ces lots ; les constats B0e (transaction pendant `gdal_translate`, exports sans plafond) en sont des
  préalables.
- Un hôte peut garder ses noms d'états ; il documente la correspondance.
- Aucun gain n'est revendiqué : les mesures (B0d) et la qualification serveur (B0e sur la préprod) restent à faire avant
  B3, B5, B6 et B7.

## Application : calculs économiques de Studio 06 (lot E29, 25 décembre 2026)

**Proposé : ils restent directs, sur le fil principal** (plan « Direct », §4). Aucun Worker, aucune tâche. Seuil du lot : 50 ms.

Mesuré par `scripts/bench/compute-economie.mjs` (Chromium 158, Xeon 2,10 GHz, n = 30, relevé `ce-07/e29-economie.json`) sur des
études inventées allant jusqu'à la limite d'enregistrement du serveur, 256 Ko. « Saisie » réunit tout ce que l'écran recalcule à
chaque frappe : valorisation, flux sur 1 200 mois avec VAN et TRI, comparaison de deux scénarios, une plage de sensibilité.

| Étude | Saisie, p50 / p95 | Processeur ralenti 4 fois, p50 / p95 | Contrôle à l'enregistrement, p95 (ralenti) |
|---|---:|---:|---:|
| 3 scénarios de 33 postes | 1,0 / 4,2 ms | 3,5 / 5,0 ms | 2,4 ms (5,5) |
| Limite : 3 scénarios de 139 postes | 1,1 / 4,5 ms | 4,2 / 5,3 ms | 3,0 ms (11,8) |
| Limite : 2 scénarios de 385 postes | 2,1 / 2,9 ms | 8,3 / 10,0 ms | 3,1 ms (13,3) |
| Limite : 23 postes étalés sur 120 mois | 2,6 / 4,7 ms | 13,4 / 15,1 ms | 2,9 ms (14,2) |
| Cas construit : 366 postes inclus l'un dans l'autre | 34 / 45 ms | 185 / 264 ms | 12,9 ms (63,9) |

La dernière ligne n'est pas une étude vraisemblable : elle montre que la recherche d'inclusions circulaires grandit au carré. Si
un tel cas devient réel, corriger cette recherche suffit ; un Worker ne ferait que cacher le coût.

À revoir si la limite de 256 Ko augmente, ou si un calcul s'ajoute (tirages, optimisation). **Non évalué** : affichage des
tableaux par React, appareil réel (le ralentissement est simulé), Firefox et Safari.

## Décision et responsable

Proposée par le fil « Inventorier le Compute Engine (CE-00) ». **Acceptée le 6 décembre 2026 à 22 h 06 (heure suisse) par le
coordinateur du projet**, en mode auto délégué par le maître d'ouvrage (message du 6 décembre 2026, 18 h 46), avec les cinq
décisions telles que proposées (contrat d'une tâche, états et issues, engagement par l'hôte, plans distincts, emplacements et
frontières). B2 est engagé dans la foulée, en local. La règle `lib/calcul` entre dans `frontieres.json` avec cette ADR.

## Vérifications / références

- Sources : `ce-00/B0A-INVENTAIRE.md`, `B0B-GRAPHE-DEPENDANCES.md` (§5), `B0C-ALGORITHMES.md`, `B0E-SERVEUR-LOCAL.md` ;
  audit Compute V2 (§4) et concept 3D Engine et Compute Engine V3 (§2, §9.4, §9.5) dans `analyses/concepts/` ;
  fiche de décision de la porte B0 (`analyses/compute/fiche-decision-porte-B0.md`, option A).
- Code cité : `apps/web/src/modules/studio/taches/ordonnanceur.ts` (`ClasseTache`, `EtatTache`, `CodeEchec`,
  `ResultatNonEngage`), `empreinte.ts`, `transferts.ts`, `pool-studio.ts`, `workers/hote-worker.ts`,
  `workers/validation-messages.ts`, `chargement/gestionnaire-ressources.ts`, `chargement/moteurs.ts` ;
  `apps/api/src/lib/geodata/terrain/exports.ts`, `apps/api/src/lib/mailer/outbox.ts`.
- Contrôles : `node scripts/check-module-deps.mjs`, `node --test scripts/check-frontieres.test.mjs`,
  `node scripts/check-continuity.mjs`.

## Annexe — Forme de la clé d'un résultat gardé (`CleCalcul`)

Forme visée le 7 décembre 2026 pour B6a, écrite dans `apps/web/src/lib/calcul/cle-calcul.ts`. Elle précise le champ `cle` quand
un résultat est conservé.

| Champ | Contenu |
|---|---|
| `methode` | Nom du calcul |
| `versionAlgorithme` | Version de la méthode ; la changer rend les anciens résultats inutilisables |
| `parametres` | Valeurs JSON lues par le calcul ; une couleur ou une caméra n'y figure pas |
| `references` | Entrées et leur révision, dans l'ordre donné par l'appelant |
| `crs`, `unite` | Repère et unité, ou `null` si le calcul n'en dépend pas |
| `porteeDroits` | Portée d'accès vérifiée par l'appelant |

L'écriture est un JSON à clés triées ; l'ordre des tableaux est conservé. L'empreinte est un SHA-256 de cette écriture. Aucun
calcul de l'application n'emploie encore cette clé : elle sert de contrat au prochain résultat gardé.
