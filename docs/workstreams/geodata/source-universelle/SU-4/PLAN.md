# SU-4 — Plan d'implémentation

## 1. États (modèle pur, `packages/geodata-model/src/registre/matrice-disponibilite.ts`)

| État | Preuve exigée | Libellé |
| --- | --- | --- |
| `publie` | version publiée, commune, consultation autorisée (qualifiée, ou provisoire admise D-GD-54), source de prix non suspendue, d'une fiche rattachée à la sous-famille, **et** au moins un objet de sa couche dans le territoire (vecteur) ou emprise de grille qui le recoupe (raster) | Publié et consultable |
| `verifie` | source du registre dont `couverture_effective = "verifiee"` et dont le territoire déclaré nomme le pays (une source mondiale vérifiée reste « déclarée ») | Couverture vérifiée (registre) |
| `declare` | source du registre dont le territoire déclaré est lu « pays » (le pays choisi) ou « mondial » | Déclaré, non vérifié |
| `candidat` | source rattachée au territoire déclaré non interprétable ; publication dont l'emprise recoupe le territoire sans objet dedans, ou d'emprise inconnue | Candidat à qualifier |
| `aucun` | aucune source ni publication | Inconnu — aucune source répertoriée |

Une source du registre déclarée pour un autre pays, ou une publication hors emprise, est listée « hors du territoire » dans
la fiche et ne compte pas. Familles, domaines et total : nombre de sous-familles par état, jamais un pourcentage.
`exploitationCommerciale` : licence non commerciale (« BY-NC », « non commercial ») → refusée ; sinon droit `commercial`
(autorisé / refusé / inconnu → « non évaluée », bloquant).

## 2. Données (`docs/geodata/sources/registre/disponibilite-correspondances.json`)

Schéma `fadi-geodata/disponibilite-correspondances/1` :

- `fiches` : 63 fiches livrées rattachées (141 liens), chacune avec sa justification (titre, variable ou indicateurs de la
  fiche) ; `fiches_non_rattachees` : `osm-mar-apiculture` (élevage ou exploitation : choix non évident) ;
- `territoires_declares` : les 21 valeurs `territoire_declare` du registre livré ; `MA`, `FR`, `CH` → pays ; `Monde`,
  `Terres mondiales` → mondial ; les 16 autres (« Monde selon produit », « Quasi mondial », « Site », « Pays »…) →
  indéterminée. Une valeur absente de la table n'est jamais interprétée.

Contrôles (`lireCorrespondancesDisponibilite`) : schéma, doublons, justification obligatoire, codes de sous-famille du
registre en base, cohérence portée / pays, comptages déclarés ; test : chaque fiche livrée est rattachée ou motivée,
chaque territoire déclaré du registre livré est lu.

## 3. Base et chargement

- `0026_geodata_disponibilite.sql` (expand pur) : `geodata_disponibilite_chargements` (une ligne par empreinte, fiches
  non rattachées en jsonb), `geodata_disponibilite_territoires`, `geodata_disponibilite_fiches` (clé étrangère vers
  `geodata_registre_sous_familles`) ; `retire_le` partout. Le fichier est rangé sous `registre/` : rôle `registre` déjà
  admis par 0023.
- `apps/api/src/lib/geodata/disponibilite.ts` : `chargerCorrespondancesDisponibilite` (transaction, verrou consultatif,
  archive telle quelle, idempotent par SHA-256, retraits sans effacement, journal `disponibilite.correspondances.charge`) ;
  appelé par `geodata-reference --archiver` et `--registre-sources`, après le registre. Sans registre en base : refus,
  rien d'écrit.

## 4. API

`GET /disponibilite?pays=…[&code=…][&rang=…]` (`routes/geodata/disponibilite.ts`, compte connecté) : 400 si paramètre
invalide, 404 si le territoire n'est pas dans le découpage consultable, `{ matrice: null }` sans registre en base ;
sinon `matrice`, `correspondances` (null si non chargées : aucune publication rattachée, aucun territoire interprété) et
`emprises` (GeoJSON des versions publiées rattachées). Requêtes constantes écrites en entier, paramètres liés (garde
BD-2.5 inchangée). Territoire « pays » : unités du premier rang du pays.

## 5. Interface

`panneaux/Disponibilite.tsx`, troisième vue de l'onglet Source (« Registre documentaire · Disponibilité · Données
publiées ») ; territoire = unité choisie (barre territoriale ou clic), sinon pays courant ; légende à motifs + couleurs
des variables du module (aucune couleur nouvelle dans le CSS) ; filtre par état ; fiche de sous-famille ; emprises sur la
carte (`MoteurCarte.afficherEmprises`, calque hors composition, masqué à l'export comme le contour territorial). Le
contour du territoire choisi est celui de la barre territoriale (existant). Aucun outil ni raccourci nouveau (vue d'un
panneau, comme les modes de SU-1).

## 6. Tests

- `matrice-disponibilite.test.ts` (10 tests) : préséance, agrégation, absence de déduction, publication vecteur / raster,
  cas absents, usage commercial, paramètres, fichier de correspondances (refus) et fichier livré contre registre livré.
- `apps/api/src/lib/geodata/disponibilite.test.ts` (6 tests, exécuteur simulé, n'importe pas `db/client.ts` : aucune
  entrée dans `scripts/check-api-tests-db3.mjs`).
- `apps/web/e2e/geodata.mjs` : chargement des correspondances, vue Disponibilité, légende, somme des comptes = nombre de
  sous-familles, aucun « % », fiche d'une sous-famille inconnue.

## Limites connues

- « Publié » pour un raster repose sur l'emprise de la grille (rectangle), pas sur les cellules valides.
- La « couverture vérifiée » du registre est au niveau pays ; aucune source ne la porte aujourd'hui.
- Le registre ne porte pas de millésime : « non évalué » pour ses sources.
