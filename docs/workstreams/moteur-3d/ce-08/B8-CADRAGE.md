# CE-08, Voie B — B8.0 : cadrage de l'extension progressive du Compute

Relevé sur `main@09e62dce` (20.12.2026). Lot de cadrage, **sans code produit ni migration**. Il prépare B8 (« SIG, BIM,
visites, publication, économie », taille XL), que le plan d'implémentation place après B7 et ouvre **par module, sur
autorisation**.

## 1. Objet et limites

- **Prérequis B7 non levé.** B7a (protocole et référence P.118) est sur main (#837). B7b (calcul hors fil P.118) et B7c
  (mesures après) sont attribués à la voie Codex B (plan visé, #847 7895548733). Aucun module B8 ne passe au code avant
  l'autorisation du coordinateur, et **aucun gain n'est revendiqué** avant que la mesure B7c ait fixé la méthode.
- **Rien de nouveau dans l'infrastructure** (concept 3D-ENGINE-ET-COMPUTE-ENGINE) : pas de Redis, de file, de stockage ni
  d'exécuteur de plus. Côté navigateur, les modules réutilisent `lib/calcul` (hôte de Worker, ordonnanceur, `CleCalcul`,
  registre des caches B6). Côté serveur, ils réutilisent la file PostgreSQL sous bail (exports #753, B5-b).
- **Hors périmètre** : `Planche.tsx`, les fichiers des lots ECO en cours (voie D, Studio 06), B7b et B7c.
- Contenu de la fiche : l'inventaire des Workers (§2, figé par `apps/web/src/lib/calcul/b8-candidats.test.ts`), les
  candidats par module (§3), l'ordre proposé (§4) et les critères de sortie communs (§5).

## 2. Inventaire des Workers du navigateur

Chaque fichier `*.worker.ts` de `apps/web/src` figure ici : l'essai d'inventaire échoue si un Worker apparaît sans être
classé. « Protocole commun » signifie que le Worker se branche par `brancher()` (`lib/calcul/protocole-worker.ts`).

| Worker | Module | Protocole commun | Remarque |
|---|---|---|---|
| `apps/web/src/lib/contrats-projet/tuilage-k1.worker.ts` | contrats projet | oui | K1 |
| `apps/web/src/modules/studio/workers/studio.worker.ts` | Studio | oui | traitements Studio (B2) |
| `apps/web/src/modules/sandbox/planche/reduction-maillage.worker.ts` | Sandbox | oui | pilote B3 |
| `apps/web/src/modules/geodata/champ-image.worker.ts` | GeoData (SIG) | oui | B8.1, image d'un champ |
| `apps/web/src/modules/sandbox/planche/murs-scan.worker.ts` | Sandbox | non (oui en B3-b) | branche B3-b, hors main |
| `apps/web/src/modules/sandbox/planche/enveloppe-planche.worker.ts` | Sandbox | non (oui en B3-b) | branche B3-b, hors main |
| `apps/web/src/modules/sandbox/planche/ensoleillement.worker.ts` | Sandbox | non | soleil, B9 |
| `apps/web/src/modules/sandbox/planche/extension-planche.worker.ts` | Sandbox | non | extensions |
| `apps/web/src/modules/sandbox/planche/scripts-planche.worker.ts` | Sandbox | non | scripts, isolement propre |
| `apps/web/src/modules/sandbox/planche/import-planche.worker.ts` | Sandbox (BIM) | non | imports IFC et formats étrangers |
| `apps/web/src/modules/sandbox/planche/impression-3d.worker.ts` | Sandbox | non | impression 3D |
| `apps/web/src/modules/sandbox/planche/lire-laz.worker.ts` | Sandbox | non | nuages LAZ |
| `apps/web/src/modules/studio/exact/noyau-exact.worker.ts` | Studio (BIM) | non | OCCT (B4, OCCT-1/2) |
| `apps/web/src/modules/atelier/nouveau/exact/exact.worker.ts` | Atelier (BIM) | non | OCCT (B4, OCCT-1/2) |
| `apps/web/src/modules/atelier/nouveau/documents/generation.worker.ts` | Atelier (publication) | non | génération de documents |

Constat au relevé : les modules GeoData, Parcours, Documents, Analyses et Collaboration n'avaient aucun Worker. B8.1
a ajouté le premier Worker de GeoData.

## 3. Candidats par module

Les durées et les tailles restent **à mesurer** (protocole B7a/B7c) : ce tableau dit où le calcul tourne aujourd'hui, pas
qu'il est lent.

| Module | Calcul | Où il tourne | Contrat cible | Préalable |
|---|---|---|---|---|
| SIG (GeoData) | Image RGBA d'une grille de champ, pixel par pixel (`imageGrille`) | fil principal, `apps/web/src/modules/geodata/champs-ops.ts` | Worker par l'hôte commun, `CleCalcul` (grille + bornes), transfert du tampon | mesure de la grille la plus grande servie |
| SIG (GeoData) | Rendu de l'image en PNG (`toDataURL`) avant la pose sur la carte | fil principal, `apps/web/src/modules/geodata/carte/moteur-maplibre.ts` | `OffscreenCanvas` dans le même Worker, sinon inchangé | idem |
| SIG (GeoData) | Classification en quantiles d'un indicateur (`colorationIndicateur`) | fil principal, `apps/web/src/modules/geodata/composition-ops.ts` | Worker, sauf si la mesure montre un coût négligeable | mesure du nombre de codes par indicateur |
| SIG (serveur) | Dérivés du terrain (GDAL), exports, acquisitions | serveur, `apps/api/src/lib/geodata/terrain/derives.ts`, `apps/api/src/lib/geodata/acquisitions/execution.ts` | déjà en file sous bail (#753, SU-5) : rien à déplacer, qualifier seulement | — |
| BIM | Imports IFC et formats étrangers | Worker propre, `apps/web/src/modules/sandbox/planche/import-planche.worker.ts` | protocole commun (`brancher`), annulation et résultat tardif comme en B3 | caractérisation de l'import P.118 |
| BIM | Lecture STEP côté serveur | `worker_threads`, `apps/api/src/lib/sandbox-step.worker.ts` | inchangé (serveur) ; le bornage est à qualifier | — |
| BIM | Noyaux exacts OCCT | Workers propres Studio et Atelier | déjà prévu par OCCT-1/2 (option B) | OCCT-1/2 |
| Visites | Graphe de visite (`construireGrapheVisite`) recalculé avec le modèle | fil principal, `apps/web/src/modules/sandbox/planche/visite-immersive.tsx` | Worker seulement si la mesure le justifie ; clé = révision du modèle | mesure sur P.118 |
| Publication | Émission C5 (lecture du ZIP, préparation de l'émission) dans la requête | requête HTTP, `apps/api/src/lib/planche-c3-c5-emission.ts` | file sous bail (modèle B5-b) si la mesure dépasse le délai d'une requête ; migration **0107** seulement dans ce cas | mesure à la limite d'archive |
| Publication | Actualité d'une publication Studio calculée à chaque lecture | requête HTTP, `apps/api/src/lib/studio-publications.ts` | clé de calcul (manifeste + têtes) seulement si la mesure le justifie | mesure |
| Publication | Génération de documents Atelier | Worker propre, `apps/web/src/modules/atelier/nouveau/documents/generation.worker.ts` | protocole commun | — |
| Économie | Studio 06 (lots ECO) | branche de la voie D, hors main | à cadrer après fusion des lots ECO | fusion ECO-L03 à L09 |

## 4. Ordre proposé

1. **B8.1 SIG (GeoData)**, côté navigateur : champ et classification. Pas de migration. Le module n'a encore aucun
   Worker, et ces calculs sont purs et déjà isolés du DOM. Accord de principe du coordinateur, à confirmer.
2. **B8.2 Publication** : l'émission C5 sous bail, si la mesure le justifie (0107), puis la génération de documents sur le
   protocole commun.
3. **B8.3 BIM** : l'import Planche sur le protocole commun. OCCT suit son propre lot.
4. **B8.4 Visites**, après mesure.
5. **B8.5 Économie**, après la fusion des lots ECO.

Chaque sous-lot attend l'autorisation du coordinateur et la méthode de mesure B7c.

## 5. Critères de sortie communs à chaque sous-lot

- Caractérisation identique avant et après (même résultat, octet pour octet quand le résultat est binaire).
- Annulation, délai, résultat tardif rejeté, panne du Worker (`interrompu`, puis `indisponible` après trois échecs) : comme
  en B3 et B3-b.
- Une `CleCalcul` par demande. Aucun recalcul sur un changement de couleur ou de caméra.
- Recette dans la CI et dans `E2E_DEFAUT`.
- Gain publié seulement s'il dépasse la variabilité mesurée en B7a.
- Checkpoint `docs/workstreams/moteur-3d` (HANDOFF, STATUS, TASKS).

## 6. B8.1 — SIG (GeoData) : image d'un champ hors du fil principal

Visé par le coordinateur le 20.12.2026, sur le périmètre exact du plan. Pas de migration.

- **Fait** : `champ-image-traitements.ts`, avec la nature `geodata.champ-image`, la validation des entrées et des réponses
  et le transfert du tampon RGBA. `champ-image.worker.ts` est branché sur le protocole commun. `champ-image-hors-fil.ts`
  passe par l'hôte commun et respecte les règles suivantes :
  - un canal unique : une demande plus récente écarte la précédente sans arrêter le Worker ;
  - une `CleCalcul` par demande : la même clé redonne la dernière image sans recalcul, sans table de cache ;
  - l'exécution directe ne sert que sans Worker.

  Dans le volet `panneaux/Champs.tsx` :
  - les bornes se calculent une fois par couche ;
  - l'affichage précédent reste en place jusqu'à la nouvelle image ;
  - une panne est dite, et seule l'emprise est alors affichée.

  L'essai d'indépendance de GeoData admet désormais `lib/calcul` (hôte, protocole, clé).
- **Hors lot** : `colorationIndicateur` reste synchrone dans un `useMemo` de `PageGeoData.tsx`. La passer en asynchrone
  changerait le rendu de la carte.
- **Preuves** :
  - `champ-image-caracterisation.test.ts` : octets figés, vert sur main avant le lot ;
  - `champ-image-hors-fil.test.ts` : vrai module du Worker dans un faux Worker ; mêmes octets, remplacement, même clé sans
    recalcul, panne puis indisponibilité, validation ;
  - recette autonome `apps/web/e2e/geodata-champ-hors-fil.mjs` : volet réel, Worker réel dans Chromium, grille
    synthétique de 640 × 480. Elle vérifie les mêmes octets que l'image directe et l'absence d'affichage d'une demande
    remplacée. Elle tourne en CI (tranche `complements`) et entre dans `E2E_DEFAUT` par dérivation automatique.
- **Constat du banc**, sans gain revendiqué avant la méthode B7c : `scripts/bench/geodata-champ-image-bench.mts`, rapport
  [`b81-banc-geodata.json`](b81-banc-geodata.json). Node 22, 4 processeurs du conteneur de développement, médiane de 7
  passages. Mesures Node, pas de navigateur : elles donnent l'ordre de grandeur du travail, pas un gain perçu.

  | Grille | `imageGrille` (fil principal avant B8.1) | `structuredClone(pas)` (copie vers le Worker, fil principal) | `bornesValeurs` d'un pas |
  |---|---|---|---|
  | 256² | ≈ 6 ms | ≈ 2 ms | ≈ 0,5 ms |
  | 512² | ≈ 20 ms | ≈ 10 ms | ≈ 2 ms |
  | 1024² | ≈ 78 ms | ≈ 84 ms | ≈ 11 ms |
  | 2048² | ≈ 404 ms | ≈ 456 ms | ≈ 42 ms |

  **Constat à retenir** : à partir d'environ 1024², la copie de la demande (tableau JavaScript de nombres ou `null`)
  coûte sur le fil principal autant que le coloriage qu'elle déplace, voire plus. B8.1 retire donc le calcul et le
  recalcul des bornes à chaque pas, mais pas encore le coût de la copie pour les grandes grilles.
  `colorationIndicateur` prend ≈ 0,6 ms pour 1 000 codes, ≈ 7 ms pour 10 000 et ≈ 24 ms pour 50 000.
- **B8.1-c (fait, autorisé le 21.12.2026)** : l'hôte commun accepte une charge transférée (`OptionsDemande.transfert`).
  Une demande transférée n'est jamais renvoyée à un nouveau Worker : elle est rejetée « interrompu », parce que ses
  tampons ne sont plus lisibles. Côté GeoData, chaque pas est converti une fois en grille typée au premier affichage
  (`grilleTypeeDuPas` : `Float64Array` avec `NaN` pour une valeur absente, jamais zéro ; masque en `Uint8Array`).
  Chaque demande transfère une copie typée, et la grille de la couche reste lisible pour l'animation.
  `imageGrilleTypee` donne les mêmes octets qu'`imageGrille`, ce que vérifie l'essai de caractérisation. Constat du
  banc à 2048² (même rapport) :

  | Étape | Durée médiane | Fréquence |
  |---|---|---|
  | Conversion typée | ≈ 25 ms | une fois par pas |
  | Copie typée et transfert | ≈ 13 ms | à chaque demande, contre ≈ 450 ms pour `structuredClone(pas)` |
  | Coloriage `imageGrilleTypee` | du même ordre qu'`imageGrille` | dans le Worker |

## 9. B8.2a et B8.2b — Publication : émission C5

Numérotation : §7 = B8.2c à B8.2e (documents, branche `-jhk8tw-b82c`) ; §8 = B8.3 (import, `-83373l-b83`) ; §9 = cette
section (`-83373l-b82`). Ainsi, les branches ne portent jamais deux fois le même numéro.

- **B8.2a, le banc** (constat) : `scripts/bench/planche-c5-emission-bench.mts`. Il mesure la partie synchrone de la
  route de partage : empreinte de l'archive, `preparerEmissionC5`, comparaison des octets, et `lireZip` en lecture. Les
  jalons sont synthétiques (rectangles et feuilles ; sorties PDF, DXF et IFC). Premier constat, sur le conteneur de
  développement : la régénération prend ≈ 0,3 s pour 0,5 Mio, et 1,19 s pour une archive de 2 Mio (400 rectangles,
  10 feuilles). La règle B8.2b (plus de 1 s à la limite de 5 Mio) est donc franchie avant la limite.

  Mesure proche de la limite (21.12.2026), rapport [`b82-banc-c5.json`](b82-banc-c5.json), médiane de 7 passages sur
  4 processeurs du conteneur :

  | Jalon synthétique | Archive | Part de la limite | Partie synchrone (avant B8.2b) |
  |---|---|---|---|
  | 400 rectangles (`ajouterRectangle`), 26 feuilles | 2,06 Mio | 41 % | ≈ 1,1 à 1,3 s |
  | 34 000 rectangles en grille (`--ecrire-grille`), 10 feuilles | 4,89 Mio | 98 % | ≈ 4,8 à 5,3 s |

  Le modèle de 34 000 rectangles est écrit directement par le banc, car la construction par `ajouterRectangle` devient
  trop lente au-delà de 400 rectangles. Près de la limite, la régénération prendrait donc environ 5 s sur la boucle de
  l'API. Par le travailleur (B8.2b), un aller-retour complet sur ce jalon prend ≈ 8 s avec le travailleur de
  développement (3 passages), bien sous le délai de 60 s. Le nombre de feuilles change peu la taille de l'archive ; le
  nombre et la forme des faces la déterminent. Ces durées restent un constat ; aucun gain n'est revendiqué avant la
  méthode B7c. Elles confirment l'option A : quelques secondes, pas plusieurs dizaines.
- **B8.2b, option A** (coordinateur, 21.12.2026), sans migration et avec le même contrat HTTP. La route de partage
  (`planche-c3-c5-emission.ts`) se déroule en trois temps :
  1. une première transaction courte contrôle les droits, la taille, l'empreinte et le jalon, puis relâche les verrous ;
  2. la régénération tourne dans un `worker_threads` Node (`planche-c5-emission.worker.ts`, sur le modèle de la lecture
     STEP), avec un délai de 60 s et une sortie validée ;
  3. une seconde transaction reprend les verrous, relit les droits et le jalon (incarnation, jalon, contenu), compare
     les octets et écrit.

  Un jalon changé donne 409 « jalon ». Un délai ou une panne donne 503 (`emission_delai`, `emission_indisponible`). Dans
  les deux cas, rien n'est écrit.

  Relecture (21.12.2026) :
  - **Plafond** : au plus 2 régénérations simultanées par processus (`CALCULS_C5_SIMULTANES_MAX`). Au-delà, refus
    immédiat 503 `emission_indisponible`, sans file d'attente.
  - **Connexions** : chaque transaction prend sa connexion du pool et la rend aussitôt. Aucune connexion n'est tenue
    pendant le calcul.
  - **Durée** : une requête de partage peut durer jusqu'à 60 s (délai du travailleur, plus les deux transactions). Le
    délai du proxy et celui du client doivent être au moins égaux, sinon le client voit une coupure alors que le
    serveur termine.
  - **Reprise** : elle reste idempotente. Après un 503 ou une coupure, le client renvoie la même demande. Un partage
    déjà écrit rend le même identifiant (clé projet, propriétaire, planche, incarnation, jalon, empreinte de
    l'archive), jamais une seconde émission.
- **Preuves B8.2b** :
  - `sandbox-planches.test.ts`, caractérisation des codes et des octets, inchangée et verte ;
  - `sandbox-planches-c5-hors-fil.db3.test.ts` : verrou du projet pris par une autre transaction pendant le calcul,
    aucune connexion du pool tenue pendant le calcul (rouge avant la relecture), planche recréée pendant le calcul,
    délai et panne ;
  - `planche-c5-emission-calcul.test.ts` : le vrai travailleur rend les mêmes octets, avec refus, délai, panne,
    plafond de 2 calculs simultanés et validation de la sortie.
- **File durable (option B)** : à reprendre seulement si une mesure montre des calculs de plusieurs dizaines de
  secondes (décision du coordinateur). Elle demanderait une migration (0109 au 21.12), une réponse 202 et une maquette.
- **B8.2c** (générateur de documents de l'Atelier sur le protocole commun) : confié à une autre session.
