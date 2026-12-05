# SU-1 — Plan d'implémentation

## 1. Modèle pur (`packages/geodata-model/src/registre/`)

| Fichier | Contenu |
| --- | --- |
| `disponibilite.ts` | `MODALITES_DISPONIBILITE` (`permanent`, `distant`, `hybride`), `ACQUISITION_A_LA_DEMANDE`, `PORTEES_DONNEE` (`commune`, `privee`), libellés, `CORRESPONDANCE_POLITIQUES`, `correspondancePolitique`, `modalitesCandidates`, `porteeCandidate` |
| `acquisition.ts` | Porte d'acquisition : `diagnostiquerAcquisition` (conditions de la source + forme demandée), `evaluerAcquisition` (+ budget, durée de cache), `droitsRequis`, `LIBELLES_MOTIFS`, `libelleMotif` ; usages = `USAGES` de `droits.ts` |
| `registre-sources.ts` | `lireRegistreSources` (validation complète, reprise de #688 et renforcée), `conditionsDeSource`, `texteRechercheSource`, `lireFiltresRegistre` |
| `registre.test.ts` | registre synthétique, cas de refus, registre livré réel, correspondances, porte |

Règles : registre refusé en entier à la moindre incohérence (schéma, doublon, lien inverse absent, niveau de preuve hors
légende, usage ou état de droit inconnu, comptages déclarés faux, `autorisation_exploitation` ≠ `false`). Un droit absent
vaut `inconnu`. Connecteur vérifié seulement si `verification_connecteur = "verifiee"`, couverture seulement si
`couverture_effective = "verifiee"` (valeurs à employer par SU-2 le jour où une preuve existe) ; qualité toujours « non
évaluée » (le registre ne la porte pas) ; aucune version qualifiée n'est rattachée en SU-1.

## 2. Porte d'acquisition

Motifs : `source`, `version`, `connecteur` (distant, hybride ou toute acquisition à la demande), `couverture`, `qualite`,
`confidentialite` (portée privée + appel distant sans divulgation autorisée), `portee` (demande privée vers stockage
commun), `droit:<usage>` (consultation + usage demandé ; `stockage` + `telechargement` pour permanent ; `stockage` pour
hybride ; `commercial` si usage commercial), puis pour un plan seulement `budget` et `duree-cache` (hybride : entier
strictement positif ; aucune borne maximale n'est fixée par le code — décision SU-5). Tous les motifs sont rendus, jamais
seulement le premier.

## 3. Correspondance des valeurs `politique_candidate` du JSON (le JSON n'est pas réécrit)

| Valeur du JSON | Modalité | Portée | Remarque |
| --- | --- | --- | --- |
| `Permanent` | `permanent` | `commune` | stockage durable |
| `Hybride` | `hybride` | `commune` | distant + cache à durée bornée |
| `Distant` | `distant` | `commune` | aucune copie |
| `Privé` | non évaluée | `privee` | voie privée, modalité à qualifier |
| `Calcul dérivé` | non évaluée | non évaluée | production dérivée (niveau X), hors énumération |

L'acquisition `a-la-demande` n'est jamais déclarée par le registre : c'est un paramètre de la demande. Une valeur absente
de la table n'a aucune correspondance (test : chaque valeur du registre livré a sa ligne).

## 4. Base (`apps/api/src/db/migrations/`)

`init.sql` est gelé (empreinte contrôlée) : l'évolution passe par des migrations numérotées.

- `0023_geodata_registre_sources.sql` : rôle `registre` ajouté à `geodata_fichiers_role_check` (`NOT VALID`) ; tables
  `geodata_registre_chargements` (une ligne par empreinte), `_niveaux_preuve`, `_domaines`, `_familles`,
  `_sous_familles`, `_sources` (colonnes du registre + `droits` jsonb + `politique_candidate` text[] + `brut` jsonb (objet
  du fichier tel quel) + `texte_recherche`), `_liens` (clé sous-famille + source, `ordre`). `retire_le` partout : rien
  n'est effacé. `CHECK (autorisation_exploitation = false)` : aucune activation possible en SU-1.
- `0024_geodata_registre_sources_validate.sql` : `VALIDATE CONSTRAINT` du rôle.
- `schema-ecart.test.ts` : les 7 tables ajoutées à la liste des tables SQL seulement.

Numérotation : 0023 / 0024 suivent `main@737d2de1` (dernière : 0022). Si un autre lot fusionne d'abord une 0023, renuméroter
avant fusion (aucune migration n'est encore appliquée nulle part).

## 5. Chargement (chaîne d'import existante)

`apps/api/src/lib/geodata/registre-sources.ts` : `chargerRegistreSources(pool, dossier)` (transaction, verrou consultatif
`geodata_registre_sources`) → contrôle complet → archive du fichier tel quel (`geodata_fichiers`, rôle `registre`) → si
l'empreinte est celle du dernier chargement : rien → sinon upserts par lot (`jsonb_to_recordset`), retrait des lignes
absentes, ligne de chargement, journal `registre.sources.charge`. Appelé par `geodata-reference --archiver` (donc l'import
automatique au démarrage) et par la nouvelle option `--registre-sources` (archive + registre seuls, employée par la
recette). `archive-fichiers.ts` range `registre/…` sous le rôle `registre`.

## 6. API

`apps/api/src/routes/geodata/registre-sources.ts`, monté dans `routes/geodata/index.ts` (compte connecté, comme tout
GeoData) :

- `GET /registre-sources` — `domaine`, `famille`, `sous-famille`, `niveau-preuve`, `texte` (contrôlés par
  `lireFiltresRegistre`, liés en paramètres SQL) ; réponse `{ registre: null }` si aucun chargement, sinon métadonnées,
  légende, taxonomie complète, `total` et sources filtrées (droits complétés par `lireDroits`).
- `GET /registre-sources/:id/diagnostic` — `usage`, `modalite`, `portee`, `a-la-demande` facultatifs ; évalue la porte sur
  les conditions lues en base pour chaque modalité candidate ; `planEvalue: false`, `execution: false`. Remplace la route
  `/plan` de #688, qui évaluait des conditions fixes.

## 7. Interface

`apps/web/src/modules/geodata/panneaux/SourcePanel.tsx` (reprise de #688) : filtres envoyés au serveur (recherche après
300 ms), légende des preuves de la base, état vide « Registre absent de la base », diagnostic avec libellés du modèle,
droits par usage (`LIBELLES_USAGES`), données affichées `translate="no"`. `PageGeoData.tsx` : panneau après la carte ;
`geodata.css` : 46 % à droite, colonne sous la carte au-dessous de 700 px. Aucun outil ni raccourci nouveau (onglet de
page, comme les autres onglets).

## 8. Tests

- `packages/geodata-model/src/registre/registre.test.ts` (13 tests) ; `tableau-de-bord.test.ts` (onglet `source`).
- `apps/api/src/lib/geodata/registre-sources.test.ts` (6 tests, exécuteur simulé, sans base : pas d'import de
  `db/client.ts`, donc hors garde DB-3, aucune entrée à ajouter à `scripts/check-api-tests-db3.mjs`).
- `apps/web/e2e/geodata.mjs` : sept onglets, état vide, chargement `--registre-sources`, compte, légende, filtre serveur,
  diagnostic, 390 px.
- Recette locale sur PostgreSQL 16 sans PostGIS (tables de la migration seules) : voir `HISTORIQUE.md`.

## 9. Apports de #710 repris dans SU-1 (aucune perte)

Consigne du maître d'ouvrage (5 décembre 2026) : la fermeture d'une PR ne perd aucun élément prévu par le concept.
Comparaison élément par élément de #710 (`6d109221`, fermée sans fusion) avec SU-1 :

- registre JSON : blob identique ; validation documentaire, onglet Source, diagnostic d'acquisition : couverts par SU-1 ;
- `packages/geodata-model/src/analytique-environnement.ts` et son test (preuve de résultat analytique, interpolation
  bilinéaire sans extrapolation, NoData jamais lu comme zéro, champ vectoriel est / nord) : **repris tels quels dans
  SU-1** ; SU-6 les branche sur le rendu ;
- porte d'acquisition : le refus de portée croisée est désormais appliqué dans les deux sens (une demande commune ne
  range pas sa copie dans un espace privé), comme dans #710.
