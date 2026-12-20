# CE-00, lot B0b : graphe des dépendances entre composants

| Référence | Valeur |
|---|---|
| Plan | `analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md`, §3, lot B0b |
| Révision inspectée | `main@743dbb78` (6 décembre 2026) |
| Composants | C01 à C48 de l'[inventaire B0a](B0A-INVENTAIRE.md) ; fichiers de chaque composant dans [`b0b-composants.json`](b0b-composants.json) (C24, déploiement, n'a pas de code TypeScript) |
| Méthode | [`b0b-graphe.py`](b0b-graphe.py) lit les imports statiques, les `import()` dynamiques et les `new URL(…)` de Worker ; sortie brute : [`b0b-graphe-sortie.txt`](b0b-graphe-sortie.txt) |
| Rejouer | `python3 -I docs/workstreams/moteur-3d/ce-00/b0b-graphe.py "$PWD" docs/workstreams/moteur-3d/ce-00/b0b-composants.json` depuis la racine du dépôt |

Le script ne lit que le texte des fichiers : il ne suit ni les réexports d'un paquet (`@parcours/*` vu comme une seule dépendance), ni les appels par message entre fil principal et Worker, ni les appels HTTP. Ces trois liens sont ajoutés à la main au §3, avec leur preuve.

## 1. Arêtes entre composants (imports)

```mermaid
flowchart LR
  subgraph Studio["Navigateur : Studio"]
    C03[C03 pool] --> C01[C01 ordonnanceur]
    C03 --> C02[C02 hôte Worker]
    C03 --> C05[C05 ressources]
    C01 --> C04[C04 empreintes]
    C02 --> C11[C11 transferts]
    C05 --> C07[C07 OCCT Studio]
    C07 --> C01
    C07 --> C05
  end
  subgraph Navigateur["Navigateur : stockage"]
    C16[C16 cache API] --> C15[C15 Dexie]
    C41[C41 file Atelier] --> C15
  end
  subgraph Planche["Navigateur : Planche"]
    C27[C27 publication] --> C25[C25 lecteur C2]
    C38[C38 extensions] --> C37[C37 scripts isolés]
  end
  subgraph Serveur["Serveur"]
    C18[C18 exports] --> C17[C17 traitements]
    C17 --> C19[C19 fichiers terrain]
    C18 --> C19
    C43[C43 acquisitions] --> C19
    C47[C47 commande terrain] --> C17
    C47 --> C18
    C47 --> C19
    C47 --> C20[C20 cache distant]
    C47 --> C43
    C34[C34 tâches de compte] --> C22[C22 outbox]
    C34 --> C46[C46 purge]
  end
```

Fichiers importés pour chaque arête : voir la sortie brute, section « Arêtes internes ». Aucune arête ne relie deux plans (navigateur vers serveur, ou l'inverse) par import. Ce constat ne remplace pas le contrôle `scripts/frontieres.json` de la CI.

## 2. Dépendances de paquets

| Paquet | Composants |
|---|---|
| `@parcours/sandbox-planche-model` | C08 (Sandbox), C09, C10, C14, C25 à C30, C35 à C38, C42 |
| `@parcours/atelier-model` | C02 (lecture DXF et IFC), C13, C32, C39, C41 |
| `@parcours/planche-model` | C08 (Atelier) |
| `@parcours/geometry-exact` + `occt-wasm` | C06, C07 |
| `@parcours/geodata-model` | C17, C18, C20, C43, C47, C48 |
| `manifold-3d` | C08 |
| `meshoptimizer` | C14 |
| `three` | C13, C23, C25 |
| `dexie` | C15 |
| `@tanstack/*` | C16 |
| `geotiff` | C17, C20 |
| `pg` | C17, C18, C21, C43, C46, C47 |
| `drizzle-orm` | C22, C32, C34, C45 |
| `@aws-sdk/client-s3` | C21 |
| `ws`, `cookie` | C44 |
| Aucun paquet | C01, C03, C04, C05, C11, C12 (dans `atelier-model`), C19, C31 (dans `sandbox-planche-model`), C33, C40 |

Les composants C01, C03, C04, C05 et C11 n'importent aucun paquet métier : ce sont les candidats « neutres » du lot B2. Parmi les fichiers retenus pour C02, seul `traitements.ts` (lecture DXF et IFC, partie métier du Worker) importe `atelier-model` ; dans le même dossier, `validation-messages.ts` et `client-studio.ts` l'importent aussi : le découpage exact de la partie neutre revient au lot B1.

## 3. Liens hors imports (ajoutés à la main)

| De | Vers | Nature | Preuve |
|---|---|---|---|
| C03, C06, C07, C09, C10, C35 à C39 | leur fichier `*.worker.ts` | Création de Worker (`new URL(…, import.meta.url)`) puis messages | `new Worker(` dans chaque client (inventaire B0a, §2) |
| C35 (Worker) | C31 (`soleil-l5.ts`, `ensoleillement.ts`, `irradiation.ts`) | Le Worker exécute les fonctions solaires du modèle | `ensoleillement.worker.ts` importe `calculerEnsoleillement`, `calculerIrradiation`, `calculerOmbresCumulees`, `serieOmbres`, `calculerOmbreVoisins` |
| C09 (Worker) | C10 (`maillage-reduction.ts`) | L'allègement à l'import réutilise la réduction | `alleger-import.ts` appelle `apercuReductionContenu` |
| C40 (`sw.js`) | navigateur | Enregistrement | `main.tsx`, `navigator.serviceWorker.register("/sw.js")` |
| C42 | API Planche | HTTP (`/sandbox/planches`, `/projects/:id/sessions-dessin`) et WebSocket `/temps-reel-dessin` (C44) | En-têtes de `synchro-serveur.ts` et `session-dessin.ts` |
| C41 | API Atelier | HTTP, lots par `requestId` | En-tête d'`atelier-client.ts` |
| C33, C43 | processus enfant Node | `spawn(process.execPath, …)` | `import-auto.ts`, `acquisitions/execution.ts` |
| C17, C18 | GDAL | `execFile("gdal_translate", …)` | `derives.ts`, `exports.ts` |
| C45 | C32, C22 (tables) | Lecture des comptes de `studio_jobs` et de la file des courriels | En-tête de `studio-surveillance-db.ts` |

## 4. Appelants (qui dépend de chaque composant)

Fichiers hors composant qui importent un fichier du composant, tests exclus (liste complète dans la sortie brute).

| Composant | Appelants | Lecture |
|---|---|---|
| C01, C04 | 16 et 12 fichiers de `modules/studio` | Cœur de l'orchestration Studio ; toute extraction (B2) touche ces appelants |
| C05 | 10 fichiers de `modules/studio` | |
| C07 | 6 fichiers de `modules/studio` | |
| C12 | 8 modules d'`atelier-model/src/studio` | Cache interne au modèle |
| C15 | 18 fichiers (lib, sandbox, atelier, studio, accueil, collaboration, routes) | Base locale partagée par tous les modules |
| C09, C10, C14, C30, C35, C36, C38 | 1 appelant chacun : `sandbox/planche/Planche.tsx` | Tous les calculs hors fil de la Planche passent par `Planche.tsx`, fichier réservé à l'intégrateur : le pilote B3 en dépend |
| C08 | `atelier/nouveau/planche/Planche.tsx` et `sandbox/planche/Planche.tsx` | Deux adaptateurs pour deux modèles |
| C19 | 9 fichiers de `lib/geodata/terrain`, `acquisitions`, `db`, `routes` | Stockage partagé par le calcul terrain et les acquisitions |
| C31 | 7 modules de `sandbox-planche-model` | L'algorithme solaire est déjà partagé dans le modèle Planche (voir §5) |
| C40, C47 | aucun import | Points d'entrée : service worker et ligne de commande |

## 5. Constats utiles pour la suite de la voie B

- **Deux familles d'orchestration sans lien entre elles.** Les Workers de la Planche (C09, C10, C35 à C38) et de l'Atelier (C06, C39) ont chacun leur client ; aucun n'importe l'ordonnanceur ni le pool Studio (C01, C03). Le contrat commun du lot B1 part donc de clients indépendants, pas d'une couche déjà partagée.
- **Primitives neutres, câblage Studio à part.** Seuls C01 (ordonnanceur), C04 (empreintes) et C11 (transferts) n'importent rien de métier, même indirectement. Les autres ne le sont qu'en leur cœur : l'hôte de Worker (C02) importe `validation-messages.ts`, dont l'enveloppe `lireEnveloppe` est générique mais dont les validateurs de valeurs lisent `STUDIO_TOOL_IDS` (`@parcours/atelier-model`) ; le pool (C03, `pool-studio.ts`) importe le singleton `chargement/ressources-studio` et la table `workers/traitements` (`TRAITEMENTS_STUDIO`) ; le gestionnaire de ressources (C05) lit la liste `MOTEURS` de Studio (`chargement/moteurs.ts`), et les chargeurs de `ressources-studio.ts` chargent à la demande `VariantWorkspace` (qui importe `@parcours/atelier-model`), `Vue3DStudio` et `noyau-studio`. Pour B2, ce câblage reste dans Studio ou est injecté (table des traitements, validateurs, liste des moteurs) ; l'absence d'import direct de paquet ne suffit pas à établir la neutralité.
- **Point unique d'appel des calculs Planche.** Sept composants Planche n'ont qu'un appelant, `Planche.tsx` : un pilote sur la Planche (B3) touche ce fichier chaud.
- **Ensoleillement (B9).** La position du soleil existe deux fois : `positionSoleil` (NOAA, `sandbox-planche-model/src/soleil-l5.ts`, utilisé par C31, C35 et la vue de la Planche) et une formule de déclinaison simplifiée écrite dans la vue de l'Atelier (`atelier/nouveau/planche/vue-planche.ts`, `majSoleil`). Aucun module Studio ou GeoData n'importe `soleil-l5.ts`.
- **Serveur.** Le travailleur terrain (C47) est le seul point qui assemble C17, C18, C19, C20 et C43 ; la file des courriels (C22) et la purge (C46) ne dépendent que des tâches de compte (C34). Aucune file n'est partagée entre calcul et courriel.
