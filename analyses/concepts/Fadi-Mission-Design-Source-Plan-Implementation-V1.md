# Mission Design Source — plan d'implémentation V1

Onglet Source de GeoData : regroupement, exploration, navigation (UI) et présentation des données.

| Référence | Valeur |
|---|---|
| Version | 1.0, 7 décembre 2026 (demande de Roch, 6 h 32 heure suisse, « Mission Design Source ») |
| Concept source | `analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md` (V4.2, validé le 7 décembre 2026 : quatre blocs, trois axes, six modes, design §6.8, tri par nature §4.3, référentiels logiques §4.2) |
| Modèle suivi | `analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md` (voies, lots numérotés, portes, preuves) |
| État du dépôt audité | `main@cc836aa6` (7 décembre 2026, 6 h 35) |
| Statut | Plan de réalisation. Il n'autorise aucun lot par lui-même : chaque lot démarre sur l'attribution validée par le coordinateur (mode auto total, 6 décembre 18 h 46), avec fichier de mission et plan d'exécution enregistrés sur sa branche **avant** le code. |

## 0. Conventions

- **Identifiants** : les lots reprennent la numérotation du concept (§12, SRC-0 à SRC-7) et la découpent en sous-lots (SRC-1a, SRC-1b…). Un sous-lot = un commit (ou une suite de commits) sur la branche du lot ; **deux à trois sous-lots par PR** (règle des lots groupés, 6 décembre 18 h 21), commits séparés, pas de squash.
- **Charge** : S = 1, M = 2, L = 4, XL = 8 unités (une unité ≈ une PR moyenne recette comprise).
- **Portes** : M = maquette validée (par le coordinateur, délégation totale) ; D = décision écrite (chat de projet ou décision GeoData D-GD-xx) ; R = recette e2e verte, ajoutée à `ci.yml` **et** à `E2E_DEFAUT` ; Q = qualification (données, droits, preuves) ; T = tests d'indépendance et de frontières verts (`independance.test.ts`, `scripts/check-module-deps.mjs`) ; N = non-régression des autres onglets GeoData (diff de fichiers + recettes `geodata*.mjs` inchangées).
- **Règles constantes** (AGENTS.md, CLAUDE.md, règles de Roch) :
  - Périmètre **exclusif : onglet Source** (concept §1.1, §14). Aucun autre onglet de GeoData, ni Studio, ni Parcours, ni Planche n'est modifié. Un composant partagé n'est adapté que de façon isolée et compatible ; sinon décision séparée.
  - **Maquette d'abord** : aucun code d'interface avant la porte M du lot ; implémentation exacte, sans ajout.
  - **Rien d'inventé** : aucune valeur, géométrie, courbe, nature ou rattachement fabriqué ; une valeur absente est « non évaluée » / « non qualifié » ; « inconnu » ≠ « absent ».
  - **Interface ≠ base de données** (D-GD-29) : natures, projection métier, référentiels logiques, compteurs, 109 références sont **en base**, chargés depuis un fichier archivé dans `geodata_fichiers`, lus par l'API. Aucun chiffre du concept n'est codé dans l'interface ni dans les tests autrement que comme fixture synthétique.
  - Migrations **additives**, `init.sql` gelé ; numéro de migration attribué par la veille au moment de la fusion (la file en cours occupe déjà 0034 à 0042 sur des branches).
  - Bilingue (D-163) : texte en français dans le code, traduction dans `apps/web/src/lib/i18n/en.json` ; jamais de `LANGUE === "en"` dans un composant.
  - **Pas de symbole Unicode dans l'interface** (règle de Roch) : la croix « × » des pastilles, les flèches entre blocs et le « ? » de l'état inconnu sont des icônes SVG dessinées localement (le concept §6.8 interdit aussi toute bibliothèque d'icônes).
  - **Raccourcis** : le concept ne crée aucune commande nouvelle. Si un lot en ajoute une, elle passe par le registre `apps/web/src/modules/geodata/raccourcis.ts` (test `raccourcis.test.ts`) ; jamais de nouveau Ctrl+Alt. Le menu par familles et `analyses/familles/portes-lettres.md` sont propres à la Planche et ne sont pas touchés.
  - WebApp seule. Heures données à Roch en heure suisse.
  - Fichiers chauds (une seule branche à la fois) : `PageGeoData.tsx`, `apps/web/src/lib/i18n/en.json`, `.github/workflows/ci.yml` ; au plus 3 PR en CI ; la veille décide l'ordre.

## 1. Constat sur main (`cc836aa6`) : ce qui existe, ce qui manque, écarts

### 1.1 Socle présent (à réutiliser, ne pas replanifier)

| Élément du concept | Sur main | Fichiers |
|---|---|---|
| Registre universel (109 références, 7 domaines, 33 familles, 267 sous-familles, 737 liens) en base — SU-1 | Oui | `docs/geodata/sources/registre/registre-universel-v2.json`, migrations 0023/0024, `geodata_registre_*` |
| Qualification documentaire SU-2 | Oui (documentaire) | `docs/workstreams/geodata/source-universelle/SU-2/QUALIFICATION.md` |
| Sites privés, garde réseau SU-3 / SU-7 | Oui | 0025 `geodata_sites`, `site-prive-ops.ts`, `SitePrive.tsx` |
| Disponibilité SU-4 (états `publie`/`verifie`/`declare`/`candidat`/`aucun`, emprises sur la carte de Source) | Oui | 0026, `matrice-disponibilite.ts`, `Disponibilite.tsx`, `disponibilite-correspondances.json` |
| Plans d'acquisition SU-5 | Oui | 0027, `lib/geodata/acquisitions/*`, `PlansAcquisition.tsx` |
| Champs et récits SU-6 | Oui | 0033, `champs-ops.ts`, `Champs.tsx` |
| Colorgram (CG) | Oui | 0028, `panneaux/colorgram/*` (Alt+W) |
| Onglet Source actuel | Oui : trois boutons parallèles « Registre documentaire / Disponibilité / Données publiées » | `panneaux/SourcePanel.tsx` (132 lignes), état `mode` |
| Profil d'altitude (lacunes jamais comblées) | Oui | `terrain-ops.ts`, `Terrain.tsx` |
| Diagrammes de fiche (barres) | Oui | `GraphiqueFiche.tsx`, recette `geodata-diagramme-p118.mjs` |
| Collections de cartes (références, jamais copies) | Oui | D-GD-36, `geodata_collections` |
| Découpage territorial en base (niveaux par pays, rang) | Oui | `geodata_niveaux_administratifs`, `DECOUPAGE-INFRA-COMMUNAL.md` |
| Geo Spatial Diagram Engine | Spécification seulement (proposée, non mandatée) | `docs/workstreams/moteur-3d/GEOSPATIAL-DIAGRAM-ENGINE.md` |
| Noyau 3D (voie A) | Partiel : `apps/web/src/lib/moteur-3d/` (navigation, picking, ressources GPU) ; A0/A1/A4/A5 en PR #754 ; A10 (SIG / terrain multiéchelle) non engagé | — |

### 1.2 Manques (objet du plan)

1. **Nature (N01–N07, inconnue)** : aucun champ dans le registre ni en base (`registre-universel-v2.json` n'a pas de clé `nature`).
2. **Projection métier M01–M15** et `matrice-metier.json` (333 relations proposées) : absents du dépôt et du Drive CLAUDE HQ.
3. **Référentiels logiques** (15, niveau 4) : absents.
4. **Sélection croisée** (OU intra-axe, ET inter-axes) : absente ; l'onglet n'a pas d'axes.
5. **Quatre blocs** : absents ; les trois vues parallèles actuelles sont à résorber (§6.7 du concept) sans perdre leur contenu.
6. **Fiches** donnée (écran 3) et fournisseur/produit (écran 4) : absentes sous cette forme.
7. **Données retenues** versionnées : aucune persistance dédiée (à décider après audit : réutiliser un mécanisme existant ou table additive).
8. **Bloc de présentation** à six modes avec motifs : absent ; Carte, Tableau, Diagramme et Profil s'appuient sur l'existant, Série temporelle à auditer, 3D dépend de la voie A (A10).
9. **Niveau Bloc** (entre Quartier et Parcelle) : absent ; il n'est pas une subdivision administrative et ne peut pas entrer tel quel dans `geodata_niveaux_administratifs` (décision D requise).

### 1.3 Écarts signalés

- **E1 — maquette** (résolu 7.12 7 h 20) : la maquette V4.2 validée des huit écrans, citée au concept §15, est retrouvée et versée en captures dans `analyses/concepts/maquette-source-v4.2-validee/`. Elle montre les quatre blocs (écrans 1 et 5) et les sept natures (écran 8). La maquette « proposition » fournie à 6 h 50 était antérieure à la validation ; elle reste comme trace. SRC-0b ne fait plus que verser ces captures et le relevé écran par écran ; la porte M de SRC-1 et SRC-2 est franchie par la validation de Roch.
- **E2 — natures** (résolu 7.12 7 h 20) : les 109 natures sont attestées (59 par la maquette V4.2, 48 par le prototype V4.1 de l'archive, 2 par le concept §4.3), sans aucune reconstitution. Les 29 natures supplémentaires du prototype (N07 en seconde nature) sont **retenues par Roch (7.12, 7 h 15)** : une référence porte une nature principale et des natures supplémentaires. L'axe Nature compte toutes les natures, avec la part principale (N07 = 30, dont 1 principale). Le design de référence reste la maquette V4.2 validée.
- *E2, constat initial (dépassé)* : le concept donne les comptes du tri validé (N02 47, N03 3, N04 47, N05 6, N06 4, N07 1, inconnue 1) et des exemples, pas la liste des 109. Parade : Roch fournit la liste validée ; à défaut, SRC-0c la reconstitue par producteur, contrôlée contre ces comptes exacts, chaque écart motivé, visa coordinateur. Aucune nature n'est déduite par l'interface.
- **E3 — `matrice-metier.json` absent** : sans lui, la lecture métier M01–M15 ne peut être chargée. Parade : Roch fournit le fichier ; sinon la lecture métier reste « non disponible » dans l'interface (la lecture native fonctionne seule), et SRC-0c ne charge que les référentiels logiques (dont le tableau complet est dans le concept §4.2).
- **E4 — conflit Unicode** : la maquette décrit « × » et « ? » comme caractères ; règle de Roch : icônes. Le plan impose des icônes SVG (§0).
- **E5 — vérifications demandées hors périmètre** : `cas 4/regroupement.md` n'existe pas sur main ; C2, F05.2 (Navigateur), F14, Studio S01–S04 / P01 concernent la Planche et Studio, explicitement hors chantier (concept §1.1, §8.3, critère 19). Ils ne sont ni replanifiés ni touchés. Seules dépendances réelles : voie A (A10 pour le mode 3D), Compute Engine / GDE (diagrammes, séries), CG et SU-1 à SU-7 (sur main).
- **E6 — GDE non mandaté** : le concept réutilise le Geo Spatial Diagram Engine, qui n'est qu'une spécification. Tant qu'il n'existe pas, Diagramme et Série temporelle réutilisent les représentations natives de GeoData (`GraphiqueSvg`) ; aucun moteur parallèle.

## 2. Phasage

| Phase | Lots | Porte de sortie |
|---|---|---|
| **S0 — Cadrage** | SRC-0a, 0b, 0c | Audit consigné ; maquette des huit écrans dans le dépôt et validée (M) ; données nature / métier / référentiels prêtes ou manques déclarés |
| **S1 — Socle de données** | SRC-0d, 0e | Natures, projection métier, référentiels logiques en base ; route de sélection croisée ; tests purs OU/ET verts |
| **S2 — Interface sélection et qualification** | SRC-1a–1c, SRC-2a–2c | Écrans 1, 2, 3, 4, 5 conformes ; trois vues parallèles résorbées sans perte ; N et T verts |
| **S3 — Territoire, retenues, présentation** | SRC-3a–3b, SRC-4a–4d | Contexte territorial dans Source, Bloc « non défini » géré ; données retenues versionnées ; six modes avec motifs |
| **S4 — Acquisition, qualification réelle, recette** | SRC-5, SRC-6a–6b, SRC-7 | Aucune acquisition implicite ; essais réels consignés (Q) ; recette `geodata-source.mjs` dans la CI (R) ; 29 critères du §13 vérifiés |

Charge totale estimée : environ **46 unités**.

## 3. Lots

### SRC-0 — Cadrage, maquette, données de regroupement

| ID | Lot | Fichiers principaux | Bloquant | Livrables et preuves | Charge | Risques |
|---|---|---|---|---|---|---|
| SRC-0a | Audit de l'onglet Source actuel et des consommateurs partagés | lecture : `SourcePanel.tsx`, `Disponibilite.tsx`, `PlansAcquisition.tsx`, `PageGeoData.tsx` (onglet `source`, emprises), `client.ts`, routes `geodata*`, `e2e/geodata*.mjs` ; écrit : `docs/workstreams/geodata/source-v4/AUDIT.md` | — | Inventaire : carte de Source et ses contrôles, trois vues actuelles et où leur contenu ira (axe Fournisseurs, fiche SU-4, bloc 3), composants partagés et leurs autres consommateurs, mécanismes de persistance candidats pour le bloc 3, capacités réelles par mode (Carte, Tableau, Diagramme, Série, Profil, 3D). Périmètre gelé (liste des fichiers autorisés). | S | Lecture seule ; ne rien modifier |
| SRC-0b | Maquette des huit écrans dans le dépôt | `docs/workstreams/geodata/source-v4/maquette/` (PNG ordinateur 1440 px et téléphone 390 px, script Playwright `maquettes.mjs`) | E1 | Écrans 1 à 8 conformes au §6.8 (couleurs `#183d32`, `#5b7468`, `#f4f6f2`, `#dce5df`, `#b7c9c0`, `#173f35`, `#895f24`, Arial, rayons 8/6 px, cibles 44/36 px, focus 3 px, motifs SU-4) ; icônes SVG au lieu de « × » / « ? » ; valeurs prises au registre de main, jamais inventées. **Porte M** par le coordinateur. | M | Écart avec la maquette validée par Roch si elle réapparaît : elle prime |
| SRC-0c | Données de regroupement : natures, projection métier, référentiels logiques | `docs/geodata/sources/registre/natures.json` (7 natures + définitions du §4.3, rattachement des 109 références), `docs/geodata/sources/registre/referentiels-logiques.json` (15 référentiels, sous-familles et pistes ordonnées du §4.2), `docs/geodata/sources/registre/matrice-metier.json` (si fourni) ; fiche de source `docs/geodata/sources/` | E2, E3 | Fichiers sourcés (référence au concept V4.2 et à la décision du 7.12) ; script de contrôle : 109 identifiants couverts, comptes du §4.3 retrouvés, codes de sous-famille tous existants dans la taxonomie, aucun identifiant inventé ; écarts motivés. N01 vide. | M | Reconstitution par producteur : visa coordinateur obligatoire |
| SRC-0d | Modèle en base et import | migration additive (numéro par la veille) : `geodata_registre_natures`, `geodata_registre_sources_natures` (multiple, justification), `geodata_registre_domaines_metier`, `geodata_registre_projection_metier` (sous-famille ↔ domaine, état proposé / validé), `geodata_registre_referentiels`, `geodata_registre_referentiels_sous_familles`, `geodata_registre_referentiels_pistes` (rang) ; chaîne d'import dans `apps/api/src/lib/geodata/` (archivage `geodata_fichiers`, journal, idempotence) | SRC-0c | Tests API : chargement, second chargement « inchangé », refus si registre absent, refus d'un code inconnu ; `migrations.test.ts`, `sql-interpolation-garde`, `migration-montee-version.mjs` | M | Collision de numéro de migration avec la file (veille) |
| SRC-0e | Sélection croisée : modèle pur et routes | `packages/geodata-model/src/source/selection-croisee.ts` (+ tests), routes `GET /geodata/api/registre/natures`, `/registre/metier`, `/registre/referentiels`, `GET /geodata/api/registre/selection?familles=&natures=&fournisseurs=&territoire=` | SRC-0d | Tests purs : OU intra-axe, ET inter-axes, axe vide neutre, ordre indifférent, N01 sans opposabilité attestée → vide avec motif ; compteurs distincts (références, fournisseurs, sous-familles, produits) ; aucune qualification automatique. Tests API sur la base. | M | Performance du croisement (737 liens) : mesure consignée |

**PR groupées** : PR-S0 = SRC-0a + 0b (docs et maquette) ; PR-S1 = SRC-0c + 0d + 0e (données, base, API).

### SRC-1 — Configuration UI des quatre blocs et des trois axes (écrans 1, 2, 5)

| ID | Lot | Fichiers principaux | Bloquant | Livrables et preuves | Charge | Risques |
|---|---|---|---|---|---|---|
| SRC-1a | Squelette des quatre blocs numérotés dans le panneau Source ; bloc 1 : trois boutons d'axe (plein / cerclé / « tous », nombre choisi), pastilles retirables, ligne de synthèse | `SourcePanel.tsx` (refonte du seul panneau), nouveau `panneaux/source/` (`BlocSource.tsx`, `AxeBouton.tsx`, `Pastilles.tsx`), `client.ts`, `geodata.css` (variables du module), `en.json` | 0b (M), 0e | Blocs dans l'ordre exact du §6.2, titres numérotés même vides (« Aucune donnée retenue… ») ; trois vues parallèles retirées, leur contenu rattaché (cf. audit) ; carte de Source inchangée ; tests de composant | M | `PageGeoData.tsx` chaud : n'y toucher que si l'audit l'exige |
| SRC-1b | Listes des axes : Familles (native domaine → famille → sous-famille repliables, lecture métier si chargée, référentiels logiques), Nature (7 + inconnue, définitions, comptes API), Fournisseurs (filtre preuve D/R/C/V/X) ; recherche, sélection multiple, choix conservés entre axes ; emprise des couches publiées au survol (réutilise `afficherEmprises`) | `panneaux/source/ListeFamilles.tsx`, `ListeNature.tsx`, `ListeFournisseurs.tsx` | SRC-1a | Compteurs = nombres de sous-familles, jamais de pourcentage ; « territoire déclaré » jamais dessiné comme couverture ; clavier complet | M | Volume de la liste native (267) |
| SRC-1c | Téléphone 390 px et accessibilité | CSS du panneau Source seulement | SRC-1b | Carte réduite en tête, quatre blocs dans la même page, trois axes côte à côte, aucun défilement horizontal ; cibles 44 px ; contrastes ≥ 4,5:1 (critère 27) ; FR/EN | S | — |

**PR groupée** : PR-S2 = SRC-1a + 1b + 1c. Porte N (autres onglets inchangés) et T.

### SRC-2 — Qualification fournisseur / donnée et résultats (écrans 3, 4)

| ID | Lot | Fichiers principaux | Bloquant | Livrables et preuves | Charge | Risques |
|---|---|---|---|---|---|---|
| SRC-2a | Bloc 2 : liste des résultats (pastille SU-4 à double codage + mot, produit et fournisseur, ligne « sous-famille · nature · preuve · état », boutons « Fiches » et « Retenir » / « Retenue ») ; téléphone : premier résultat + lien vers les suivants | `panneaux/source/BlocQualification.tsx`, `PastilleEtat.tsx` (motifs repris de `Disponibilite.tsx`) | SRC-1 | Nature et preuve affichées séparément (critère 28) ; résultats non qualifiés tant que non qualifiés | M | — |
| SRC-2b | Fiche de donnée (écran 3) : fil d'Ariane, identité, encadré d'état SU-4 lu, pistes dans l'ordre du registre avec la mention d'ordre, limites, qualification à faire, priorité contextuelle | `panneaux/source/FicheDonnee.tsx` | SRC-2a | Sections Identité, Disponibilité, Comparaison, Actions ; Aperçu et Qualité seulement si donnée publiée réelle (sinon « non évalué ») | M | — |
| SRC-2c | Fiche fournisseur et produit (écran 4) : identifiant, nature, preuve, territoire déclaré, formats, politique, licence indicative, connecteur, couverture effective, huit droits en pastilles (autorisé / refusé / non qualifié), sous-familles groupées par domaine, limites ; actions existantes « Diagnostiquer les conditions d'acquisition », « Plans d'acquisition », « Documentation », « Retenir » | `panneaux/source/FicheFournisseur.tsx`, raccord `PlansAcquisition.tsx` (sans le modifier hors besoin) | SRC-2b | Fournisseur reconnu ≠ produit qualifié ; preuve, SU-4, SU-5 et droit distincts ; aucune action impossible proposée sans motif | M | — |

**PR groupée** : PR-S3 = SRC-2a + 2b + 2c.

### SRC-3 — Contexte territorial dans Source, niveau Bloc

| ID | Lot | Fichiers principaux | Bloquant | Livrables et preuves | Charge | Risques |
|---|---|---|---|---|---|---|
| SRC-3a | Réutiliser le contexte territorial existant dans Source : zone d'étude distincte du viewport, emprise active (type, statut, révision), modes territoire / quartier / parcelle / zone libre / site de projet / périmètre déclaré selon les outils existants ; gardes SU-3/SU-7 | `panneaux/source/ContexteTerritorial.tsx`, réutilisation `BarreTerritoriale`, `site-prive-ops.ts` | SRC-1 | Panoramique et zoom ne changent pas le territoire ni ne déclenchent d'acquisition (test) ; site privé : fond neutre, aucune sortie réseau | M | Composant partagé avec d'autres onglets : adaptation isolée |
| SRC-3b | Niveau Bloc : décision de schéma (unité métier versionnée, quartier parent, type, géométrie, provenance, précision, chevauchements) puis structure en base et lecture API ; interface « Blocs non définis » tant qu'aucun découpage qualifié | décision `D-GD-xx` dans `docs/workstreams/geodata/` ; migration additive `geodata_blocs` (si décidée) ; `packages/geodata-model/src/blocs.ts` | **D** (coordinateur) | Aucun contour inventé ; rural et administratif inchangés (critère 5) ; tests d'agrégation sans double compte | M | Données réelles de blocs absentes : la structure seule est livrée |

**PR groupée** : PR-S4 = SRC-3a + 3b.

### SRC-4 — Données retenues et six modes de présentation

| ID | Lot | Fichiers principaux | Bloquant | Livrables et preuves | Charge | Risques |
|---|---|---|---|---|---|---|
| SRC-4a | Bloc 3 « Données retenues » : persistance versionnée (identifiants, versions, emprise, période, usage, variables, droits, limites, état) par le mécanisme retenu à l'audit, sinon table additive ; ligne verte pâle (consultable) / dorée pâle (instruction) avec l'état en toutes lettres ; « Retirer » 44 px ; révocation et obsolescence signalées | `panneaux/source/BlocRetenues.tsx`, API `/geodata/api/source/retenues` si lacune constatée | SRC-2 | Aucun clic n'active un connecteur ni ne publie ; références, jamais copies | M | — |
| SRC-4b | Bloc 4 : grille 3 × 2 (Carte / Tableau / Diagramme ; Série temporelle / Profil–Coupe / 3D), plein / cerclé + aide / grisé + motif en clair ; Carte sur la carte actuelle de Source (calques natifs, légende, attribution, Colorgram raccordé sans réécriture, D-GD-32) ; Tableau | `panneaux/source/BlocPresentation.tsx`, `ModeCarte.tsx`, `ModeTableau.tsx` | SRC-4a | Seules les données retenues et consultables alimentent ; aucun mode fictif ; critères 23, 24, 29 | M | Carte partagée : aucune seconde carte |
| SRC-4c | Diagramme, Série temporelle, Profil / Coupe par les représentations natives (`GraphiqueSvg`, `terrain-ops`), GDE si mandaté entre-temps | `ModeDiagramme.tsx`, `ModeSerie.tsx`, `ModeProfil.tsx` | SRC-4b | Dates et lacunes visibles, unités explicites, normalisation par le bon dénominateur ; « une seule date : indisponible » | M | E6 |
| SRC-4d | Mode 3D : désactivé avec motif tant que A10 (voie A) n'est pas livré ; ensuite raccord au noyau `lib/moteur-3d` sur entrées autorisées (MNT/MNS, bâti) | `ModeTroisD.tsx`, adaptateur GeoData du noyau | A10 | Aucune fausse 3D ; aucune recomputation par couleur ou caméra (critère 13) | L | Dépend de la voie A |

**PR groupées** : PR-S5 = SRC-4a + 4b + SRC-5 (même auteur, mêmes fichiers du bloc 3) ; PR-S6 = SRC-4c ; PR-S6b = SRC-4d (livré d'abord « désactivé avec motif » dans PR-S5, raccord 3D complet après A10, auteur distinct).

### SRC-5 à SRC-7 — Acquisition, qualification réelle, recette

| ID | Lot | Fichiers principaux | Bloquant | Livrables et preuves | Charge | Risques |
|---|---|---|---|---|---|---|
| SRC-5 | Raccord aux mécanismes existants de préparation et d'acquisition (SU-5) depuis les fiches et le bloc 3 | raccords `PlansAcquisition.tsx`, `lib/geodata/acquisitions/*` (sans infrastructure nouvelle) | SRC-2c, SRC-4a | Aucune acquisition par consultation ou déplacement de carte (test, critère 8) ; droits et confidentialité respectés | M | — |
| SRC-6a | Qualification ciblée : GLO-90 et WorldCover (résolution livrée 0,01° affichée, inadaptée à la parcelle), HCP RGPH 2024 | fiches `docs/geodata/sources/`, preuves SU-2/SU-4 | SRC-0c | **Porte Q** : preuves datées, aucune réussite présumée | M | Accès réseau des sources |
| SRC-6b | Essais sur données réelles des quatre scénarios du §10 (altimétrie Bloc/Parcelle, population, marché immobilier FeenWay, équipements) | `docs/workstreams/geodata/source-v4/ESSAIS.md` | SRC-6a, SRC-4 | Résultats consignés ; P.118 réel conditionné au fichier privé original | M | — |
| SRC-7 | Recette de l'onglet Source et non-régression | `apps/web/e2e/geodata-source.mjs`, `ci.yml` + `E2E_DEFAUT`, `docs/workstreams/geodata/source-v4/RECETTE.md` | tous | Quatre blocs, trois axes, six modes, carte existante, autres onglets inchangés (diff + `geodata.mjs`, `geodata-terrain.mjs`, `geodata-emplacements.mjs`, `geodata-diagramme-p118.mjs` verts), FR/EN, téléphone, clavier ; tableau des 29 critères avec preuve par critère. **Porte R et N** | M | `ci.yml` chaud |

**PR groupées** : SRC-5 voyage dans PR-S5 ; PR-S7 = SRC-6a + 6b ; PR-S8 = SRC-7.

## 4. Dépendances et parallélisme

```text
SRC-0a ─┬─ SRC-0b (M) ─────────────┐
        └─ SRC-0c ─ SRC-0d ─ SRC-0e ┴─ SRC-1a ─ 1b ─ 1c ─ SRC-2a ─ 2b ─ 2c ─┬─ SRC-4a ─ 4b ─ 4c ─ 4d(A10)
                                                       └─ SRC-3a ─ 3b (D)    └─ SRC-5
SRC-0c ─ SRC-6a ─────────────────────────────────────────────────── SRC-6b ─ SRC-7
```

- En parallèle dès maintenant : PR-S0 (docs) et PR-S1 (données, base, API) ; SRC-6a (qualification documentaire).
- En série sur le panneau Source et `en.json` : PR-S2 → PR-S3 → PR-S5 → PR-S6 (une seule branche à la fois sur le catalogue de traductions). PR-S4 peut préparer sa partie base (3b) en parallèle, sa partie interface après PR-S3.
- `ci.yml` n'est touché que par PR-S8 (SRC-7).
- Un auteur par branche ; un autre regard pour la revue ; la veille fusionne.

## 5. Preuves attendues à chaque PR

`npm run typecheck`, `npm test` (hors suites `TARGET_REQUIRED` refusées par la garde DB-3, à déclarer), `npm run build`, `scripts/check-module-deps.mjs`, `independance.test.ts`, captures FR/EN ordinateur et téléphone comparées à la maquette, liste des fichiers modifiés (aucun hors du périmètre gelé par SRC-0a), contrôle qui n'a pas pu tourner déclaré, revue Codex (relecteur) traitée, trailer `Fil: <titre du fil>`.

## 6. Critères de sortie

Les 29 critères du concept §13, chacun avec sa preuve dans `RECETTE.md` ; trois vues parallèles résorbées sans perte de contenu ; aucune modification hors onglet Source ; réserves du §14 du concept reportées telles quelles (définitions juridiques des natures, 333 rattachements métier, schéma Bloc, P.118 réel).

## 7. Attribution

Proposition au coordinateur, à valider avant toute publication : voir `analyses/concepts/Fadi-Mission-Design-Source-Attribution-V1.md`.
