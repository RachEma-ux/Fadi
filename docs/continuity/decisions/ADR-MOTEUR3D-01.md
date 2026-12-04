# ADR-MOTEUR3D-01 — Noyau 3D partagé de la web app

Statut : **Accepté** (3 décembre 2026).
Date : 28 novembre 2026.
Chantier : `moteur-3d` ([`docs/workstreams/moteur-3d/`](../../workstreams/moteur-3d/CONTEXT.md)).
Issue / PR : [#558](https://github.com/RachEma-ux/Fadi/issues/558) ; [#559](https://github.com/RachEma-ux/Fadi/pull/559) (étape 1).
Demande : maître d'ouvrage, 28 novembre 2026 (23 h 26, heure suisse) : « Dits moi la meilleure façon de faire pour sortir
le cœur 3D de l'Atelier pour le partager que d'en créer un quatrième », puis accord pour l'étape 1 (23 h 29 : « Oui »).

> **Portée.** Cette ADR décide **où** vit le code 3D commun et **dans quel ordre** il y arrive. Elle ne déplace aucun code,
> ne change aucun comportement et ne remplace aucune décision Atelier (`docs/atelier/decisions.md`), Planche ou Studio
> (ADR-STUDIO-NAV-01 reste entière : Studio et l'Atelier ne s'importent toujours pas).

## Contexte

Relevé sur `main@0510cf7` :

- **Trois rendus 3D three.js** coexistent : l'Atelier (`modules/atelier/nouveau/vue3d/scene3d.ts`, 1 197 lignes, et
  `Vue3D.tsx`), Studio (`modules/studio/vue3d/Vue3DStudio.tsx`, 1 497 lignes, et ses fichiers purs `picking.ts`,
  `ressources-gpu.ts`, `scene-rendu.ts`, `moteur-3d.ts`) et la Planche du Sandbox (`modules/sandbox/planche/vue-planche.ts`,
  2 439 lignes). S'y ajoute la visionneuse autonome de la Planche (`packages/sandbox-planche-model/src/visionneuse.ts`,
  WebGL sans three.js).
- **La frontière fabrique des copies** : `modules/atelier/nouveau/navigation.ts` et `modules/sandbox/navigation.ts`
  (navigation D-157) sont identiques, ligne pour ligne.
- `scene3d.ts` dépend de l'Atelier (`etat-ui`, `navigation`, `ModeleAtelier`) et tient une variable globale
  `sceneActive` : il n'est pas réutilisable tel quel.
- Un nouvel usage est demandé : un parcours où le défilement fait avancer la caméra d'une vue enregistrée à l'autre, avec
  des objets cliquables pour les inspecter, à placer à plusieurs endroits de l'application.

## Options examinées

- **Option A — un paquet `packages/moteur-3d`.** Refusée : la règle « modèle pur » de `scripts/frontieres.json` interdit
  `three` dans `packages/*`.
- **Option B — un point d'entrée public dans `modules/atelier`** (`interfacesPubliques`). Refusée : Studio, le Sandbox et
  GeoData n'importent pas l'Atelier ; ouvrir l'Atelier à Studio contredirait ADR-STUDIO-NAV-01, et le noyau resterait
  la propriété d'un module.
- **Option C — un dossier partagé `apps/web/src/lib/moteur-3d/`, verrouillé par une règle de frontière.** Retenue.
  `lib/` n'est pas un module : l'Atelier, Studio et le Sandbox importent déjà `lib/` ; le précédent existe
  (`lib/sites/menu-sites.tsx`, partagé par le Sandbox et GeoData).
- **Option D — un quatrième moteur pour le parcours au défilement.** Refusée : elle ajouterait une copie de plus.

## Décision et responsable

Option C. Le maître d’ouvrage a validé le 3 décembre 2026 le principe d’un noyau 3D commun à l’Atelier, Studio et Planche. Cette acceptation ne vaut pas lancement des étapes 2 à 6.

1. Le code 3D commun de la web app vit dans `apps/web/src/lib/moteur-3d/`.
2. Ce dossier **n'importe** aucun `modules/*`, aucune `routes/*`, ni `lib/api`, `lib/auth-context`, `lib/access` : règle
   `lib/moteur-3d` de `scripts/frontieres.json`, appliquée par `check-module-deps` (`npm run typecheck`) et testée par
   `scripts/check-frontieres.test.mjs`.
3. Il dépend de `three` seulement : ni React, ni type de l'Atelier, de Studio ou de la Planche. Il reçoit des **maillages
   génériques** (identifiant, positions, triangles, couleur, opacité, groupe) ; la géométrie reste calculée par les
   paquets (`maillageObjet` de `@parcours/atelier-model`, etc.).
4. three.js reste chargé à la demande : le noyau n'est importé que par des fichiers eux-mêmes chargés à la demande
   (`lazy` de `AtelierNouveau.tsx`, `chargement/ressources-studio.ts`, `PageSandbox.tsx`).
5. Les pièces y arrivent **une par une**, une PR chacune, comportement inchangé, dans cet ordre :
   1. cette ADR et la règle de frontière (aucun code déplacé) ;
   2. la navigation (`navigation.ts`, copie identique Atelier / Sandbox) ;
   3. la table de désignation triangle → objet et la libération des ressources GPU (`studio/vue3d/picking.ts`,
      `ressources-gpu.ts`, avec leurs tests) ;
   4. la création du moteur WebGL2, WebGPU en option avec repli déclaré (Atelier `initialiser`, Studio `moteur-3d.ts` ; la
      règle F.1-01 reste un paramètre de Studio) ;
   5. le lecteur de scène extrait de `scene3d.ts` (lots groupés, caméras perspective et parallèle, orbite, cadrage, point de
      vue lu et rejoué, projection à l'écran, rendu à la demande, capture PNG) ; `Scene3D` compose le lecteur et garde ses
      méthodes publiques et `window.fadiMesures3D` à l'identique ;
   6. le premier usage nouveau : le parcours au défilement, en lecture seule, sur le lecteur.
6. **Restent dans leur module** : pour l'Atelier, le calcul des maillages et son cache, coupes et chapeaux, éclatés,
   visite à hauteur d'œil, manipulateur et pousser / tirer, références externes, Planches posées en 3D, ombres et
   instrumentation de recette ; pour Studio, la scène incrémentale (`scene-rendu.ts`, instanciation), les surfaces libres
   et les scènes ; pour la Planche, la vue et ses outils (inférences, triade, loupe).

Chaque étape attend l'accord du maître d'ouvrage avant d'être engagée.

## Justification

- C'est le seul emplacement que les trois modules peuvent importer sans contredire `frontieres.json` ni ADR-STUDIO-NAV-01.
- Le verrou dans `frontieres.json` empêche le couplage de revenir : le noyau ne peut pas dépendre d'un module.
- Les pièces retenues sont déjà sans dépendance à un modèle métier (navigation, `picking.ts`, `ressources-gpu.ts`) ou le
  deviennent en recevant des maillages génériques.
- L'ordre va du plus sûr (copie identique) au plus délicat (lecteur de scène), chaque étape protégée par les tests
  existants.

## Conséquences et limites

- Une fois l'étape 2 faite, une correction de navigation se fait une seule fois pour l'Atelier et le Sandbox.
- L'étape 5 touche le cœur de la 3D de l'Atelier : elle doit garder le même nombre d'appels de dessin sur le projet P.118
  (1 199 → 24, mesuré au lot 3b) et les mêmes mesures `window.fadiMesures3D`.
- Le constructeur de lots du noyau part de celui de l'Atelier (reconstruction complète). La scène incrémentale de Studio,
  plus avancée, n'est pas reprise ici ; la remplacer demandera une décision distincte.
- Studio et l'Atelier ne s'importent toujours pas : ils partagent seulement `lib/moteur-3d`.
- WebGPU reste optionnel, comme aujourd'hui.

## Vérifications / références

- `diff apps/web/src/modules/atelier/nouveau/navigation.ts apps/web/src/modules/sandbox/navigation.ts` : vide.
- `scripts/frontieres.json` : `modelePur.paquetsInterdits` contient `three` ; règles `web.regles` pour Studio, Atelier,
  Sandbox, GeoData ; nouvelle règle `lib/moteur-3d`.
- `window.fadiMesures3D` : 62 lectures dans 5 recettes (`apps/web/e2e/atelier-nouveau.mjs`, `atelier-canevas.mjs`,
  `atelier-complements.mjs`, `parcours-scenario.mjs`, `planche-lot-7.mjs`).
- Contrôles de la PR : `node scripts/check-module-deps.mjs`, `node --test scripts/check-frontieres.test.mjs`,
  `node scripts/check-continuity.mjs`.
