# Colorgram CG-C — Historique

Heures en heure suisse (Europe/Zurich, CET).

## 5 décembre 2026

- **18 h 25** — Mission reçue ; worktree `claude/colorgram-cg-c` depuis `claude/colorgram-cg-a` (`68ab1d5d`).
- **18 h 25 – 18 h 30** — Audit. `cartes.ts` : écriture atomique sous `espace_id` et révision attendue, 409 avec l'état
  courant ; `exports.ts` : fige la composition seule, contrôle du fond (D-GD-15) indépendant de tout style ;
  `archive-fichiers.ts` et `prix/registre.ts` : modèle d'archive et de chargement idempotent repris. Constat : SU-1 (PR
  #706, migration 0023) redéfinit `geodata_fichiers_role_check` (rôle `registre`) — 0028 reprend `registre` dans sa liste.
- **18 h 30 – 18 h 45** — Migration 0028, `lib/geodata/colorgram.ts`, routes `colorgram.ts`, extension de `cartes.ts`
  (champ `colorgram`), rôle `colorgram` dans l'archive, chargement dans `geodata-reference --archiver`, fichiers vides
  du catalogue, client `apiColorgram`.
- **18 h 35** — Migration 0028 appliquée sur un PostgreSQL 16 jetable (sans PostGIS, tables d'appui minimales) :
  contraintes vérifiées (forme non versionnée refusée, identifiant de carte hostile refusé) ; chargeur rejoué en SQL réel
  (chargement, inchangé à empreinte égale, retrait sans effacement) ; requêtes de révision des routes vérifiées.
- **18 h 40 – 19 h 00** — Tests et vérifications (voir STATUS GeoData, section Colorgram CG-C).
- **22 h 50 – 22 h 59** — Catalogue rempli (part de Codex 1 reprise par Claude) : `ambiances.json` = 23 ambiances
  (teinte, saturation, luminosité) de `Fadi-GeoData-Colorgram.html`, ligne 10 ; `palettes-demonstration.json` =
  120 palettes de quatre couleurs produites par `makeLibrary()` de la maquette (ligne 41, avec lignes 9, 10, 28, 29 ;
  générateur à graine fixe, déterministe), HEX tels quels, `publieeLe: null`, aucun verrou ; champ `source` par entrée.
  Valeurs comparées à l'exécution des lignes originales de la maquette : identiques. Tests : `colorgram.test.ts`
  recalcule chaque HEX. typecheck, `vitest run packages/geodata-model apps/api/src/lib/geodata` (418 verts, 2 ignorés :
  GDAL absent) et build verts ; suites DB-3 non exécutées ici.

## Choix

- Propriété **par compte** (`compte_id` = `users.id`, jamais lu dans le corps) pour brouillons, palettes et favoris :
  plus strict que l'espace ; une ressource d'un autre compte répond 404.
- Brouillon sans clé vers `geodata_cartes` : identifiant de carte enregistrée **ou** temporaire ; il n'écrase jamais
  une carte (test). `revisionAttendue: null` crée, un entier remplace ; plafonds 500 brouillons, 200 palettes,
  500 favoris par compte, session ≤ 200 000 octets.
- Style de carte : le serveur résout le style (profil natif versionné) depuis la palette ; une `styleRevision` fournie
  différente est refusée ; `null` revient aux défauts ; colonne illisible lue comme `null`.
- Liste blanche : toute valeur rangée est reconstruite par le modèle ; un champ inconnu (clé, fond, tuiles) disparaît.
- Export inchangé : le style n'entre ni dans la composition figée ni dans la réponse ; un fond fournisseur reste refusé.

## Vérifications (5 décembre 2026, 19 h 05, commit `097d76da`)

- `npm run typecheck` : vert (tous les paquets).
- API (`vitest run`) : 1 273 tests réussis, 0 échec ; 35 suites refusées par la garde DB (PostGIS absent), dont
  `geodata-colorgram.test.ts` (10 tests, **non exécutés ici**) ; `check-api-tests-db3` : liste mise à jour (+1) ; les
  9 autres suites hors liste (sandbox, `schema-ecart`) l'étaient déjà avant ce lot.
- `geodata-model` : 341 tests verts ; web : 271 fichiers, 1 968 tests verts (1 ignoré), dont `client-colorgram.test.ts`.
- `npm run build` : vert. `check-module-deps`, `check-continuity`, analyse de secrets : conformes.
- Garde SQL sans interpolation et lint des migrations (`migrations.test.ts`) : verts ; `check-api-tests-db3.test.mjs` : 11/11.
- Migration et chargeur rejoués sur PostgreSQL 16 jetable (sans PostGIS, tables d'appui minimales), puis supprimé.
- Non exécutés : suite DB-3, `schema-ecart.test.ts` (base requise), recette e2e, CI.
