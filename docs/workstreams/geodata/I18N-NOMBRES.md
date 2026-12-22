# I18N-NOMBRES · Nombres en anglais : écrits en français, convertis par la traduction

Base : tête finale T12 `00ddcf604`. Relecture T12 du 22.12.2026 : P2-2 (nombres anglais faussés par 1 000) et les trois
P3 du traducteur commun (`traduire.ts`). Arbitrage du coordinateur (22.12.2026) : voie intermédiaire. GeoData et les
écrans hors Planche et Studio sont corrigés maintenant. Planche et Studio suivent dans un second lot, après les fusions
en cours, sur la base du relevé ci-dessous.

## Défaut

En anglais, la traduction de l'affichage relit tout nombre comme français : virgule décimale en point, espace de
milliers en virgule. Un nombre déjà écrit à l'anglaise par le code (`toLocaleString(LOCALE)`, `LOCALE = en-GB`) est donc
faussé : « 1,234 » devient « 1.234 », soit mille fois moins. Seul un nombre **groupé** (1 000 ou plus, groupement actif)
est faussé. Un décimal de moins de 1 000 (« 12.5 ») garde son point, car la traduction ne convertit que la virgule.

## Ce que fait le lot

- `lib/i18n/index.ts` : `NOMBRES = "fr-FR"`, paramètre régional de tout nombre d'un texte d'interface. `LOCALE` reste
  réservé aux dates et aux tris.
- Appels passés de `LOCALE` à `NOMBRES` : `PanneauRelief`, `AnalysesModule`, `DesignReview`, Atelier (`Affichage`,
  `BatimentP2`, `Bois`, `Documentation`, `Mecanique`, `Reseaux`, `SolideExact`, `Structure`, `Tolerie`), Parcours
  (`HarmoniePanel`, `MapTilerCard`, `StepForm`), Programmation (`ProgrammeRepartition`, `ProgrammeTransferFold`),
  `ParcelleTool`. Dans GeoData, `TableauDeBord` était déjà en `fr-FR` : sa constante locale prend le nom `NOMBRES`.
  Les dates de ces fichiers restent en `LOCALE`.
- Contrôle `lib/i18n/nombres-interface.test.ts` : il repère `toLocaleString(LOCALE…)` et `Intl.NumberFormat(LOCALE…)`
  sur un nombre (une date est reconnue et admise). Les fichiers restants sont listés avec leur nombre d'appels. Un
  nouvel appel ailleurs fait échouer l'essai, et un fichier corrigé doit sortir de la liste : elle ne peut que
  rétrécir.
- Traducteur (`traduire.ts`), trois P3 :
  1. L'espace ordinaire ne groupe plus jamais : « Tél. 022 123 456 », « HEA 200 300 » et « rue 5 100 Casablanca »
     restent tels quels. Seules l'espace fine et l'espace insécable entre chiffres groupent. Elles sont gardées à la
     normalisation, alors que toute autre suite d'espaces devient une espace ordinaire.
  2. Un morceau inconnu placé à côté d'un morceau traduit passe ses nombres à l'anglaise : « Bâti · 12,5 m² · Voirie »
     donne « Bâti · 12.5 m² · Roads », et « Mur · 1 000 » donne « Wall · 1,000 ».
  3. L'idempotence est tenue par `dom.ts`, nœud par nœud ; le traducteur ne retient aucune sortie (une mémoire des
     sorties relisait « 12,345 m » comme anglais après un « 12 345 m » affiché : mille fois trop grand).

## Relevé des appels restants (Planche, Studio) pour le second lot

Règle : un appel peut afficher un nombre faux en anglais si sa valeur peut atteindre 1 000, groupement actif, dans un
texte traduit. Sous `translate="no"`, `LOCALE` donne déjà le bon format : la correction doit alors garder `LOCALE`, ou
sortir le nombre du bloc non traduit.

| Fichier | Ligne(s) | Valeur | Faux possible | Raison |
|---|---|---|---|---|
| `sandbox/planche/Planche.tsx` | 4657, 13089, 13132, 13160 | triangles, borne d'import | Oui | comptes de triangles, couramment au-dessus de 1 000 |
| `sandbox/planche/Planche.tsx` | 8662, 8665, 8803, 12821, 13100, 13645, 13884, 13904 | triangles d'une référence, d'un IFC, d'une présentation | Oui | idem |
| `sandbox/planche/Planche.tsx` | 12950, 13101 | triangles avant et après allègement | Oui | idem |
| `sandbox/planche/Planche.tsx` | 12951, 13101 | écart d'allègement (mm), seuil | Peu probable | millimètres, 3 décimales, sous 1 000 |
| `sandbox/planche/Planche.tsx` | 8956 | traits, arcs d'une page PDF | Oui | comptes |
| `sandbox/planche/Planche.tsx` | 13082, 21631, 21641 | progression (fait, total), borne, triangles par seconde | Oui | comptes |
| `sandbox/planche/Planche.tsx` | 13887 | taille en ko | Oui | ko au-dessus de 1 000 sous 1 Mo près |
| `sandbox/planche/Planche.tsx` | 13887, 21627 | taille en Mo, 1 décimale | Peu probable | Mo sous 1 000 à l'import |
| `sandbox/planche/Planche.tsx` | 14227, 17021, 17025 | points d'un nuage, tranche | Oui | comptes |
| `sandbox/planche/Planche.tsx` | 17025 | boîte d'un nuage (m, 2 décimales) | Oui | relevé de site au-delà de 1 000 m possible |
| `sandbox/planche/Planche.tsx` | 13362 | largeur, hauteur redressées | Oui | dimensions sans borne |
| `sandbox/planche/Planche.tsx` | 13418 | surface d'un volume (m², 1 décimale) | Oui | surfaces au-delà de 1 000 m² |
| `sandbox/planche/Planche.tsx` | 9093, 13287, 13410, 13436, 13178 | longueurs (m), largeur de porte, déplacement | Peu probable | longueurs d'ouvrage sous 1 000 m |
| `sandbox/planche/Planche.tsx` | 12505 | déplacement d'un geste (3 décimales) | Peu probable | idem |
| `sandbox/planche/Planche.tsx` | 7297 | angle du nord | Non | moins de 360 |
| `sandbox/planche/panneau-pdf-recu.tsx` | 139, 177 | traits, arcs, courbes, aplats ; borne d'aperçu (30 000) | Oui | comptes ; la borne vaut 30 000 |
| `sandbox/planche/panneau-pdf-recu.tsx` | 16 | mesures (1 décimale) | Peu probable | dimensions de page |
| `sandbox/planche/panneau-fonds.tsx` | 166, 193 | pixels (largeur, hauteur, u, v) | Oui | images de plus de 1 000 px |
| `sandbox/planche/panneau-fonds.tsx` | 17 | mesures, sans groupement | Non | `useGrouping: false` |
| `sandbox/planche/panneau-references.tsx` | 132, 133, 224 | triangles, points de recalage | Oui | comptes |
| `sandbox/planche/panneau-references.tsx` | 18 | mesures, sans groupement | Non | `useGrouping: false` |
| `sandbox/planche/panneau-debit.tsx` | 301 | surface d'un panneau (m²) | Peu probable | panneaux sous 1 000 m² |
| `sandbox/planche/panneau-debit.tsx` | 44, 320 | longueurs (m, chants) | Oui | cumul des chants au-delà de 1 000 m possible |
| `sandbox/planche/panneau-debit.tsx`, `panneau-plan-decoupe.tsx` | 85, 17 | détection du séparateur décimal (`1.5`) | Non | pas un affichage ; à aligner avec la saisie |
| `sandbox/planche/panneau-plan-decoupe.tsx` | 21 | mm courts, sans groupement | Non | `useGrouping: false` |
| `sandbox/planche/panneau-plan-decoupe.tsx` | 137 | chute (m²) | Peu probable | sous 1 000 m² |
| `sandbox/planche/panneau-dxf.tsx` | 136 | comptes d'objets (existant, à démolir, projeté) | Oui | comptes |
| `sandbox/planche/panneau-dynamique.tsx` | 34 | paramètre non métrique (4 décimales) | Oui | valeur libre, sans borne |
| `sandbox/planche/panneau-enveloppe.tsx` | 18 | mesures d'enveloppe (m, 2 décimales) | Oui | surfaces et volumes au-delà de 1 000 |
| `sandbox/planche/lecteur-presentation.tsx` | 25 | surface (m², 1 décimale) | Oui | surfaces au-delà de 1 000 m² |
| `sandbox/planche/planche-c3-consultation.tsx`, `-programme.tsx`, `-surfaces.tsx`, `-urbanisme.tsx` | 15, 22, 13, 10 | surfaces, totaux, mesures (15 chiffres significatifs) | Oui | totaux en m² au-delà de 1 000 ; une partie sous `translate="no"` (consultation, ligne 51) doit garder `LOCALE` |
| `sandbox/planche/planche-c3-site.tsx` | 39 | contenance, altitudes, latitude et longitude (6 décimales) | Oui | contenance au-delà de 1 000 m² |
| `sandbox/planche/assistant-integre.tsx` | 23 | coût (2 décimales) | Oui | montants au-delà de 1 000 |
| `sandbox/planche/recherche-locaux.tsx` | 34 | surfaces et brèches | Non | affichées sous `translate="no"` : `LOCALE` y est juste |
| `atelier/nouveau/planche/panneau-debit.tsx` | 36 | longueurs, surfaces | Oui | cumul au-delà de 1 000 |
| `studio/etudes/economie/*` (`ComparaisonEtude`, `DemandeEtude`, `DiagnosticEtude`, `EstimationEtude`, `FluxEtude`, `ScenarioEconomique`), `studio/etudes/scenarios/ComparaisonScenarios` (2) | 16, 14, 17, 18, 7, 10, 9–10 | montants, quantités | Oui | montants au-delà de 1 000 |
| `studio/chargement/PanneauRessources.tsx` | 38 (3) | tas en Mo, durées en ms, comptes | Oui | ms et comptes au-delà de 1 000 |
| `studio/espace/EspaceStudio.tsx` | 139 | surfaces (2 décimales) | Oui | surfaces au-delà de 1 000 m² |
| `studio/planche2d/architecture/PanneauArchitecture.tsx` | 35, 36 | volumes (m³), longueurs | Oui | volumes au-delà de 1 000 m³ |
| `studio/batiment/PanneauBatiment.tsx`, `comparaison/PageComparaison.tsx`, `planche2d/ListeElements.tsx`, `planche2d/accrochage/ChampMesures.tsx`, `exigences/PanneauExigences.tsx`, `vue3d/PanneauBooleen.tsx`, `vue3d/PanneauSubdivisions.tsx`, `vue3d/PanneauSurfaces.tsx`, `vue3d/Vue3DStudio.tsx` | 35, 25, 34, 31, 49, 20, 23, 26, 199 | mesures (3 décimales) | Oui | valeurs libres : aires et coordonnées au-delà de 1 000 |
| `studio/VariantWorkspace.tsx` | 872 | pas d'une grille (3 décimales) | Peu probable | pas sous 1 000 m |

« Peu probable » n'est pas « sûr » : une valeur de 1 000 ou plus reste faussée. Le second lot peut tout passer en
`NOMBRES`, sauf les blocs `translate="no"` et la détection du séparateur.

## Second lot (Planche et Studio, 22.12.2026)

Posé sur main avec le premier lot (cherry-pick de 4581a5ae8). Arbitrage du coordinateur : règle `NOMBRES`, traducteur sûr,
contrôle qui garantit qu'aucun nombre à l'anglaise n'arrive au traducteur.

- Planche et Studio : tout nombre affiché passe en `NOMBRES` (comptes de triangles, de points, de traits ; pixels ;
  surfaces ; longueurs ; montants ; Studio études, vues 3D, mesures, imports DXF et IFC, quantités, exigences). Les
  appels sans argument, en `undefined`, en « en » ou en variable de langue (F17, escaliers, ratios et récit de Studio 05)
  aussi. Les fonctions qui reçoivent le paramètre régional (`metres`, `formaterMetres`, `formaterQuantite`,
  `valeurAffichee`, `formatMontantChiffrage`, `dessinerCoteAngulaire`) reçoivent `NOMBRES` de leurs appelants.
- `planche-c3-consultation` : la surface sort du bloc `translate="no"` qui la contenait.
- GeoData : la valeur exacte d'une source dans le tableau du diagramme est marquée `translate="no"`, comme dans la série.
- Traducteur sûr : un nombre à forme anglaise certaine (« 1,000.0 », « 1,234,567 ») n'est jamais converti. « 1,234 » ne
  se devine pas et reste lu comme français : c'est le contrôle qui garantit qu'aucun affichage ne l'écrit à l'anglaise.
- Contrôle `nombres-interface.test.ts` élargi : `toLocaleString` et `Intl.NumberFormat` hors de `NOMBRES` et du français
  en clair (y compris sans argument, `undefined`, une variable, « en »), et tout `LOCALE` transmis à une fonction hors des
  API de dates et de tris. Exceptions nommées avec leur motif : lot « champ vide », autres lots, pile des extensions,
  paramètre reçu, affichage sous `translate="no"`, export CSV, séparateur de saisie, date.

## Preuves

- `nombres-interface.test.ts` : le repérage distingue un nombre d'une date, et la liste des restants est exacte.
- `traduire.test.ts` : espace ordinaire jamais groupée, nombre écrit par `NOMBRES` converti, morceau inconnu converti,
  aucune mémoire des sorties (`traduire-memoire.test.ts` aussi).
- Suites web complètes et typage : voir la quittance de livraison. Non joué ici : navigateur (aucun Chromium sur le
  poste).
