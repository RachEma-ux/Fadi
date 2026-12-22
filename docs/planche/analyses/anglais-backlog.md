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

## Décisions prises, à garder

- Noms d'outils : aucun renommage, ni en français ni en anglais (registre, raccourcis et recettes en dépendent). Quinze
  noms anglais restent proches de ceux de l'autre logiciel.
- En-têtes des CSV et documents produits : en français (D-163, pas d'exception).
- Valeurs entre guillemets : jamais traduites, sauf les gabarits déclarés « choix de Fadi » (`GABARITS_CHOIX_FADI`,
  `apps/web/src/lib/i18n/traduire.ts`).

## Laissé tel quel

- Atelier : titres de tableaux et de vues des feuilles (« « {titre} » dépasse le cadre… ») et libellés de paramètres de
  scripts, entre guillemets. L'application ne distingue pas un titre saisi d'un titre fourni : ils ne se traduisent pas.
