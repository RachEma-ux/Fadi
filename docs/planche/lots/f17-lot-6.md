# Famille F17 « Analyses » — lot 6 : irradiation depuis un fichier météo

Feuille de route : `analyses/familles/F17-Analyses/Feuille de Route - F17 Analyses (énergie, soleil, structure).md`
(tableau des lots, ligne 6 ; mission M6 de `Mission.md`, D9-F9b-014, XL). Décision de Roch du 29 novembre 2026 (point 3) :
l'irradiation **seulement à partir d'un fichier météo EPW sourcé**, sinon « non évaluée ». Maquettes
`maquettes/f17-lot6/f17-lot6a-fichier-meteo.png`, `f17-lot6b-carte-irradiation.png`, `f17-lot6c-non-evaluee.png` (dossier
partagé F17), validées par le coordinateur sous délégation de Roch (**n° 104**, 5 décembre 2026), toutes les
recommandations du README acceptées : raccourcis Maj+T Maj+I / Maj+L / Maj+J, source obligatoire, écart proposé de 50 km
réglable, une valeur 9999 refuse le fichier, diffus isotrope « masques déduits » par défaut, réfléchi seulement avec un
albédo sourcé, valeur par an seulement sur l'année entière, archivage du fichier EPW en base (borne dédiée de 2,5 Mo,
colonne `source`, calcul refusé si l'archivage échoue).

Le lot réutilise le socle 0 sans en écrire un second : mêmes faces choisies, même grille et même pas (réglés dans la
section « Heures d'ensoleillement »), même palette et même légende, même travailleur hors du fil principal.

## Modèle et calcul (`packages/sandbox-planche-model/src/irradiation.ts`)

| Entrée | Où |
|---|---|
| Lecteur EPW pur : en-tête LOCATION (lieu, région, pays, source déclarée, latitude, longitude, fuseau, altitude), 8 760 heures (global, direct normal, diffus horizontaux, Wh/m²) ; refus motivés `illisible`, `lieu`, `heures` (nombre ou ordre), `manquantes` (une seule valeur 9999, négative ou illisible) | `lireEpw` |
| Écart entre le lieu du fichier et l'Emplacement (haversine), proposé 50 km, réglable | `distanceKm`, `ECART_LIEU_PROPOSE_KM` |
| Refus du calcul : `emplacement` (latitude et longitude exigées), `meteo` (non évaluée), `source`, `ecart` (avec la distance), `albedo` (sans source ou hors de 0 à 1), `dates`, grille (`faces`, `pas`, `trop`) | `preparerIrradiation` |
| Par point de la grille : direct = DNI × cos(incidence), soleil au milieu de l'heure (heure normale du fichier), levé, devant la face, hors des masques (`silhouetteMasques`, `estMasque`) ; diffus isotrope DHI × part du ciel vue (ciel libre (1 + cos β)/2, ou directions masquées déduites) ; réfléchi GHI × albédo × (1 − cos β)/2 seulement avec un albédo sourcé | `calculerIrradiation` (générateur), `tableCiel`, `partCielVue` |
| Statistiques par face : moyenne pondérée par l'aire, min, max, aire, énergie (kWh), parts directe / diffuse / réfléchie, part du direct masquée ; `conformite: "non-evaluee"` ; valeur par an seulement si la période couvre les 365 jours | `FaceIrradiee`, `ResultatIrradiation` |
| CSV au format du lot 3 : fichier et lieu, source saisie, écart, période, hypothèses, conformité non évaluée ; une ligne par face | `csvIrradiation` |

Hypothèses écrites avec chaque résultat (`hypothesesIrradiation`) : rayonnements du fichier tels quels ; soleil NOAA sans
réfraction au milieu de chaque heure, à l'Emplacement ; modèle du diffus ; réfléchi évalué ou non ; masques = objets de la
Planche par tranches de 2° ; relief lointain et bâtiments non modélisés non évalués. Aucune donnée climatique, aucun
albédo, aucune ville de référence dans le code.

## Base de données et API (règle « Interface ≠ base de données »)

- Migration `apps/api/src/db/migrations/0030_sandbox_fichiers_source.sql` (expand seul) : colonne facultative `source`
  de `sandbox_fichiers_extensions`. Retour arrière : aucun, l'image précédente ignore la colonne.
- `FICHIERS_DU_COEUR` : identifiant réservé `planche-meteo` → `fadi-meteo/1`. `POST /sandbox/preferences/fichiers` :
  pour `planche-meteo`, `source` obligatoire (1 à 500 caractères), borne de 2 500 000 octets et caractères
  (`BORNES_METEO`, corps de requête 3 600 ko) ; `source` facultative pour les autres identifiants, dont les bornes ne
  changent pas. Le même fichier rangé de nouveau garde une seule archive ; la dernière source saisie est gardée. La source
  est rendue par la liste et la lecture.
- La Planche range le fichier tel quel avec sa source **avant** tout calcul ; un archivage refusé (connexion, trop lourd,
  serveur) refuse le calcul avec son motif.

## Interface (maquettes n° 104)

| Entrée | Où |
|---|---|
| Section « Irradiation » du panneau Ombres, sous « Heures d'ensoleillement » : lire un fichier météo (sélecteur de fichier `.epw`), fichier, lieu, coordonnées, fuseau et altitude, source déclarée dans le fichier, heures lues, écart à l'Emplacement et écart admis, source saisie (obligatoire, archivage annoncé), période du / au, diffus du ciel, albédo et sa source, « Calculer l'irradiation » avec son motif s'il est refusé, avancement et « Annuler », refus motivés | `panneaux-f17.tsx` `SectionIrradiation` ; `Planche.tsx` |
| Sans fichier : « Fichier météo : aucun », « Irradiation : non évaluée », Calculer grisé avec son motif | `SectionIrradiation` |
| Carte en kWh/m² (un carré par point à la couleur de sa classe), légende commune « Irradiation (kWh/m² par an) » ou « sur la période », affichage seul ; une seule carte à la fois avec celle des heures | `vue-planche.ts` `poserAnalyseSolaire` (inchangé) ; `LegendeAnalyse` (décimales) |
| Tableaux par face (aire, moyenne, min, max, kWh ; direct, diffus, réfléchi, direct masqué), unité, hypothèses, « Conformité : non évaluée », « Exporter le CSV », « Effacer la carte » | `SectionIrradiation` |
| Calcul hors du fil principal : le travailleur du lot 3 reçoit le genre « irradiation » | `ensoleillement.worker.ts`, `irradiation-hors-fil.ts` |
| Textes des refus (composés des champs du refus, traduits) et lecture des champs saisis | `irradiation-ui.ts` |
| Archivage avec la source | `preferences/client.ts` `archiverFichierExtension(…, source)` |

Règle d'or : famille `emplacement`, porte Site (Maj+T), panneau Ombres. Lettres vérifiées libres contre main, l'extension
Site (test `extension-site.test.ts` vert) et `portes-lettres.md`.

| Commande | Icône (Tabler) | Raccourci | Panneau |
|---|---|---|---|
| `irradiation` — Calculer l'irradiation | `sun-electricity` | Ctrl+Maj+Espace, Maj+T, Maj+I | Ombres |
| `lire-fichier-meteo` — Lire un fichier météo (EPW) | `temperature-sun` | Ctrl+Maj+Espace, Maj+T, Maj+L | Ombres |
| `exporter-irradiation-csv` — Exporter l'irradiation en CSV | `file-type-csv` | Ctrl+Maj+Espace, Maj+T, Maj+J | Ombres |

## Écarts déclarés par rapport aux maquettes

- Icônes : la maquette proposait `cloud-upload` (lire) et `file-spreadsheet` (CSV), déjà prises au registre (le test exige
  des pictogrammes uniques) : `temperature-sun` et `file-type-csv`, deux icônes Tabler existantes et libres.
  `sun-electricity` existe et est retenue telle quelle.
- Écart admis : la maquette l'écrivait dans la ligne « Écart à l'Emplacement » (« admis : 50 km ») ; il est réglable
  (point 4 validé) et le refus invite à l'élargir, d'où un champ « admis (km) » sous la ligne.
- Les faces sans objet sont nommées « face 1 », « face 2 »… comme au lot 3 (Fadi ne devine pas « Façade sud »).
- La maquette 6c liste plusieurs refus pour l'exemple ; la section en montre un à la fois, celui de la dernière action.
- La légende est en bas à gauche de la vue, comme au lot 3.

## Contrôles

- `packages/sandbox-planche-model` : `irradiation.test.ts` (16 tests, fichiers EPW synthétiques fabriqués dans le test,
  cas calculables à la main), `registre-sandbox.test.ts` ; suite complète verte.
- `apps/web` : `irradiation-ui.test.ts` (5 tests : textes des refus, champs, disponibilité, calcul sans travailleur),
  tests du Sandbox verts (dont `extension-site.test.ts`, `pictogrammes.test.ts` après régénération).
- `apps/api` : `sandbox-fichiers.test.ts` (bornes météo) et `app.test.ts` (archive `planche-meteo` avec sa source) —
  suites sur base garde DB-3 : exécutées en CI. `migrations.test.ts` (lint des migrations) vert.
- Recette `apps/web/e2e/planche-irradiation.mjs` (CI, tranche `planche`) : 36 contrôles verts en local ; non-régression `planche-heures-ensoleillement.mjs`
  et `interface-anglais.mjs` vertes en local (5 décembre 2026).
