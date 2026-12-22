# Planche en anglais : backlog (22.12.2026)

Suite des lots « Planche en anglais » 1 à 3. Rien ici n'est engagé ; chaque famille sera un lot à part, sur décision.

## Textes du modèle (`packages/sandbox-planche-model`)

Environ 865 textes candidats (avis, refus, libellés), dont 452 de 40 caractères au plus. Ce relevé contient des faux
positifs (messages de développeur, textes jamais affichés). Familles, par nombre de textes :

- Agents et assistants : `agents-planche.ts` (57), `agents-mcp.ts` (23).
- Géométrie et saisie : `geometrie-libre.ts` (42), `saisie-vcb.ts` (41), `inference.ts` (étiquettes anglaises propres au modèle).
- Extensions : `services-extensions.ts` (42), `protocole-extensions.ts` (35), `extensions-sandbox.ts` (18),
  `fichiers-extensions.ts` (13), `saisies-extensions.ts` (11). Pile en attente de fusion : à traiter après elle.
- Échanges et formats : `formats-3d.ts` (40), `gltf-lot.ts` (19), `ifc-structure.ts` (11), `ifc-step.ts` (10).
- Scripts et composants : `scripts.ts` (28), `composants-dynamiques.ts` (27), `composants-l8.ts` (20), `variation.ts` (12).
- Feuilles : `feuilles.ts` (22).
- Escaliers : `escaliers-p118.ts` (16), `escaliers-supports.ts` (12), `escaliers-collisions.ts` (11).
- Analyses : `irradiation.ts` (14), `ombres-capturees.ts` (13), `nuage-points.ts` (13).

## Relevé du 22.12.2026 et lots accordés

Relevé sur la branche réunie : 1 101 littéraux français candidats dans le modèle (plafond, faux positifs compris), 966 à
l'écran, 136 dans un fichier seulement. Ce qui ne part que dans un fichier (en-têtes CSV, propriétés IFC, documents
produits) reste en français. Ordre accordé : A outils, C refus et avis de saisie, D échanges et analyses, E feuilles et
« autres ». Reportés : marque de provenance des noms fournis par Fadi (un nom enregistré s'affiche tel quel, même
« Mur »), extensions (après leur pile), agents (non affichés).

- Lot A, outils : fait. Le relevé brut (« 280 ») comptait les fiches de relevé de l'autre logiciel (`PANNEAUX`, jamais
  affichées) et des morceaux de phrases déjà traduites entières. Restaient 101 textes affichés : conditions des étapes,
  refus et consignes des machines d'outils, formes attendues par Mesures. Essai `lib/i18n/outils-anglais.test.ts`
  (traduction et longueur) ; captures à 390 et 1280 px : `apps/web/e2e/planche-anglais-outils.mjs`, à jouer hors du
  serveur de préproduction.

## Décisions prises, à garder

- Noms d'outils : aucun renommage, ni en français ni en anglais (registre, raccourcis et recettes en dépendent). Quinze
  noms anglais restent proches de ceux de l'autre logiciel.
- En-têtes des CSV et documents produits : en français (D-163, pas d'exception).
- Valeurs entre guillemets : jamais traduites, sans exception (les gabarits « choix de Fadi » du lot 3 sont retirés).

## Laissé tel quel

- Atelier : titres de tableaux et de vues des feuilles (« « {titre} » dépasse le cadre… ») et libellés de paramètres de
  scripts, entre guillemets. L'application ne distingue pas un titre saisi d'un titre fourni : ils ne se traduisent pas.
