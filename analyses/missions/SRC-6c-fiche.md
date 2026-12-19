# SRC-6c — Distinguer les motifs d’absence HCP

| Élément | État à la remise du plan |
| --- | --- |
| Responsable | Codex E |
| Base demandée | `413788bb3f7b81e30d38363da9fbfcbb455fdac4` |
| Branche locale | `codex/src-6c-hcp-indisponible` |
| Dépendance | PR-S7 fusionnée par `dd70cbcc` le 19 décembre 2026 à 00 h 08 UTC. Le dossier de qualification et le cahier d’essais sont disponibles. |
| Décision attendue | Visa de la fiche, confirmation du créneau de validation de la contrainte et du périmètre de la génération communale. |

Cette fiche tient lieu de plan et de backlog du lot léger. Le premier commit contient la fiche seule. Le lot suit le mandat SRC-6c. La réservation de migration `0058` remplace le numéro envisagé le 7 décembre. [Mandat SRC-6c](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475895578) · [Consigne et réservation](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7875177154) · [PR-S7](https://github.com/RachEma-ux/Fadi/pull/776)

## Constat sur le RGPH 2024

La fiche communale HCP décrit `.` comme « indisponible » et `vide` comme « non publiée ». Son mappage livre les deux sous `non-publiee`. Le CSV communal vérifié contient 1 741 points sur 15 lignes et 52 275 littéraux `vide`. Il contient aussi 287 859 `…` et 61 442 `_`, qui relèvent de `sans-objet`. Aucune cellule n’est littéralement vide. La ligne 89 contient ces quatre marqueurs et un zéro numérique. Elle sert de témoin d’archive. [Fiche communale](../../docs/geodata/sources/hcp-rgph2024-population-communes.json) · [CSV communal](../../docs/geodata/sources/donnees/hcp-rgph2024-population-communes.csv) · [Revue SRC-6a](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7475695481)

Cinq autres fiches HCP déclarent le même mappage sans aucun `.` dans leurs CSV archivés. Il s’agit des arrondissements, des préfectures d’arrondissements, des provinces, des régions et du Royaume. La fiche Villes ne déclare aucun dictionnaire de signes. FeenWay utilise deux points pour des médianes unitaires que son annexe représente par une valeur numérique vide. Le mappage FeenWay `non-publiee` est donc conservé. Le périmètre proposé est la fiche communale HCP et son chemin de génération. [Dossier de qualification](../../docs/geodata/sources/references/src-6a-qualification.json) · [Fiche FeenWay](../../docs/geodata/sources/feenway-barometre-casablanca.json) · [Annexe FeenWay](../../docs/geodata/sources/donnees/feenway-barometre-casablanca-2026-10-30.csv)

| Entrée | Motif ou valeur attendu pour une nouvelle version communale |
| --- | --- |
| `.` | Valeur nulle, motif `indisponible`. |
| Littéral `vide` | Valeur nulle, motif `non-publiee`. |
| `…` ou `_` | Valeur nulle, motif `sans-objet`. |
| Champ réellement vide ou code non rattaché | Repli déclaré par l’indicateur, `non-appariee` pour le témoin qui le déclare. |
| `0` numérique | Valeur zéro, motif nul. |

## Plan et backlog

| Unité | Travail et validation attendue | État |
| --- | --- | --- |
| SRC-6c.1 | Réserver et préparer `0058_geodata_motif_indisponible.sql`. Remplacer atomiquement `geodata_valeurs_motif_absence_check` par un `CHECK NOT VALID` qui ajoute `indisponible` et conserve les sept motifs existants. Garder `geodata_valeurs_absence`. Les écritures nouvelles sont soumises au contrôle dès `0058`. Valider la contrainte dans la migration suivante, dont le numéro attend le coordinateur. | Planifié, `0058` réservée |
| SRC-6c.2 | Ajouter le motif au catalogue typé `packages/geodata-model/src/valeurs.ts`. Dans la fiche HCP communes, changer seulement le mappage de `.`. Sous le visa de cette fiche, aligner `scripts/geodata/preparer_hcp.py` pour le niveau `communes` afin qu’une régénération conserve le mappage. Vérifier que FeenWay, les autres niveaux HCP et les fichiers de données gardent leur contenu. | À faire après visa |
| SRC-6c.3 | Tester la prochaine version importée sur une fixture à empreinte distincte. Vérifier la déduplication à octets identiques, la nouvelle valeur nulle avec son motif et l’immuabilité de la version publiée. Couvrir la préparation, la publication et la lecture épinglée dans le cadre DB-3 prévu par le dépôt. | À faire après 6c.1 et 6c.2 |
| SRC-6c.4 | Afficher `Indisponible` en toutes lettres dans les cellules des tableaux croisé et de ventilation de `FicheTerritoriale.tsx`. Réutiliser le motif du modèle dans le libellé de consultation et aligner le guide des signes de la fiche. Vérifier fiche, infobulle et copie d’impression, en français et en anglais. La traduction `Indisponible` → `Unavailable` existe dans `en.json`. Toute entrée supplémentaire passe en fragment séparé au créneau de la veille. | À faire après 6c.2 |
| SRC-6c.5 | Jouer les contrôles du modèle, de l’import, de la lecture et de l’affichage. Déclarer séparément les suites DB-3 et la recette sur banc tant qu’elles attendent leur cible. | À faire après 6c.1 à 6c.4 |
| SRC-6c.6 | Soumettre la tête à la revue croisée de Codex A et transmettre les preuves dans #692. La création de la PR, la fusion, la préproduction et la mémoire datée suivent le signal de Claude. Si la mémoire met à jour le chantier, actualiser `STATUS.md` et `HANDOFF.md` ensemble. | En attente des preuves et du signal |

### Migration et ordre de mise en service

`0046` est occupée par `0046_geodata_acquisitions_pays_fournisseur.sql`. `0058` est réservée pour l’élargissement. `0059` est un candidat pour la validation, à confirmer par Claude et à vérifier sur `main`, dans les PR ouvertes et auprès de la veille avant écriture SQL. `init.sql` reste la référence gelée de la version `0000`. La migration garde la règle qui associe une valeur nulle à un motif renseigné. Elle n’écrit dans aucune ligne de données. [Règles migrations](../../apps/api/src/db/migrations/README.md) · [Contrainte actuelle](../../apps/api/src/db/init.sql#L3379-L3380)

Installer l’élargissement de schéma et le lecteur du nouveau motif avant toute publication d’une version qui l’utilise. Avant publication, un retour à l’image précédente conserve le schéma élargi et les anciennes lignes. Après publication, conserver un lecteur compatible avec `indisponible` pour les versions épinglées et corriger l’application sans modifier les données publiées. La validation finale du `CHECK` porte sur les données existantes, sous le verrou léger prévu par la procédure du dépôt.

### Identité et compatibilité des versions

Le lecteur CSV conserve `.` et `vide` comme textes. Le champ brut vide devient `null`. `ecrireVersion` transforme le signe déclaré en motif et laisse le zéro numérique intact. Les API de fiche, tableau et valeurs transmettent le motif stocké. L’ajout au catalogue typé rend `indisponible` lisible par les consommateurs qui valident le motif. La liste des libellés et la légende de carte doivent distinguer ce motif sans l’inclure dans les agrégats numériques. [Lecture du tableau](../../apps/api/src/db/geodata-reference.ts#L155-L176) · [Écriture versionnée](../../apps/api/src/lib/geodata/versions.ts#L210-L225) · [Contrat de valeur](../../packages/geodata-model/src/valeurs.ts) · [Consultation API](../../apps/api/src/routes/geodata/consultation.ts#L537-L579)

L’identité d’import dépend des empreintes de fichier, tableau et annexes. Modifier `tableau.signes` seul ne crée aucune version si les octets livrés sont identiques. Le plan garde ce contrat. Le mappage corrigé s’applique lorsque la chaîne reçoit une nouvelle édition avec une empreinte distincte. L’ancienne version, ses valeurs et ses lectures épinglées restent consultables avec leurs motifs d’origine. Si une republication des mêmes fichiers sous une nouvelle interprétation est demandée, l’identité et les règles de publication doivent être arbitrées avant ce travail. [Empreinte attendue](../../apps/api/src/lib/geodata/empreinte-fiche.ts) · [Déduplication et transaction](../../apps/api/src/db/geodata-reference.ts#L677-L709)

L’import automatique du serveur peut préparer et publier une édition de référence au démarrage. Utiliser `GEODATA_IMPORT_AUTO=non` dans les essais contrôlés et déclencher la fixture explicitement. Vérifier qu’un démarrage avec les mêmes archives conserve la version en place. Lors d’une publication future autorisée, contrôler que la barre territoriale pointe vers la nouvelle version et que les accès épinglés à l’ancienne conservent leur résultat. [Import automatique](../../apps/api/src/lib/geodata/import-auto.ts)

### Témoins et contrôles

- **Fiche et préparation.** Dans `apps/api/src/db/geodata-sources.test.ts`, vérifier le mappage livré et la portée communale. Vérifier la correspondance du générateur, les empreintes des archives et le mappage FeenWay existant. [Générateur communal](../../scripts/geodata/preparer_hcp.py#L625-L636)
- **Contrat de valeur.** Dans `packages/geodata-model/src/geodata-model.test.ts`, vérifier la lecture de `indisponible`, de `non-publiee` et du zéro. Vérifier que le motif inconnu garde son repli actuel. Contrôler la ventilation des absences dans la légende.
- **Version et API sur DB-3.** Dans `apps/api/src/routes/geodata.test.ts`, préparer une ancienne version qui contient le motif historique, puis une fixture de nouvelle empreinte avec `.`, `vide`, `0`, `…`, `_` et un cas non apparié. Vérifier `geodata_valeurs`, les réponses de fiche, tableau et valeurs, ainsi que la visibilité avant et après publication autorisée. Relire l’ancienne version par son identifiant et comparer ses lignes. Réimporter une empreinte identique et constater le même identifiant sans création ni réécriture. Vérifier le cadre de montée de version et le refus d’un motif hors liste sur base jetable attestée en CI.
- **Fiche et sorties.** Étendre la recette `apps/web/e2e/geodata.mjs` ou son témoin dédié pour observer les deux tableaux de fiche, le mode anglais et la copie imprimable. Vérifier le libellé complet, la distinction avec « non publiée », le zéro et l’absence de calcul à partir d’une valeur nulle. Aucun nouvel appel réseau n’est prévu.
- **Cycle du lot.** Build, typecheck, tests, rebuild API après modification du modèle, contrôle de fusion avec `main` et recette de la fiche. Joindre le contrôle de frontières et d’indépendance. La garde DB-3 reste active. La recette du chapitre 10.2 sur un banc autorisé et la porte Q sont suivies avec leurs propres preuves. [Plan des scénarios](SRC-6ab-plan-execution.md)

## Remise du plan

Le visa doit couvrir le périmètre communal, la cohérence du générateur et le créneau de validation de la contrainte après `0058`. La tête distante observée après la consigne a avancé à `b1c09375` avec PR-S2. Ce plan reste ancré sur `413788bb` comme demandé. La veille revérifiera les conflits et les traductions au créneau d’implémentation. [PR-S2](https://github.com/RachEma-ux/Fadi/pull/808)
