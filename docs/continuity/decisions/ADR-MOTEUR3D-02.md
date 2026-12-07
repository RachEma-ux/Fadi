# ADR-MOTEUR3D-02 — Étape 6 du noyau 3D : porter le lecteur de présentation C2 sur le lecteur générique

Statut : **Accepté** (6 décembre 2026, 22 h 49, heure suisse), par le coordinateur du projet dans le cadre de la
délégation « mode auto » du maître d'ouvrage (6 décembre 2026, 18 h 46).
Date : 6 décembre 2026 (rédaction reprise de la proposition du 4 décembre 2026).
Chantier : `moteur-3d` ([`docs/workstreams/moteur-3d/`](../../workstreams/moteur-3d/CONTEXT.md)).
Issue / PR : [#558](https://github.com/RachEma-ux/Fadi/issues/558) (noyau 3D) ; lot A0 de la voie A du
[plan exhaustif d'implémentation V1](../../../analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md) (§2).
Complète : [ADR-MOTEUR3D-01](ADR-MOTEUR3D-01.md), point 5.6 (étape 6). Ne remplace rien d'autre.
Origine : orientation adoptée par le maître d'ouvrage le 4 décembre 2026 (12 h 24, heure suisse) : porter C2 sur le noyau
commun plutôt que recréer un lecteur de présentation ; publications privées par défaut.

> **Portée.** Cette ADR redéfinit le contenu de l'étape 6 d'ADR-MOTEUR3D-01 et fixe la recette qui conditionnera la
> fusion du portage. Elle ne déplace aucun code, n'élargit pas l'étape 5 et ne lance aucun lot : le portage (lot A6) reste
> soumis à l'acceptation de cette ADR **et** à la fusion du lecteur générique (étape 5, lot A5).

## Contexte

Relevé sur `main@50a866bd` (6 décembre 2026) :

- ADR-MOTEUR3D-01 (acceptée le 3 décembre) prévoit à l'étape 6 « le premier usage nouveau : le parcours au défilement, en
  lecture seule, sur le lecteur » et refuse un quatrième moteur (option D).
- Les étapes 2 et 3 sont fusionnées : `apps/web/src/lib/moteur-3d/` contient `navigation.ts` (PR #690) et `picking.ts`,
  `ressources-gpu.ts` avec leurs tests (PR #691). Les étapes 4 (initialisation WebGL2 / WebGPU) et 5 (lecteur générique
  extrait de `modules/atelier/nouveau/vue3d/scene3d.ts`, 1 197 lignes) ne sont pas faites.
- Entre l'écriture d'ADR-MOTEUR3D-01 (28 novembre) et son acceptation, le lot C2 a livré un lecteur de présentation complet :
  - `apps/web/src/modules/sandbox/planche/lecteur-presentation.tsx` (470 lignes) : three.js importé directement,
    `GLTFLoader` et `MeshoptDecoder` chargés à la demande, `EffectComposer` (halo et grain), son par plan (`Audio`) ;
  - le modèle pur `packages/sandbox-planche-model/src/lecteur-presentation.ts` (plan de vol, progression unique,
    amortissement, touches, décomposition GLB, passage au repère glTF) ;
  - la page publiée `apps/web/src/modules/sandbox/presentation/PagePresentation.tsx` et le lecteur hors ligne
    `lecteur-hors-ligne.tsx` ;
  - la publication par jeton `apps/api/src/routes/sandbox-presentations.ts` ;
  - les recettes `planche-scene-presentation.mjs`, `planche-lecteur-presentation.mjs`,
    `planche-ambiance-presentation.mjs`, `planche-publier-presentation.mjs`.
- Ce lecteur est, de fait, un rendu three.js de plus. Construire un autre parcours au défilement à l'étape 6 créerait la
  copie que l'option D d'ADR-MOTEUR3D-01 refuse.
- Aucune lecture de la préférence « mouvement réduit » (`prefers-reduced-motion`) n'existe dans le lecteur actuel
  (recherche vide dans `lecteur-presentation.tsx` et `sandbox/presentation/`).

## Options examinées

- **Option A — étape 6 telle qu'écrite** : un nouveau parcours au défilement sur le lecteur générique, à côté du lecteur
  C2. Refusée : deux lecteurs de présentation coexisteraient, contrairement à l'objectif d'ADR-MOTEUR3D-01.
- **Option B — élargir l'étape 5** pour que le lecteur générique couvre d'emblée tout C2 (GLB compressé, matières,
  ambiance, son, hors ligne). Refusée : l'étape 5 touche le cœur de la 3D de l'Atelier et doit rester à comportement
  inchangé, mesures comprises ; l'élargir mêlerait deux risques dans une même PR.
- **Option C — porter le lecteur C2 existant sur le lecteur générique, avec un adaptateur Planche** pour ce qui est propre
  à la présentation. Retenue.

## Décision et responsable

Option C. Responsable : chantier `moteur-3d` (voie A) ; décision : coordinateur du projet, par délégation du maître
d'ouvrage.

1. L'étape 6 d'ADR-MOTEUR3D-01 devient : **porter le lecteur C2 existant sur le lecteur générique de l'étape 5**,
   comportement inchangé, en lecture seule. Le lecteur C2 devient le premier consommateur « présentation » du noyau ; aucun
   autre parcours au défilement n'est créé.
2. **Porte C2 sur A5** : le portage (lot A6) ne commence qu'après la fusion du lecteur générique (lot A5) et
   l'acceptation de cette ADR.
3. **L'étape 5 n'est pas élargie.** Elle livre le lecteur générique d'ADR-MOTEUR3D-01 (lots, caméras perspective et
   parallèle, orbite, cadrage, point de vue lu et rejoué, projection à l'écran, rendu à la demande, capture). Ce que C2
   demande en plus vit dans un **adaptateur Planche** (`modules/sandbox/planche/`), hors de `lib/moteur-3d/`, ou fait
   l'objet d'une décision à part :

| Besoin C2 | Où il va |
|---|---|
| Lecture GLB compressé (meshopt) | Adaptateur Planche (chargement) ; le noyau reçoit des maillages génériques. Un chargeur GLB dans le noyau demande une décision à part |
| Matières, textures, ciel, ombres, halo et grain (`EffectComposer`) | Adaptateur Planche, jusqu'aux profils de rendu (lot A13, extension 10) |
| Plan de vol, progression unique, amortissement | Modèle pur existant (`sandbox-planche-model`) ; le noyau reçoit des états de caméra |
| Son par plan | Adaptateur Planche |
| Défilement, doigt, boutons, clavier | Navigation du noyau (`lib/moteur-3d/navigation.ts`) et commandes C2 dans l'adaptateur |
| Lecteur hors ligne | Empaquetage C2 inchangé, compatible avec les composants partagés ; empaqueter le noyau demande une décision à part |
| Publications existantes | Inchangées : mêmes jetons, mêmes copies figées, mêmes droits |

4. **Publication privée par défaut** : lecture par le propriétaire et les membres autorisés, sous les permissions
   effectives (l'appartenance à une organisation ne suffit pas) ; public seulement sur décision explicite du maître
   d'ouvrage. La révocation coupe le lien en ligne, pas un fichier hors ligne déjà téléchargé.
5. La préférence « mouvement réduit », absente du lecteur sur `main@50a866bd`, relève du lot C2 distinct A6b, déjà
   réalisé par Dot (item 104 de sa série 13, échanges de l'issue #692) : il n'est pas refait. Le portage ne l'introduit
   pas lui-même ; s'il est intégré à `main` avant A6, la recette de compatibilité le vérifie aussi.
6. Le noyau garde les règles d'ADR-MOTEUR3D-01 : aucun import de `modules/*`, three.js chargé à la demande, maillages
   génériques. L'adaptateur Planche importe le noyau ; jamais l'inverse.

## Recette de compatibilité (condition de fusion du portage A6)

- GLB compressé, versions complète et allégée : mêmes plans, mêmes triangles affichés, même cadrage.
- Matières et textures : mêmes couleurs, même ciel, mêmes ombres en version complète ; version allégée identique.
- Plans de vol : mêmes caméras à progression égale (écart mesuré et consigné), même ordre, plan sauté et signalé inchangé.
- Son : mêmes sons par plan, coupé au départ.
- Navigation : défilement, doigt, boutons et clavier ; préférence « mouvement réduit » respectée si A6b est intégré.
- Fluidité : bascule complète / allégée au même seuil (`IMAGES_PAR_SECONDE_MIN`).
- Lecteur hors ligne : un fichier produit avant le portage s'ouvre ; un fichier produit après aussi.
- Publications existantes : un lien créé avant le portage s'ouvre à l'identique.
- Recettes `planche-scene-presentation`, `planche-lecteur-presentation`, `planche-ambiance-presentation`,
  `planche-publier-presentation` vertes **sans modification de leurs attentes**.
- `window.fadiMesures3D` inchangé ; appels de dessin et triangles du P.118 complet (recette `atelier-nouveau`) identiques
  avant et après (308 et 69 128 au 6 décembre 2026). Les 24 appels cités par ADR-MOTEUR3D-01 sont ceux du banc
  synthétique du lot 0 (scène équivalente P.118, `docs/atelier/p0-mesures.md` §2), pas du P.118 complet.
- three.js absent du paquet principal ; `check-module-deps` et `check-frontieres` verts.

## Justification

- Un seul lecteur de présentation au lieu de deux : l'objectif d'ADR-MOTEUR3D-01 (aucun quatrième moteur) est tenu.
- L'étape 5 garde un périmètre vérifiable par les mesures existantes ; les besoins propres à C2 sont listés, rangés hors
  du noyau et suivis dans la matrice de convergence (`docs/workstreams/moteur-3d/STATUS.md`).
- Les publications déjà distribuées ne changent pas : la recette le prouve avant fusion.

## Conséquences et limites

- Le lot A6 dépend de A5 (cette ADR est acceptée) ; A5 dépend de A4.
- Un adaptateur Planche s'ajoute à `modules/sandbox/planche/` ; `Planche.tsx` n'est pas touché par cette ADR (le portage
  dira s'il doit l'être, en accord avec l'intégrateur du fichier).
- Un chargeur GLB, des profils de rendu ou l'empaquetage hors ligne du noyau demandent chacun une décision distincte.
- Studio et l'Atelier ne s'importent toujours pas (ADR-STUDIO-NAV-01).

## Vérifications / références

- `ls apps/web/src/lib/moteur-3d/` sur `main@50a866bd` : `navigation.ts`, `picking.ts`, `ressources-gpu.ts` et tests.
- `grep -n "^import" apps/web/src/modules/sandbox/planche/lecteur-presentation.tsx` : `three` importé directement.
- `grep -rn "reduced-motion" apps/web/src/modules/sandbox/planche/lecteur-presentation.tsx apps/web/src/modules/sandbox/presentation/` : vide.
- Proposition source : `analyses/concepts/ADR-MOTEUR3D-02-proposition.md` (fichiers du projet, 4 décembre 2026) ;
  matrice de convergence : 3D Engine et Compute Engine V3, §9.6.
- Contrôles : `node scripts/check-continuity.mjs --changed-base origin/main`.
