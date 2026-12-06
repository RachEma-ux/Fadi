# Famille F17 « Analyses » — lot 4 : capturer l'ombre, série, ombres cumulées

Feuille de route : `analyses/familles/F17-Analyses/Feuille de Route - F17 Analyses (énergie, soleil, structure).md`
(dossier partagé du projet), lot 4, mission M4 (D6-F9a-019, D6-F9a-036). Maquettes
`maquettes/f17-lot4/f17-lot4a-capturer-ombre.png`, `f17-lot4b-serie-ombres.png`, `f17-lot4c-ombres-cumulees.png`
(dossier partagé F17), validées par le coordinateur sous délégation de Roch (n° 105, 5 décembre 2026), avec toutes les
recommandations du README des maquettes (12 points).

## Ce qui est livré : modèle et calcul

| Entrée | Où |
|---|---|
| Ombre sur une face à un instant : triangles des objets visibles du côté du soleil, projetés selon la direction du soleil, réunion coupée au bord de la face (trous compris), contour orienté, aire exacte (formule de Green) | `ombres-capturees.ts` `ombreSurFace`, `calculerOmbre` |
| Projection écrite une seule fois avec F02 (« Projeter sur une face ») : son cœur `projeterSurContour` et `projeterPointSurPlan` sont exportés de `projeter-face-f02.ts`, `projeter` les appelle sans changer de comportement (17 tests F02 verts) | `projeter-face-f02.ts` |
| Refus motivés : pas d'Emplacement, face non choisie, date, heure, soleil couché, face qui tourne le dos au soleil, rien ne porte ombre ; série : pas (5 min à 4 h), heures inversées, plus de 96 heures | `calculerOmbre`, `serieOmbres` |
| Pose en un pas : un groupe par ombre, à la racine, « Ombre JJ.MM HH h MM », faces de l'ombre (zone éclairée enfermée laissée en trou), sous la balise « Ombres capturées » créée une fois (couleur de la balise « Étude solaire »), aire et soleil dans la description ; les ombres posées ne portent pas ombre | `poserOmbres`, `nomOmbre`, `descriptionOmbre`, `maillagesOmbre` |
| Ombres cumulées : part du temps à l'ombre pendant que le soleil est levé, par point et par face, et heures d'ombre ; c'est le générateur du lot 3 (`yield* calculerEnsoleillement` : même grille, même période, mêmes masques) | `calculerOmbresCumulees`, `ombresCumulees`, `ombresCumuleesDe` |

## Vérification de l'analyse

- **Hypothèses** écrites dans chaque résultat (`HYPOTHESES_OMBRE`, `HYPOTHESES_OMBRES_CUMULEES`) et dans les sections :
  soleil NOAA sans réfraction ; seuls les objets visibles de la Planche portent ombre ; relief lointain et bâtiments
  non modélisés non évalués ; la face est étudiée du côté de sa normale.
- **Unités** : m² (aires), % (part de la face, part du temps), h/j (heures d'ombre), degrés.
- **Conformité** : « non évaluée » sur tout résultat ; aucun seuil.
- **Résultats attendus** (tests `ombres-capturees.test.ts`, 13) : poteau 1 × 1 × 4 m sur un sol = 1 + |vx| + |vy| (à
  1e-6) ; coupe au bord et trou déduit ; anneau flottant = 12 m², le milieu éclairé n'est pas posé ; ombres qui se
  recouvrent = réunion ; accord > 98 % avec `estMasque` du socle, point par point ; auvent sur une façade sud ; refus ;
  série ; cour au nord d'un mur le 21 décembre = 100 % à l'ombre, sans mur 0 % ; nuit polaire refusée.

## Interface (maquettes validées, n° 105)

| Entrée | Où |
|---|---|
| Section « Capturer l'ombre » du panneau Ombres : face choisie (la sélection de la vue, comme les heures d'ensoleillement) avec son aire, soleil de la date et de l'heure des Ombres, « Capturer l'ombre », groupe créé, aire, part de la face, balise, conformité, hypothèses, refus motivés | `panneaux-f17.tsx` `SectionCapturerOmbre` ; `Planche.tsx` `capturerOmbre` (un refus au clavier écrit aussi son motif dans la section, `noterRefusSoleil`) |
| Section « Série d'ombres » : De / À / Pas (journée des Ombres), heures demandées (plafond 96), « Capturer la série », tableau d'un groupe par heure (aire, part) et des heures sans groupe avec leur motif | `SectionSerieOmbres` ; `capturerSerieOmbres` |
| Section « Ombres cumulées » : faces, pas de la grille (même poignée, même Mesures), points, période (mêmes valeurs que les heures d'ensoleillement), « Calculer », avancement et « Annuler », « Effacer la carte », tableau par face (moyenne, min, max en %, heures d'ombre par jour), définition de la part, hypothèses, conformité | `SectionOmbresCumulees`, `ChampsPeriode` (partagé avec le lot 3) ; `lancerCumul` |
| Calcul hors du fil principal : le travailleur du lot 3 reçoit `genre: "ombres"` ; pas de second travailleur | `ensoleillement.worker.ts`, `ensoleillement-hors-fil.ts` `calculerOmbresCumuleesHorsFil` |
| Carte et légende commune (palette des Couleurs d'analyse, 5 classes d'égale étendue, en %) en surcouche ; une carte à la fois (heures ou ombres cumulées) ; affichage seul | `vue-planche.ts` `poserAnalyseSolaire` ; `LegendeAnalyse` (classe en %) |

Règle d'or : famille `emplacement`, porte Site (lettres vérifiées libres sur main et contre l'extension Site).

| Commande | Icône (Tabler) | Raccourci | Panneau |
|---|---|---|---|
| `capturer-ombre` — Capturer l'ombre | `shadow` | Ctrl+Maj+Espace, Maj+T, F | Ombres |
| `capturer-serie-ombres` — Capturer la série | `clock-play` | Ctrl+Maj+Espace, Maj+T, Maj+S | Ombres |
| `ombres-cumulees` — Calculer | `brightness-half` | Ctrl+Maj+Espace, Maj+T, Maj+O | Ombres |

Capturer et la série modifient le modèle : refusées en lecture seule. Les ombres cumulées sont un affichage : permises
en consultation, comme les heures d'ensoleillement.

## Écarts déclarés par rapport aux maquettes

- La face choisie est la première face désignée dans la vue (la même désignation que les heures d'ensoleillement et
  les ombres cumulées) ; après une capture, la sélection reste la face, le groupe posé n'est pas sélectionné (sinon il
  deviendrait la face analysée).
- Le cadre « Refus motivés (exemples) » de la maquette était illustratif : la section montre le refus réel, un à la fois.
- Les champs de période des ombres cumulées sont ceux des heures d'ensoleillement (mêmes valeurs, modifier l'un modifie
  l'autre), comme le dit la consigne de la maquette c.

## Correctifs de relecture (Codex, PR #712)

- Les faces et objets sous une balise masquée, à toute profondeur, ne portent plus ombre (même règle que l'affichage,
  `geometrieVisible`) : `maillagesOmbre`, test « objets qui portent ombre ».
- La série d'ombres est calculée par le travailleur du lot 3 (`genre: "serie-ombres"`, `calculerSerieOmbresHorsFil`) :
  la Planche reste disponible ; « Un calcul est en cours. » s'affiche à la place du refus ; une seule série à la fois
  (Capturer la série refusée avec ce motif pendant le calcul) ; si le modèle change pendant le calcul, rien n'est posé
  (« résultat retiré, relancer le calcul ») ; la pose reste un seul pas d'annulation.
- `ombreSurFace` range les arêtes de découpe et les ombres dans une grille : même résultat, environ 5 fois plus rapide
  (3 200 triangles : 1,2 s → 0,24 s pour un instant).

## Contrôles

- `packages/sandbox-planche-model` : `ombres-capturees.test.ts` (13), `deformer-projeter-f02.test.ts` (17, F02),
  `registre-sandbox.test.ts` ; suite complète verte.
- `apps/web` : `ensoleillement-hors-fil.test.ts` (ombres cumulées par le même client), `heures-ensoleillement-ui.test.ts`
  (disponibilité des commandes) ; tests du Sandbox, `barres-outils.test.ts`, `extension-site.test.ts`,
  `plafonds.test.ts`, `pictogrammes.test.ts` verts ; `npm run typecheck` et `npm run build` verts.
- Recette `apps/web/e2e/planche-ombres-capturees.mjs` (CI, tranche `planche`). Non-régression :
  `planche-heures-ensoleillement.mjs`, `planche-etude-solaire.mjs`, `interface-anglais.mjs`.
