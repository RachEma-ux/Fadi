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
