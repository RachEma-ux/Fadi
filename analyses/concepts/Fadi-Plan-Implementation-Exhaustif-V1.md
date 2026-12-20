# Fadi — Plan exhaustif d'implémentation V1

| Référence | Valeur |
|---|---|
| Version | 1.0, 4 décembre 2026 (demande de Roch, 12 h 38) |
| Sources | 3D Engine et Compute Engine V3, Audit Compute V2 (C01–C34), GeoData V3, Plan d'intégration transversal V2, ADR-MOTEUR3D-02 (proposition), feuilles de route des familles (`analyses/familles/`), C2 Note 1, liste des lots restants du 4.12 |
| État du dépôt | `main@7fbeee29` |
| Statut | Plan de réalisation. **Il n'autorise aucun lot** : chacun reçoit sa validation (maquette ou décision dans le chat de projet) puis l'Ok du coordinateur avant push (règles du projet) |

## 0. Conventions

- **Charge** en unités des feuilles de route : S = 1, M = 2, L = 4, XL = 8 (une unité ≈ une PR moyenne d'un fil, recette comprise). Estimations, à recaler après les premiers lots.
- **Fiche de lot** : responsable, fichiers, dépendances bloquantes, travaux indépendants, livrables, charge, preuves, risques (plan transversal V2, §5). Les tableaux ci-dessous en donnent l'essentiel ; la fiche complète est écrite par le fil au moment de demander l'autorisation.
- **Portes** : M = maquette validée ; D = décision écrite (ADR ou point du chat) ; R = recette e2e verte et ajoutée à la CI ; Q = qualification (données, droits, mesures) ; T = tests d'indépendance et de frontières verts.
- **Règles constantes** : privé par défaut ; préservation des interfaces ; exécution proportionnée ; aucune donnée fabriquée ; une PR à la fois sur les fichiers chauds (plan transversal V2, §6) ; recette ajoutée aussi à `E2E_DEFAUT` quand elle entre à la CI.
- **Responsables** : fils existants quand ils existent ; « fil à ouvrir » sinon (le coordinateur décide).

## 1. Phasage global

| Phase | Contenu | Porte de sortie |
|---|---|---|
| **P0 — Cadrage** (maintenant) | ADR-MOTEUR3D-02 ; CE-00 ; G00-G02 ; fiches des lots de P1 ; vérification des données P.118 | ADR-02 décidée ; rapport CE-00 ; matrice ArchiMap et registre des sources ; données P.118 qualifiées |
| **P1 — Socles** | Noyau 3D étapes 2 à 5 ; CE-01, CE-02 ; contrats K1-K5 et G25 ; F17 lot 0 ; familles en cours | Lecteur générique dans `lib/moteur-3d/` ; contrat Compute validé ; contrats d'échange v1 |
| **P2 — Premiers usages** | Étape 6 (portage C2) ; CE-03, CE-05, CE-06 ; G03-G09, G23 ; S01-S02 (interface et études) ; ensoleillement partagé | C2 sur le noyau, recette de compatibilité verte ; premiers jeux HCP publiés ; cartes Studio ouvertes |
| **P3 — Analyses et SIG** | Étapes 7, 8 ; CE-04, CE-07 (pilote P.118) ; G10-G16 ; S03-S04 ; P01 progressif | Terrain et bâti multiéchelle ; analyses qualifiées ; P.118 étapes 01 à 05 démontrées |
| **P4 — Expériences** | Étapes 9 à 13 ; G17-G22, G24 ; CE-08 | Visite, designer, IA ; P.118 étapes 06 à 10 |
| **P5 — Publication et parité** | Étape 14 ; V01-V03 ; matrice ArchiMap close | Parité recettée ou blocages qualifiés ; démonstrateur P.118 complet |

Total estimé (hors familles Planche) : environ **290 unités** ; familles Planche restantes : environ **330 unités** (somme des feuilles de route). Les voies avancent en parallèle (§7).

## 2. Voie A — 3D Engine

Responsable : chantier `moteur-3d` (fil à ouvrir), sauf mention. Chaque étape : une Issue, une branche courte, une PR, comportement inchangé sauf mention ; porte T à chaque PR.

| ID | Lot | Fichiers principaux | Bloquant | Livrables et preuves | Charge | Risques |
|---|---|---|---|---|---|---|
| A0 | ADR-MOTEUR3D-02 : étape 6 = portage C2 | `docs/continuity/decisions/ADR-MOTEUR3D-02.md` | — | ADR acceptée (D) | S | Aucun |
| A1 | Matrice de convergence tenue à jour | `docs/workstreams/moteur-3d/` | — | Matrice (3D V3 §9.6) dans STATUS | S | — |
| A2 | Étape 2 : navigation commune | `atelier/nouveau/navigation.ts`, `sandbox/navigation.ts` → `lib/moteur-3d/navigation.ts` | Accord | Une copie supprimée ; recettes Atelier et Planche vertes | S | Familles touchant la navigation |
| A3 | Étape 3 : désignation triangle → objet, ressources GPU | `studio/vue3d/picking.ts`, `ressources-gpu.ts` → `lib/moteur-3d/` | A2 | Tests déplacés, Studio inchangé | M | Studio en cours |
| A4 | Étape 4 : initialisation WebGL2, WebGPU optionnel avec repli déclaré | Atelier `initialiser`, `studio/vue3d/moteur-3d.ts` | A3 | Règle F.1-01 en paramètre de Studio ; repli testé | M | Contextes perdus |
| A5 | Étape 5 : lecteur générique extrait de `scene3d.ts` | `atelier/nouveau/vue3d/scene3d.ts` → `lib/moteur-3d/lecteur.ts` | A4 | `Scene3D` compose le lecteur ; `window.fadiMesures3D` et P.118 (24 appels de dessin) identiques | L | Recettes Atelier (62 lectures de fadiMesures3D) |
| A6 | Étape 6 : portage du lecteur C2 | `sandbox/planche/lecteur-presentation.tsx`, adaptateur Planche | A5, A0 | Recette de compatibilité ADR-02 (GLB, matières, plans de vol, son, navigation, hors ligne, liens publiés) | L | Publications existantes |
| A6b | C2 : préférence « mouvement réduit » dans le lecteur (si absente) | `lecteur-presentation.tsx` | — (fil C2) | Recette | S | — |
| A7 | Planche : primitives communes dans `vue-planche.ts` | `sandbox/planche/vue-planche.ts` | A2-A4, D | Inférences, triade, loupe inchangées | L | Fichier le plus chaud du dépôt |
| A8 | Studio : primitives communes sans perdre le rendu incrémental | `studio/vue3d/Vue3DStudio.tsx`, `scene-rendu.ts` | A3-A4, D | Mesures PERF Studio inchangées | M | Instanciation |
| A9 | Visionneuse Planche : garder ou converger | `sandbox-planche-model/src/visionneuse.ts` | Q | Décision documentée | S | — |
| A10 | Extension 7 : intégration SIG / terrain multiéchelle | `lib/moteur-3d/`, adaptateur GeoData, `geodata/carte/moteur-maplibre.ts` | A5, K1, B2 | Parcelle et BIM positionnés (points de contrôle) ; tuilage ; MapLibre conservé | XL | Précision, profondeur |
| A11 | Extension 8 : surcouches et diagrammes interactifs | `lib/moteur-3d/superpositions.ts` | A10, résultats qualifiés | Légendes, plages, provenance | L | — |
| A12 | Extension 9 : visite virtuelle (libre, guidée, niveaux, collisions) | `lib/moteur-3d/navigation-immersive.ts`, graphe de navigation (modèle pur) | A5, espaces BIM | Collisions, changements de niveau, sortie ; pas de certification d'accessibilité | XL | Escaliers, portes |
| A13 | Extension 10 : profils de rendu (technique, analytique, architectural, cinématique) | `lib/moteur-3d/profils.ts` ; reprend ambiance C2 et F12 | A5, budgets | Aucune régression CAO par défaut | L | Performance mobile |
| A14 | Extension 11 : services paramétriques | Paquets métier ; F18 | ~~Contrats géométriques~~ **levé** le 20.12.2026 par [CG v1.0](../../docs/workstreams/moteur-3d/CONTRATS-GEOMETRIQUES.md) (adopté par le coordinateur). A14.1 (conformité) et A14.2 (traçabilité) livrés sur `claude/project-thread-6oy8qh-f18-angles` avec le correctif d'angle E1 ; A14 clos à la fusion de cette branche ; A14.3 au backlog (décision à prendre) | Variantes reproductibles, conformes à CG v1 (§12) | L | Recouvrement F18 |
| A15 | Extension 12 : agent spatial IA | F23 (`mcp-planche.ts`, `agents-mcp.ts`) | F23 lots 4-5 | Traçabilité, aperçu, refus | L | Droits |
| A16a | Extension 13a : designer de présentation | Plan de vol C2, `liste-scenes.tsx` (F14) | A6, F14 lots 2-4 | Parcours produit sans code | L | — |
| A16b | Extension 13b : designer de visite | A12 | A12, A6 | Visite guidée produite sans code | L | — |
| A17 | Extension 14 : publication interactive | `routes/sandbox-presentations.ts` étendu | A16a | Privé par défaut, révocable, mobile | M | Fuite de données |

Charge voie A : environ 70 unités.

## 3. Voie B — Compute Engine

Responsable : chantier Compute (fil à ouvrir). CE-00 en lecture seule, autorisé dès maintenant.

| ID | Lot | Contenu | Bloquant | Livrables et preuves | Charge | Risques |
|---|---|---|---|---|---|---|
| B0a | CE-00 : inventaire | C01–C34 + recherche des mécanismes non recensés (minuteries, files, workers dédiés) | — | Matrice complétée | M | — |
| B0b | CE-00 : graphe des dépendances | Appels et imports entre composants | — | Graphe | S | — |
| B0c | CE-00 : algorithmes réellement utilisés | Par module | — | Liste | S | — |
| B0d | CE-00 : mesures de référence | Workers simultanés, mémoire, cache, temps, P.118 | Q (appareils, données) | Mesures reproductibles | M | Variabilité |
| B0e | CE-00 : serveur | Reprise après panne, concurrence, délais, charge, connexions PostgreSQL | Accès préprod en lecture | Rapport | M | VPS non joignable depuis le cloud |
| B0f | CE-00 : couverture de tests | Comportements testés, lacunes | — | Rapport | S | — |
| B1 | CE-01 : contrat et frontières | Tâche, résultat, révision, priorités, erreurs ; navigateur / serveur ; règle de frontière | B0 validé, D | Décision écrite ; règle dans `frontieres.json` | M | — |
| B2 | CE-02 : primitives neutres de Studio | `ordonnanceur.ts`, `hote-worker.ts`, `pool-studio.ts`, `transferts.ts` → emplacement décidé en B1 | B1 | Tests de caractérisation identiques | L | Studio |
| B3 | CE-03 : pilote Sandbox | Réduction ou scan hors fil (`reduction-hors-fil.ts`, `murs-scan-hors-fil.ts`) sur B2 | B2 | Annulation, résultat tardif, délai, mémoire comparés | M | Fichiers Planche |
| B4 | CE-04 : noyaux et cycle de vie | OCCT Atelier/Studio, Manifold Atelier/Sandbox | B2 | Tests exacts et maillés | L | Sémantique exact / maillé |
| B5 | CE-05 : exécution durable serveur | Files PostgreSQL (exports terrain, outbox, jobs Studio C32) | Qualification : B0 ; implémentation : B1 + D | Crash, bail, idempotence, droits testés | L | Charge du VPS |
| B6 | CE-06 : artefacts et caches | Clés de révision, droits, quotas, purge ; Dexie, stockage terrain, S3 | Qualification : B0 ; implémentation : B1 + D | Tests de restauration | L | Données privées |
| B7 | CE-07 : pilote P.118 | Analyse ou import lourd | B2-B6, données P.118 | Interface réactive, gains mesurés | L | Données |
| B8 | CE-08 : extension progressive | SIG, BIM, visites, publication, économie | B7 | Par module, sur autorisation | XL | — |
| B9 | Ensoleillement partagé | Primitives solaires (`soleil-l5.ts`, NOAA, masques) en un algorithme pour GeoData, Studio, Planche | B1, F17 lot 0 | Une implémentation, trois contextes testés | L | Précision |

Charge voie B : environ 50 unités.

## 4. Voie C — GeoData (projet GeoData)

Responsable : projet GeoData (fusionne aussi sur `main`). Règles : ADR-GEODATA-01/02, tests d'indépendance, attributs qualifiés, absence ≠ zéro, HCP prioritaire au Maroc. Fichiers principaux : `apps/web/src/modules/geodata/`, `packages/geodata-model/`, `apps/api/src/routes/geodata/`, `apps/api/src/lib/geodata/`.

| ID | Lot | Contenu | Bloquant | Preuves | Charge |
|---|---|---|---|---|---|
| G00 | Audit Fadi et ArchiMap | Inventaire nominatif d'ArchiMap par accès légitime ; actualisation de l'audit `main` | — | Rapport sourcé | M |
| G01 | Matrice de conformité exhaustive | 140 exigences + compléments, statut E/P/R/N/I/D, test par exigence | G00 | Matrice | M |
| G02 | Registre des sources et qualification juridique | Licences, droits par usage (Mubawab, Avito, ANCFCC, baromètres) | G00 | Registre ; avis juridiques ; source à droits inconnus bloquée | M |
| G03 | Connecteurs et acquisition | OGC, STAC, REST, fichiers ; quotas, reprises | G02, B5 (lourd) | Connecteurs recettés | XL |
| G04 | Normalisation et prétraitements | CRS, unités, géométries, dédoublonnage, tuilage | G03 | Originaux et dérivés distincts | L |
| G05 | Gestion des couches | Groupes, opacité, filtres, compositions | — | Recette interface | M |
| G06 | Styles et représentations | Classes, palettes, légendes, styles partagés | G05 | Recette | M |
| G07 | Sélection et mesures | Adresse, coordonnées, cadastre, dessin, tampons | — | Recette | M |
| G08 | Statistiques territoriales | Surfaces, densités, ratios, évolutions | G04 | Valeurs vérifiées sur zones témoins | L |
| G09 | Topographie | Courbes, pentes, profils, MNT/MNS (reprend `terrain/traitement.ts`) | — (2D) ; A10 (rendu relief) | Contrôle qualité | L |
| G10 | Contexte 3D | Bâti, routes, végétation, modèles importés | A5, A10, B1 | Positionnement contrôlé | XL |
| G11 | Solaire | Course, ombres, durée, irradiation | B9 | Étalons | L |
| G12 | Vent | Roses, zones exposées ; simulation qualifiée (LBM/CFD) | B5, Q scientifique | Domaine de validité déclaré | XL |
| G13 | Climat et confort thermique | Profils, UTCI, îlots de chaleur | B5, Q | Idem | XL |
| G14 | Visibilité | Isovistes, vues du ciel, lignes de visée | B1, A11 | Étalons | L |
| G15 | Mobilité et accessibilité | Isochrones, réseau, transports | G03, Q données | Étalons | L |
| G16 | Acoustique et environnement | Nuisances simplifiées, couverture végétale, risques | Q | « Non réglementaire » affiché | L |
| G17 | Diagrammes | Générateur paramétrique (réutilise C2 volet D pour la sortie) | A11 | Gabarits recettés | L |
| G18 | Explode et Stacking | Éclatement et superposition de couches | A11 | Recette | M |
| G19 | Caméras et compositions | Vues enregistrées (orchestration au 3D Engine) | A5 | Recette | M |
| G20 | Imports et exports | Formats qualifiés (encodeurs neutres réutilisés de Studio et Planche) | B1 | Allers-retours | L |
| G21 | Fabrication numérique | Découpe laser, impression 3D (réutilise F22) | F22 | Recette | M |
| G22 | Rapports GeoData | Rapport territorial d'une zone, privé par défaut | G08-G16 selon contenu | Rapport recetté | L |
| G23 | Données démographiques | HCP / RGPH en priorité, WorldPop, GHSL | G02 | Jeux publiés et sourcés | L |
| G24 | Données économiques et immobilières | Fiscales, prix, annonces autorisées seulement | G02 | Jeux qualifiés | L |
| G25 | Contrats GeoData → Studio | `geodata.reference-site/1` étendu, versionné | G00-G02 | Contrat qualifié avant consommation | M |
| V01 | Validation parité ArchiMap | Chaque exigence recettée ou blocage qualifié | G01-G24 | Matrice close | L |
| V02 | Validation chaîne complète | GeoData → Studio → Parcours sur P.118 | S04, P01 | Démonstration | M |
| V03 | Validation performances | Mesures avant / après | B0d | Rapport | M |

Charge voie C : environ 115 unités.

## 5. Voie D — Studio, Parcours et contrats

Fichiers : `apps/web/src/modules/studio/console/cartes.ts`, `studio/domaines/definitions.ts`, modules Parcours. Les quatre domaines et la carte Sandbox existants sont préservés ; les 21 étapes Parcours V5 ne sont pas renumérotées.

| ID | Lot | Contenu | Bloquant | Preuves | Charge |
|---|---|---|---|---|---|
| K1 | Contrat GeoData → Atelier / Planche | Site, terrain, contexte, repères (étend C3 étape 1) | G25 en cohérence | Contrat versionné, test aller-retour | M |
| K2 | Contrat Atelier / Planche → Studio | Modèle, variantes, surfaces, quantités (métrés F11) | — | Contrat | M |
| K3 | Contrat Studio → Atelier / Planche | Programme, contraintes, recommandations | S01 | Contrat | M |
| K4 | Contrat Atelier / Planche → Parcours | Modèles et livrables validés | — | Contrat | S |
| K5 | Contrat Studio → Parcours | Études et conclusions validées (§45) | S01, S02 | Contrat | S |
| S01 | Carte « Analyse du Site de Projet » | Interface et études (sans 3D d'abord), puis données G25, calculs B1, vues A11 | M ; données : G25 | Recette | XL |
| S02 | Carte « Analyse Économique » | Démographie, besoins, demande, marché, programmation, rentabilité (VAN, TRI), scénarios | M ; données : G23, G24 | Hypothèses déclarées | XL |
| S03 | Interaction des cartes | Programme ↔ site, scénarios comparés | S01, S02 | Recette | L |
| S04 | Contrats Studio → Parcours | Mise en œuvre de K5 | K5 | Recette | M |
| P01 | Intégration Portfolio | Progressive, à partir des résultats déjà validés | K4, K5 au fil de l'eau | Portfolio versionné | L |

Charge voie D : environ 45 unités.

## 6. Voie E — Familles Planche (lots restants au 4.12)

Responsables : fils de famille existants. Ordre interne : celui de chaque feuille de route. La colonne « Lien » indique le rapport avec les concepts.

| Famille | Lots restants | Charge estimée | Lien avec les concepts |
|---|---|---|---|
| F02 Modification | 6 plier, R | 5 | — |
| F03 Surfaces libres | 3 échanges, R | 3 | G20 (formats) |
| F04 Solides | 2, 3, 4 (4 : recalcul hors fil) | 6 | B3, B4 (lot 4 = candidat Compute) |
| F05 Sélection, composants | 2 à 6 | 10 | — |
| F07 Architecture | 3, 4 (en cours), 5, 6, 7, 8a, 8b, R | 26 | A12 (escaliers, rampes pour la visite) |
| F08 Bois, agencement | 1 à 9 | 45 | — |
| F09 Site, terrain | 2 (fin), 3 à 9, R | 36 | K1, G09, G10 (lot 9 : contexte depuis GeoData) |
| F10 Cotation, plans 2D | 3, 4, 5 | 8 | C2 volet D |
| F11 Métrés | R, 2 à 7 | 18 | K2 (quantités vers Studio), S02 (chiffrage) |
| F12 Matières | 2 à 7 | 18 | A13 (profils), KTX2 |
| F14 Scènes | 2, 3, 4, R | 9 | A16a (designer) |
| F15 Import-export | 3, 4, 5, 6, 7, R | 18 | G20, A5 (glTF) |
| F16 BIM | 2 à 5 | 10 | K2, K4 (IFC) |
| F17 Analyses | 0, 3 à 7, R | 31 | B9 (ensoleillement partagé), G11, G13 |
| F18 Paramétrique | 2 à 6 | 20 | A14 |
| F20 Interface | 1 à 4 | 9 | — |
| F21 Réseaux | 1 à 4, R | 11 | — |
| F22 Fabrication | 2, 3, 4 | 10 | G21 |
| F23 IA | 4, 5 ; 6 conditionnel ; 7 ultérieur | 8 (+ 6, 7) | A15 |
| C2 Documentation | volet D 5 à 8 | 20 | G17 (sorties de diagrammes) |
| Cas 4 | C3 étapes 2 à 8 ; C5 (20 entrées) | 50 | K1, G07 (parcelle), A17 (C5 partage) |

Charge voie E : environ 330 unités (estimation tirée des feuilles de route).

## 7. Ordonnancement et parallélisme

- **Maintenant (P0)** : A0, A1 ; B0a à B0f ; G00 à G02 ; fiches de A2 à A5 ; voie E continue ; vérification des données P.118.
- **Ensuite (P1)** : A2 → A3 → A4 → A5 en série (un fichier chaud à la fois) ; B1 dès la validation de B0, puis B2 ; K1 à K5 rédigés ; G25 ; F17 lot 0 ; S01 et S02 en interface et études sans 3D.
- **Puis (P2)** : A6 (si A0 acceptée), A6b ; B3, B5, B6 (implémentation après B1) ; G03 à G09, G23 ; B9 ; S01-S02 avec données.
- **Puis (P3)** : A7, A8, A10, A11 ; B4, B7 ; G10 à G16 ; S03, S04 ; P01 au fil de l'eau.
- **Puis (P4)** : A12 à A16b ; G17 à G22, G24 ; B8.
- **Enfin (P5)** : A17 ; V01 à V03.

Contraintes de parallélisme : au plus trois PR en CI à la fois (règle de la veille) ; un seul lot à la fois sur un fichier chaud (`vue-planche.ts`, `Planche.tsx`, `registre-sandbox.ts`, `messages.ts`, `sandbox.css`, `frontieres.json`, `init.sql`, `ci.yml`, `deploy/preprod/*`, `lib/moteur-3d/*`) ; A7 attend qu'aucune famille n'ait de lot ouvert sur `vue-planche.ts`.

## 8. Démonstrateur P.118 : jalons

| Jalon | Étapes du flowchart | Lots requis |
|---|---|---|
| J1 | 01 Localiser, 02 Parcelle et terrain | G07, G09, K1, A10 |
| J2 | 03 Enveloppe, 04 Modèle BIM | S01, A5, K2 |
| J3 | 05 Analyses (site et économie) | B9, G11, G23, S02 |
| J4 | 06 Niveaux, 08 Inspection | A5, A8 |
| J5 | 07 Visite | A12 |
| J6 | 09 Diagrammes | A11, G17 |
| J7 | 10 Présentation et publication | A6, A16a, A17, P01 |

Préalable à J1 : données P.118 (parcelle, relief, modèle architectural et structurel, droits) vérifiées ; aucune donnée fabriquée.

## 9. Risques principaux et parades

| Risque | Parade |
|---|---|
| Conflits sur les fichiers chauds (Planche) | §7 ; A7 en dernier ; registre des branches de la veille |
| Deux projets (Planche, GeoData) sur `main` | Contrats K1, G25 ; revérifier la tête avant fusion |
| Étape 5 élargie pour C2 | ADR-02 : besoins C2 hors noyau ou décision à part |
| Compute Engine imposé partout | Principe d'exécution proportionnée ; justification à chaque mutualisation |
| Sources sans droits | G02 bloquant ; source à droits inconnus non connectée |
| Validations scientifiques (vent, thermique, acoustique) | Domaine de validité déclaré ; « non réglementaire » ; Q avant publication |
| Charge totale (environ 620 unités) | Ordre par valeur ; P.118 oriente sans limiter |
| Préproduction gelée par des fusions trop rapprochées | Attendre la CI verte de `main` entre deux fusions |

## 10. Critères de sortie de phase

| Phase | Critères |
|---|---|
| P0 | ADR-02 décidée ; rapport CE-00 ; G00-G02 livrés ; données P.118 qualifiées ; fiches P1 écrites |
| P1 | `lib/moteur-3d/` avec navigation, désignation, initialisation, lecteur ; mesures inchangées ; contrat Compute validé ; K1-K5 et G25 v1 |
| P2 | C2 sur le noyau, recette de compatibilité verte ; pilote Compute mesuré ; premiers jeux HCP ; cartes Studio ouvertes |
| P3 | SIG/3D positionné sur points de contrôle ; analyses qualifiées ; J1-J3 démontrés |
| P4 | Visite et designers recettés ; IA traçable ; J4-J6 démontrés |
| P5 | Publication privée par défaut recettée ; matrice ArchiMap close ou blocages qualifiés ; J7 ; V01-V03 |
