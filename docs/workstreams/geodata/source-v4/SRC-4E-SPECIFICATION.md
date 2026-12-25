# SRC-4e — Contrat surfacique du mode 3D de Source : spécification / specification

| Référence | Valeur |
|---|---|
| Identifiant | `CS` (contrat surfacique, clauses CS-1 à CS-10) |
| Version | **1.0**, 21 décembre 2026 |
| Statut | **Visée (coordinateur, 21.12.2026, 12 h 27, heure suisse)**, par délégation du maître d'ouvrage. Décisions SD-1 à SD-9 tranchées (§13) : recommandations retenues |
| Demande | Coordinateur, 21 décembre 2026, 12 h 22 (heure suisse) : rédiger la spécification du contrat surfacique, sans valeur de données inventée, et dire ce qui reste à la voie C et à la porte Q |
| Lève | Manque **E1** de la [fiche de blocage SRC-4e](SRC-4E-BLOCAGE.md) (« Spécification du contrat surfacique »), levé par le visa. E2 levé le 25 décembre 2026 (`terrain/surface.ts`, §11) ; E3, témoin réel admis, reste ouvert (§12) |
| Base relue | `main@3cf671c1` (21 décembre 2026) ; contrats géométriques CG v1.0 sur `claude/project-thread-6oy8qh@e6b4cd86` (non fusionnés) |
| Nature | Document seul. Aucun type, fichier de code, table, migration ni route n'est créé par cette version (même règle que CG, décision D1) |

## 0. Portée et règle de lecture

Le **contrat surfacique** est l'accord écrit entre **GeoData**, qui lit une surface d'altitude dans une version de terrain
publiée et en atteste la lecture, et le **mode 3D de Source**, qui la maille et l'affiche. Il dit ce qui est demandé, ce qui
est rendu, dans quel repère et quelle unité, comment les lacunes sont tenues, quels droits sont exigés, comment le résultat
se reproduit et quand il est refusé.

Comme CG v1.0, ce document ne crée pas de règle de fond : il rassemble des règles déjà décidées ou déjà tenues par le code,
et les cite entre crochets. Ce qui n'a pas de source est listé au §13 comme décision, jamais écrit comme règle.

**Aucune valeur de données** n'est fixée ici : ni altitude, ni pas, ni précision, ni référence verticale, ni droit d'une
source. Toutes viennent de la version de terrain lue en base, telle que publiée. Les seuls nombres écrits ci-dessous sont des
plafonds techniques **déjà présents dans le code**, cités avec leur fichier.

**Dans la portée** : la surface d'un produit terrain `MNT` ou `MNS` [CAT l. 19-21], lue sur **une seule** version publiée, sur
une emprise, pour l'affichage du mode 3D de l'onglet Source.

**Hors portée** : le bâti et les hauteurs de bâtiments (volumes, pas une surface ; §13, SD-8) ; tout autre onglet de GeoData,
Studio, Parcours, l'Atelier et la Planche ; le contrat K1 (§10) ; tout calcul métier sur la surface (pente, volume,
statistique), qui garde ses propres routes.

Sources abrégées :

| Abréviation | Document ou code (sur `main@3cf671c1` sauf mention) |
|---|---|
| [V4.2] | [Concept Source V4.2](../../../../analyses/concepts/Fadi-Concept-Source-Regroupement-Exploration-Navigation-Presentation-V4.2.md) : §7 (l. 380-385), §10 (l. 423), §13 critères 6, 9, 13, 23 |
| [PLAN-S] | [Plan Design Source V1](../../../../analyses/concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md), ligne SRC-4d (l. 135) |
| [4D] | [Mission SRC-4d](../../../../analyses/missions/SRC-4d-mission.md) : « MNT/MNS et bâti autorisés seulement ; critère 13 ; recette sans GPU » |
| [BLOC] | [Fiche de blocage SRC-4e](SRC-4E-BLOCAGE.md) |
| [CG] | Contrats géométriques CG v1.0 ([`CONTRATS-GEOMETRIQUES.md` @e6b4cd86](https://github.com/RachEma-ux/Fadi/blob/e6b4cd86527e494e14da5b6a368fa836eacca280/docs/workstreams/moteur-3d/CONTRATS-GEOMETRIQUES.md)) |
| [SRV] | [`apps/api/src/lib/geodata/terrain/services.ts`](../../../../apps/api/src/lib/geodata/terrain/services.ts) : `SourceTerrain` l. 42-73, `sourcePubliee` l. 116-121, `exigerUsage` l. 136-139, `lireFenetre` l. 209-219, `verifierVersionProfil` l. 358-371, `lireProfilVerifie` l. 374-396, `profilTerrain` l. 398-432, `LIMITES_SERVICES` l. 40 |
| [RTE] | [`apps/api/src/routes/geodata/terrain.ts`](../../../../apps/api/src/routes/geodata/terrain.ts), route `POST /terrain/profil` l. 111-131 |
| [CAT] | [`packages/geodata-model/src/terrain/catalogue.ts`](../../../../packages/geodata-model/src/terrain/catalogue.ts) : produits l. 19-21, `ReferenceVerticale` l. 66-68, quarantaine `datum-incompatible` l. 355-363 |
| [DRT] | [`packages/geodata-model/src/droits.ts`](../../../../packages/geodata-model/src/droits.ts) : usages et états l. 6-12, `verifierUsage` l. 41-49 |
| [MAIL] | [`apps/web/src/lib/moteur-3d/terrain-multiechelle.ts`](../../../../apps/web/src/lib/moteur-3d/terrain-multiechelle.ts) : `EchantillonTerrain`, `GrilleTerrain`, `maillerTerrain` (lacunes `null` conservées, plafond de points) |
| [LOTS] | [`apps/web/src/lib/moteur-3d/lots.ts`](../../../../apps/web/src/lib/moteur-3d/lots.ts) l. 13-19, `MaillageGenerique` |
| [PLAF] | [`packages/sandbox-planche-model/src/terrain-site.ts`](../../../../packages/sandbox-planche-model/src/terrain-site.ts) l. 34-38, `PLAFOND_POINTS_TERRAIN_SITE` |
| [CLE] | [`apps/web/src/lib/calcul/cle-calcul.ts`](../../../../apps/web/src/lib/calcul/cle-calcul.ts) (clé de calcul CE-01) |
| [K1] | [Fiche de clôture K1](../../moteur-3d/K1-CLOTURE.md) ; `apps/web/src/lib/contrats-projet/contrat-geodata-k1.ts`, `tuilage-k1*.ts` |
| [MODES] | [`apps/web/src/modules/geodata/panneaux/source/modes-presentation.ts`](../../../../apps/web/src/modules/geodata/panneaux/source/modes-presentation.ts) l. 36 ; `presentation-retenues.ts` l. 4 |
| [6AB] | [Backlog SRC-6ab](../../../../analyses/missions/SRC-6ab-backlog.md), lignes SRC-6a.2, 6a.3, 6b.2, 6b.7 |
| [FICHE-DEM] | [`docs/geodata/sources/copernicus-dem-mar-altitude.json`](../../../geodata/sources/copernicus-dem-mar-altitude.json) |

## 1. Acteurs et chemin d'une demande

```
Bloc 3 « Données retenues »  ──(retenue consultable, CS-2)──▶  panneau Source (hôte du mode 3D)
                                                                     │ demande surfacique (CS-3)
                                                                     ▼
                                       GeoData, module terrain : lecture attestée d'une version (CS-6)
                                                                     │ reçu surfacique (CS-4)
                                                                     ▼
                         panneau Source : vérification du reçu, conversion explicite de repère (CS-5)
                                                                     │ grille métrique avec lacunes
                                                                     ▼
                                   Worker de calcul : maillerTerrain, plafond de points (CS-9)
                                                                     │ maillages génériques
                                                                     ▼
                                              noyau lib/moteur-3d : affichage seul (CS-10)
```

- GeoData lit et atteste ; le panneau Source vérifie et convertit ; le Worker maille ; le noyau affiche. Aucun des quatre
  ne fait le travail d'un autre [CG §1 ; CG-8].
- Le mode 3D ne lit que des **données retenues et consultables** ; aucune acquisition n'est déclenchée par la consultation ou
  le déplacement de la vue [V4.2 §13 critères 8 et 23 ; MODES].

## 2. CS-1 · Entrée : quelle donnée peut alimenter la surface

1. La surface est lue sur une **version de terrain** du module terrain (`geodata_terrain_versions`), publiée, servie et
   consultable, exactement comme `sourcePubliee` la retrouve [SRV l. 116-121]. Une version non publiée n'est jamais révélée
   (404) [SRV l. 119].
2. Le produit est `MNT` ou `MNS`, jamais l'un pour l'autre [CAT l. 19-21 ; V4.2 l. 142 : « Le terrain nu (C01.01) et le
   modèle de surface (C01.02) sont séparés »]. Une demande `MNT` sur une version `MNS` est refusée (`produit_incompatible`)
   [SRV l. 361].
3. La version doit avoir un **dérivé d'altitude local** avec son empreinte enregistrée. Une source distante lue à la demande
   (fond mondial, TER-09) ne donne pas de reçu : `derive_absent` [SRV l. 362]. Les sources distantes sont exclues du contrat (SD-3).
4. Une **couche retenue** du catalogue général de GeoData n'est pas une version de terrain, même si elle porte une altitude.
   Exemple constaté : la fiche `copernicus-dem-mar-altitude` est une couche raster du catalogue, rééchantillonnée par
   moyenne sur une grille Fadi [FICHE-DEM, champ `precision`] ; elle n'a pas de ligne dans les tables du terrain. Le lien
   entre une retenue (`coucheId`, `versionId`) [MODES, `presentation-retenues.ts` l. 4] et une version de terrain doit être
   **attesté en base**, jamais déduit d'un titre, d'un thème ou d'un code de famille. Décision SD-2 : dans un premier temps, aucune passerelle ;
   seules les versions de terrain alimentent la 3D, et la retenue d'une couche raster ne l'active pas.
5. Une seule version par surface. Deux versions, ou deux références verticales, ne sont jamais fusionnées dans une même
   surface (CS-5.4) [SRV l. 339-342, règle de la meilleure référence verticale pour un point ; V4.2 §13 critère 11].

## 3. CS-2 · Droits par usage

1. Les droits sont ceux de la version, lus en base à chaque demande, jamais copiés dans le code [DRT ; CLAUDE.md « Interface
   ≠ base de données »]. Un droit `inconnu` bloque comme un refus, avec un motif distinct [DRT l. 10-11, 41-49].
2. **Consultation** autorisée : condition pour que la version existe aux yeux de Source [SRV l. 116-121].
3. **Calcul** autorisé : condition actuelle du seul reçu versionné, celui du profil (`exigerUsage(s, "calcul")`)
   [SRV l. 360]. Le contrat surfacique reprend cette exigence par cohérence ; l'affichage 3D n'exige pas
   en plus `tuiles` (SD-4, option a).
4. Les droits sont **relus à la confirmation**, après la lecture, comme le fait `profilTerrain` (second appel à
   `verifierVersionProfil`) [SRV l. 430-431]. Le reçu porte les droits confirmés.
5. Aucun export, téléchargement ou partage de la surface n'est ouvert par ce contrat. Ces usages gardent leurs routes et
   leurs contrôles existants.

## 4. CS-3 · Demande surfacique

Champs de la demande (noms proposés ; la forme finale est fixée par le lot E2 de la voie C) :

| Champ | Contenu | Règle et source |
|---|---|---|
| `versionId` | Identifiant de la version de terrain imposée | Obligatoire, comme pour le profil attesté [RTE l. 116-121] |
| `empreinte` | SHA-256 du dérivé d'altitude, 64 caractères hexadécimaux minuscules | Obligatoire avec `versionId` ; sinon `invalid_input` [RTE l. 117-119] |
| `produit` | `MNT` ou `MNS` | Contrôlé contre la version (CS-1.2) |
| `emprise` | Rectangle `[ouest, sud, est, nord]` en WGS 84 (EPSG:4326), degrés, axes lon-lat | Même repère d'entrée que la route de profil (« Ligne [[lon, lat], …] en WGS 84 ») [RTE l. 113] ; rectangle seul (SD-6) |
| `facteur` | Entier ≥ 1 : une cellule lue sur `facteur` dans chaque direction, sans moyenne ni interpolation | CS-7 ; jamais une demande de pas plus fin que le pas natif |

Le serveur ne choisit pas une autre version, un autre produit ou un autre facteur que ceux demandés : il lit ou il refuse
[CG-7, « Aucun repli silencieux »].

## 5. CS-4 · Reçu surfacique

Le reçu est rendu seulement quand la lecture est attestée de bout en bout (CS-6). Champs (noms proposés) :

| Champ | Contenu | Origine |
|---|---|---|
| `format` | Chaîne de format versionnée, déclarée par **un seul** module (garde G25 `formats-contrats.test.ts`) | SD-1 |
| `versionId`, `empreinte` | Version et empreinte **confirmées** après lecture | [SRV l. 431] |
| `produit` | `MNT` ou `MNS` de la version | Base |
| `droits` | Droits confirmés de la version (CS-2.4) | Base |
| `srid` | SRID natif du dérivé lu | `SourceTerrain.srid` [SRV l. 53] |
| `referenceVerticale` | Telle que publiée : `declaree` (code, libellé, origine, source) ou `non-declaree` (indice) | [CAT l. 66-68] ; jamais convertie (CS-5.3) |
| `unite` | `m` pour l'altitude | `metadonnees` rend déjà `unite: "m"` [SRV l. 145] |
| `grille` | Largeur et hauteur lues ; origine au coin nord-ouest dans le repère natif ; pas natif en x et y dans l'unité du repère natif ; `facteur` appliqué | `georef` corrige « PixelIsPoint » et donne l'origine au coin nord-ouest [SRV l. 197-207] |
| `valeurs` | Altitudes rang par rang, du nord au sud ; **`null`** pour chaque cellule NoData ou hors couverture | CS-8 ; [SRV l. 10 : « hors couverture ou NoData → indisponible »] |
| `couverture` | Nombre de cellules valides et nombre de cellules lues | Compté sur `valeurs`, jamais estimé |
| `pas` | Pas en mètres et pas tel que déclaré par le producteur | `SourceTerrain.pas`, `pasDeclare` [SRV l. 56-57] |
| `precision` | Déclarée et mesurée, telles que publiées ; absente = `null`, affichée « non évaluée » | `precisionDeclaree`, `precisionMesuree` [SRV l. 59-60] |
| `provenance` | Titre, attribution, licence, date des données, DOI, date de publication | `metadonnees` [SRV l. 142-150] |
| `cle` | Empreinte SHA-256 de la clé de calcul (CS-9) | [CLE] |

Le reçu ne contient ni maillage, ni couleur, ni rampe, ni caméra : ce sont des choix d'affichage, hors de la clé (CS-9.3).

## 6. CS-5 · Repères et unités

1. **Entrée** en EPSG:4326, degrés, axes lon-lat (CS-3). **Lecture** dans le repère natif du dérivé (`srid`), sans
   rééchantillonnage serveur. **Affichage** dans un repère local métrique. Les trois sont tagués et jamais mélangés
   [CLAUDE.md « Repères tagués ; conversions explicites » ; CG-1.2].
2. La conversion natif → local est **explicite et nommée**, faite par l'hôte (panneau Source) avant le maillage, comme
   l'adaptateur K1 le fait pour la Planche (`adaptateur-k1-terrain.ts`) [K1, « Repères »]. Le Worker ne reçoit que des
   coordonnées métriques locales `EchantillonTerrain {x, y, z}` [MAIL l. 1-8 ; CG-1.1].
3. **Altitude** en mètres, dans la référence verticale publiée de la version. Aucune conversion entre références verticales :
   GeoData met déjà en quarantaine une version dont le fichier contredit la déclaration (`datum-incompatible` : « aucune
   conversion sans transformation approuvée ») [CAT l. 355-363]. Une référence `non-declaree` est affichée comme telle,
   jamais remplacée.
4. Le mode 3D de Source n'a ni projet ni zéro de projet : il affiche les altitudes **telles que lues**. Il n'emprunte pas le
   zéro déclaré d'un site Planche (K1 `repere.zero`) [K1].
5. **Exagération verticale** : aucune dans le premier lot (SD-5) ; plus tard, seulement réglable dans la vue avec son échelle
   affichée, parce qu'une
   exagération non dite serait une « fausse 3D » [V4.2 l. 385 ; 4D].

## 7. CS-6 · Intégrité de la lecture

Le reçu surfacique reprend, à l'identique, la procédure du reçu de profil [SRV l. 358-396] :

1. **Avant** : version publiée et consultable, usage `calcul` autorisé, produit conforme, dérivé local présent, empreinte
   demandée égale à l'empreinte enregistrée du dérivé d'altitude ; sinon refus (CS-10).
2. **Pendant** : le fichier est relu par son chemin, hors du cache des chemins ; son SHA-256 est recalculé et comparé ; on
   relève `dev`, `ino` et `ctime` avant et après la lecture ; un écart invalide le reçu (`derive_modifie`) [SRV l. 374-391].
3. **Après** : la version est confirmée une seconde fois (droits, empreinte) et c'est cette confirmation qui figure au reçu
   [SRV l. 430-431].
4. Une lecture sans aucune valeur sur la version imposée est refusée, comme `profil_sans_donnee` [SRV l. 427-429] (motif
   surfacique proposé au §10).
5. Les empreintes FNV de session ne sont jamais des preuves d'intégrité [CG-5.5].

## 8. CS-7 · Résolution : rien de plus fin que la donnée

1. La surface est faite des **cellules natives** du dérivé, ou d'une cellule sur `facteur` (entier ≥ 1). Aucun
   suréchantillonnage, aucune interpolation de cellules nouvelles, aucune moyenne serveur [V4.2 §13 critère 6 : « Aucun
   agrandissement de raster ne prétend améliorer sa précision » ; V4.2 l. 385 : « ni de précision visuelle supérieure à la
   donnée réelle »].
2. Le pas effectif (pas natif × `facteur`) et le pas déclaré par le producteur sont affichés près de la vue 3D [V4.2 §13
   critère 6 : « résolution effective affichée »].
3. Le choix de `facteur` est fait par l'hôte pour tenir le plafond de points (CS-9) et il est visible. S'il faut décimer, la
   vue le dit ; elle ne présente pas une surface décimée comme native.
4. La vue 3D de Source est une **visualisation territoriale**. Elle n'ouvre aucun calcul parcellaire ; une grille inadaptée à
   la parcelle le signale, comme le prévoit le scénario 10.1 (« Aucun zoom ne déclenche une amélioration fictive ») [V4.2
   l. 423 ; 6AB, SRC-6b.7].

## 9. CS-8 · Lacunes · CS-9 · Limites et reproductibilité

**CS-8 — Lacunes.**

1. NoData et hors couverture deviennent `null` ; jamais zéro, jamais une valeur voisine [V4.2 §13 critère 9 ; CLAUDE.md
   « une valeur absente est non évaluée »].
2. `maillerTerrain` conserve les lacunes `null` : aucun triangle ne s'appuie sur une cellule sans valeur [MAIL, en-tête et
   tests `terrain-multiechelle.test.ts`].
3. La couverture lue (cellules valides / cellules lues) est affichée. Une emprise sans aucune valeur est refusée (CS-6.4).

**CS-9 — Limites et reproductibilité.**

1. **Plafond client** : la grille remise au Worker ne dépasse pas `PLAFOND_POINTS_TERRAIN_SITE` (écart déclaré dans le code :
   « tenue du navigateur sur téléphone, pas une règle métier ») [PLAF l. 34-38]. Au-delà, l'hôte augmente `facteur` ou
   refuse avec le motif ; il ne tronque pas l'emprise en silence. Source réutilise ce plafond, sans
   nombre nouveau (SD-7).
2. **Plafond serveur** : une fenêtre au-delà de `LIMITES_SERVICES.cellulesFenetre` est refusée `413 trop_grand` [SRV l. 40,
   216].
3. **Clé de calcul** (CE-01) : `methode` (nom fixé par le lot E2), `versionAlgorithme`, `parametres` canoniques
   (`emprise`, `facteur`, `produit`), `references = [{ id: versionId, revision: empreinte }]`, `crs` = EPSG du dérivé,
   `unite = "m"`, `porteeDroits` ; sérialisée à clés triées et hachée en SHA-256 [CLE ; CG-5.5]. Couleur, rampe, éclairage
   et caméra **n'entrent pas** dans la clé : les changer ne relance ni lecture ni maillage [V4.2 §13 critère 13].
4. Même reçu ⇒ même maillage, bit à bit sur un même moteur JavaScript, à `TOL` près entre moteurs [CG-5.4, décision D4].
5. **Révision** : le résultat du Worker porte la révision de la demande ; changer de retenue, de version ou d'emprise rend le
   résultat en cours périmé, et il est jeté sans effet [CG-6.1-6.2 ; même règle que `HoteTuilageK1`, motif
   `revision-perimee`, K1].

## 10. CS-10 · Refus · Frontière avec le noyau · Relation avec K1

**Refus.** Chaque refus est nommé et ne produit aucune surface [CG-7].

| Code | HTTP | Cas | Source |
|---|---|---|---|
| `invalid_input` | 400 | Version sans empreinte, empreinte mal formée, emprise hors WGS 84, `facteur` non entier ou < 1 | [RTE l. 113-119] (repris) |
| `not_found` | 404 | Version absente, non publiée ou non consultable | [SRV l. 119] |
| `usage_refuse` | 403 | Usage `calcul` refusé ou inconnu (SD-4) | [SRV l. 136-139] |
| `produit_incompatible` | 409 | Produit demandé différent de celui de la version | [SRV l. 361] |
| `derive_absent` | 409 | Source distante, ou pas de dérivé local d'altitude | [SRV l. 362] |
| `empreinte_divergente` | 409 | Empreinte demandée ou recalculée différente de l'enregistrée | [SRV l. 366-367, 380-381] |
| `derive_modifie` | 409 | Fichier modifié pendant la lecture | [SRV l. 388] |
| `derive_illisible` | 503 | Lecture impossible | [SRV l. 394] |
| `terrain_indisponible` | 503 | Aucun volume terrain configuré | [SRV l. 376] |
| `trop_grand` | 413 | Fenêtre au-delà du plafond serveur | [SRV l. 216] |
| *surface sans donnée* | 422 | Aucune valeur lue sur la version imposée | Nouveau code, sur le modèle de `profil_sans_donnee` [SRV l. 428] ; nom fixé par E2 |

Côté hôte (panneau Source), sans appel réseau : reçu mal formé ou d'un autre format, version ou empreinte du reçu différente
de la demande, produit différent, grille plus grande que le plafond (CS-9.1), révision périmée. Chaque cas laisse le mode 3D
**désactivé avec son motif**, en français dans le code et traduit dans `en.json` [CLAUDE.md « Interface bilingue »]. Le
motif actuel (« Le moteur 3D n'est pas encore raccordé au panneau Source. ») reste en place tant qu'E2 et E3 ne sont pas
levés [MODES l. 36].

**Frontière avec le noyau.** Le noyau reçoit des `MaillageGenerique {objetId, positions, indices, couleur, opacite}` ; il
ne calcule aucune géométrie et n'importe ni module ni `lib/calcul` [LOTS l. 13-19 ; CG-8]. Le panneau Source n'importe pas
le noyau en dehors de l'adaptateur prévu par SRC-4d [4D, « Fichiers autorisés »] ; `check-module-deps` et
`independance.test.ts` le contrôlent.

**Relation avec K1.** K1 (`geodata-vers-atelier-planche/1`) est le contrat d'un **site de projet** vers l'Atelier et la
Planche, avec zéro déclaré et profils C3 [K1]. Le mode 3D de Source n'a pas de projet (module GeoData autonome des projets,
CLAUDE.md). Ce contrat ne modifie pas K1. Le reçu surfacique pourra servir plus tard au raccord des hôtes K1 (K1-M2) ; ce
serait une décision séparée.

## 11. Ce qui reste à la voie C (E2, reçu surfacique)

Lot à attribuer par le coordinateur, après visa de cette spécification. Périmètre attendu :

1. Une route `POST` sous `/geodata/api/terrain/…` qui reçoit la demande CS-3 et rend le reçu CS-4, en réutilisant
   `sourcePubliee`, `exigerUsage`, `verifierVersionProfil` et la procédure de `lireProfilVerifie` (CS-6), et `lireFenetre`
   pour la lecture de la fenêtre native avec son budget [SRV]. Aucune table ni migration n'est nécessaire pour la lecture
   elle-même ; un lien retenue → version de terrain, s'il est décidé plus tard (SD-2), ferait l'objet d'un lot séparé.
2. La constante de format, déclarée dans un seul module de `packages/geodata-model` et inscrite à la garde
   `formats-contrats.test.ts` (SD-1).
3. Un lecteur pur du reçu côté web (forme stricte, refus nommés), sans dépendance au noyau.
4. Tests, au minimum : version substituée, empreinte substituée, dérivé modifié pendant la lecture, droit `calcul` refusé et
   inconnu, produit incompatible, source distante, emprise trop grande, surface sans donnée, lacunes NoData rendues `null`,
   `facteur` respecté sans moyenne ; les suites sur base passent par DB-3 et sont déclarées si elles ne tournent pas.

## 12. Ce qui reste à la porte Q (E3, témoin MNT/MNS)

1. Un témoin **qualifié** : une version de terrain `MNT` ou `MNS` publiée avec sa fiche de source qualifiée
   (`docs/geodata/sources/`), son édition, son empreinte SHA-256 de dérivé, sa référence verticale telle que publiée et ses
   droits par usage, dont `consultation` et `calcul` autorisés (SD-4).
2. Le témoin doit être **local** (dérivé d'altitude dans le volume) : une source distante ne donne pas de reçu (CS-1.3).
3. État constaté : le GLO-90 est la source attendue pour le scénario 10.1, mais ses clauses par usage (SRC-6a.2) et le relevé
   des preuves sur le banc (SRC-6a.3) sont **bloqués** [6AB]. La fiche `copernicus-dem-mar-altitude` existante est une
   couche du catalogue général rééchantillonnée par moyenne, pas une version de terrain (CS-1.4) ; elle ne peut pas servir
   de témoin (SD-2).
4. Puis la recette du mode 3D sur ce témoin, en navigateur sans GPU [4D], avec relevé du motif quand le témoin manque.

## 13. Décisions à trancher

Le coordinateur a tranché le 21.12.2026 à 12 h 27 (heure suisse) : les options recommandées sont retenues pour SD-1 à SD-9.

| N° | Question | Options | Décision |
|---|---|---|---|
| SD-1 | Nom du format du reçu | (a) chaîne `geodata.<nom>/1` fixée par le lot E2 et déclarée dans un seul module ; (b) nom fixé ici | **(a)** : le nom naît avec le code qui le déclare (garde G25) |
| SD-2 | Lien entre une retenue de Source et une version de terrain | (a) lien attesté en base, écrit par une publication ou une qualification ; (b) aucune passerelle : seules les versions de terrain alimentent la 3D, la retenue d'une couche raster ne l'active pas | **(b) d'abord**, (a) par lot séparé si un besoin est constaté ; jamais de lien déduit d'un titre ou d'un code |
| SD-3 | Sources distantes (fond mondial TER-09) | (a) exclues du contrat : pas de dérivé local, pas de reçu ; (b) reçu distant à définir | **(a)** : c'est l'état du reçu de profil [SRV l. 362] |
| SD-4 | Droits exigés pour l'affichage 3D | (a) `consultation` + `calcul` ; (b) (a) + `tuiles` | **(a)**, aligné sur le reçu de profil ; (b) si la qualification des droits l'impose |
| SD-5 | Exagération verticale | (a) aucune ; (b) réglable dans la vue, valeur toujours affichée | **(a)** pour le premier lot ; (b) seulement par interactivité dans la vue, avec l'échelle visible |
| SD-6 | Forme de l'emprise | (a) rectangle WGS 84 ; (b) polygone (Bloc, Parcelle) avec masque | **(a)** : le masque polygonal suppose un rattachement qualifié, encore bloqué [6AB, SRC-6b.2] |
| SD-7 | Plafond de points côté Source | (a) réutiliser `PLAFOND_POINTS_TERRAIN_SITE` ; (b) plafond propre, déclaré comme écart | **(a)** : même tenue téléphone, aucun nombre nouveau |
| SD-8 | Bâti et hauteurs | (a) hors de ce contrat, mandat séparé ; (b) inclus | **(a)** : volumes et hauteurs ont d'autres sources et d'autres droits |
| SD-9 | Version remplacée | (a) reçu seulement sur `publie` ; (b) aussi sur `remplace`, comme la restitution d'export | **(a)** : c'est la règle de `sourcePubliee` ; une version remplacée affiche son motif |

## 14. Vérification attendue

Le lot E2 et le raccord SRC-4d qui se réclament de ce contrat montrent : (1) un test par ligne de refus du §10 qui les
concerne ; (2) un test de lacune (NoData → `null`, aucun triangle sur une lacune) ; (3) un test d'absence de
suréchantillonnage (`facteur` entier, valeurs égales aux cellules natives) ; (4) un test de reproductibilité (même reçu ⇒
même maillage) et de non-recalcul par couleur ou caméra ; (5) un test de révision périmée ; (6) le respect de
`frontieres.json` (`check-module-deps`) et de `independance.test.ts` ; (7) la recette sans GPU sur le témoin qualifié (E3),
ou le motif relevé s'il manque.

## Historique

| Version | Date | Changement |
|---|---|---|
| 0.1 | 21.12.2026 | Première rédaction à la demande du coordinateur ; décisions SD-1 à SD-9 proposées |
| 1.0 | 21.12.2026 | Visa du coordinateur (12 h 27) : E1 levé ; recommandations SD-1 à SD-9 adoptées comme décisions |

**English summary.** This document specifies the surface contract for Source's 3D mode (SRC-4e), lifting gap E1 of the
blocker sheet. It writes no data value: altitudes, grid steps, accuracy, vertical reference and rights all come from the
published terrain version. The contract reuses the existing attested profile receipt procedure (imposed version, SHA-256 of
the local altitude derivative checked before and during reading, rights re-checked afterwards), reads native cells only
(integer decimation, no resampling), keeps NoData as `null`, converts frames explicitly, keeps colour and camera out of the
calculation key, and lists named refusals. What remains: the surface receipt route and reader for lane C (E2), a qualified
local DTM/DSM witness through gate Q (E3, GLO-90 still blocked), and nine decisions (SD-1 to SD-9), settled by the coordinator on the recommended options (version 1.0).
