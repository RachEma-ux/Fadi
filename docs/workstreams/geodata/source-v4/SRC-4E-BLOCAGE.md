# SRC-4e — Contrat surfacique du mode 3D de Source : blocage qualifié / qualified blocker

**Base / Baseline** : `main@465f026c` (20 décembre 2026). Fiche seule : aucun code, aucune donnée.

**État au 25 décembre 2026** : E1 levé ([spécification v1.0](SRC-4E-SPECIFICATION.md)) et E2 levé (`POST /terrain/surface`,
reçu attesté, refus d'une version ou d'une empreinte substituée). E3 reste ouvert : aucun témoin réel n'est admis par la
porte Q, la recette se joue sur un relief synthétique qui le dit. La suite de cette fiche garde l'état du 20 décembre.

## Origine du lot

SRC-4e n'a pas de ligne dans le plan Design Source (`analyses/concepts/Fadi-Mission-Design-Source-Plan-Implementation-V1.md`). Il naît d'une décision du coordinateur dans l'issue #825, le 20 décembre 2026 à 20 h 25 UTC ([commentaire 7893931142](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7893931142)), pour SRC-4d (mode 3D de Source) :

> **Aucun témoin MNT/MNS qualifié** : tu livres SRC-4d **borné** à la garde de disponibilité et au motif d'indisponibilité, selon la règle « rien d'inventé ». Le contrat surfacique devient un mandat séparé, **SRC-4e**, inscrit au backlog GDE/voie C sans attribution.

SRC-4d lui-même exige « MNT/MNS et bâti autorisés seulement » et « Aucune fausse 3D » ([mission SRC-4d](../../../../analyses/missions/SRC-4d-mission.md)).

## Verdict

**Bloqué, non réalisable sans inventer.** Trois éléments manquent, chacun nécessaire.

| ID | Manque | Constat sur `main@465f026c` | Qui peut le lever |
|---|---|---|---|
| E1 | Spécification du contrat surfacique | Aucun document du dépôt ne décrit ce contrat : ni format, ni champs, ni unités, ni repère, ni règle de lacune, ni refus. La seule mention est la décision citée plus haut. Le concept V4.2 ne parle que du mode 3D sur « entrées autorisées (MNT/MNS, bâti) ». | Coordinateur ou Roch : écrire la ligne du lot (contenu, preuves) avant tout code. |
| E2 | Reçu surfacique versionné | Le seul reçu versionné de GeoData est **linéaire** : `POST /geodata/api/terrain/profil` avec `versionId` et `empreinte` rend un `recu` de profil (`a7a23653`, `apps/api/src/lib/geodata/terrain/services.ts`). Les autres routes terrain rendent des images de tuiles colorées, des courbes, un aperçu de plage « couleur seulement », des statistiques et des exports de fichiers ; l'export (`/terrain/exports/:id`) porte l'empreinte du fichier produit, pas un reçu de lecture à version imposée. C'est un candidat à examiner pour E2, pas un reçu surfacique. | Voie C (GeoData), après E1. |
| E3 | Témoin MNT/MNS qualifié | Aucun témoin MNT/MNS qualifié (droits, édition, empreinte) n'est attesté pour la recette. Le rapport de G1 attendu par la décision n'est pas sur `main`. Les qualifications Source en cours ne lèvent pas la porte Q pour GLO-90 (`analyses/missions/SRC-6ab-backlog.md`, SRC-6a.2 et SRC-6a.3 « bloqué »). | G1 / porte Q (SRC-6a), puis Roch pour les droits. |

## Ce qui existe déjà et servira

- `apps/web/src/lib/moteur-3d/terrain-multiechelle.ts` : `maillerTerrain` maille une grille d'échantillons avec lacunes conservées (`null`) et plafond de points ; tests dans `terrain-multiechelle.test.ts` (7).
- `apps/web/src/lib/contrats-projet/tuilage-k1.ts` et `terrain-scene-a10.ts` : tuilage du terrain K1 avec reçu de profil, refus d'une version ou d'une altitude substituée (fiche de clôture K1 livrée en patch le 20 décembre 2026).
- Le mode 3D de Source (SRC-4d), en cours chez Codex A, non fusionné : borné à la garde de disponibilité et au motif d'indisponibilité, sans surface.

## Conditions de levée

1. E1 écrit et visé : format versionné, grille ou maillage, unités (m), repère, système vertical, lacunes, provenance, empreinte, droits par usage, motifs de refus.
2. E2 livré par GeoData, avec test de refus d'une version ou d'une empreinte substituée.
3. E3 qualifié (porte Q) avec ses droits, puis recette du mode 3D sur ce témoin, en navigateur sans GPU (critère de SRC-4d).

D'ici là, le mode 3D de Source reste indisponible avec son motif, et aucun fichier SRC-4e n'est créé hors de cette fiche.

**English summary.** SRC-4e (surface contract for Source's 3D mode) exists only as a backlog decision in #825. It cannot be built without inventing: there is no written specification (E1), GeoData only offers a versioned line-profile receipt, not a surface one (E2), and no qualified DTM/DSM witness exists (E3). Existing pieces (terrain meshing, K1 tiling, bounded SRC-4d) are listed, with the three conditions to lift the block.
