# Q07-b — Vue BCF de révision sur une copie de P.118

[Plan et visa](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7883418710) ;
[base actualisée](https://github.com/RachEma-ux/Fadi/issues/825#issuecomment-7884018351).

## Ce qui est qualifié

Sur une copie contrôlée du jeu P.118, Q01/Q02 attestent le mur de RDC
`EX118-rdc-W-009`. Le type et l'axe ne sont pas déduits d'une géométrie
ou d'un nom. Le mur `EX118-rdc-EXT-0` n'a ni axe explicite ni type natif :
même s'il figure comme IfcWall dans l'export, il reste non évalué et non
lié au BCF. Le proxy `EX118-ss-P-011` n'est pas une cible sémantique.
L'inconnu et une autre révision (même GlobalId) ne sont pas liés.

Le fichier BCF 2.1 ne change pas de format. Sa provenance reste dans
`fadi/bcf-revisions.json`. Un composant reçu et non résolu peut être
réexporté comme donnée externe, mais n'est pas attaché à un objet natif.
Les motifs figurent dans les avertissements existants et, à l'export,
dans la description du sujet. Aucun nouveau panneau ni migration.

## Contrôles indépendants sur la copie locale

- Natif P.118 : SHA-256
  `590d8713f76528a63ef7e822047980332c1cce8d4974e2730be3dd7404d6285`,
  inchangé. Aucun fichier d'origine modifié.
- À options identiques **dans cette copie** (projet
  `q07b-copie-autorisee`, code `P118Q07B`, révision 1, date
  `2026-12-20T00:00:00.000Z`), l'exporteur avant/après correctif
  émet exactement le même IFC (3 496 997 octets, SHA-256
  `df59243f576e2c5e2cd8e48c5503c5320526c45dc9d26f9afa88099be07ebb37`).
  Cette empreinte de copie n'est pas celle du témoin historique
  `df62dd88…`, qui conserve son projet/en-tête d'origine et n'est pas remplacé.
- IfcOpenShell 0.9.0.post1 a relu un seul produit de GUID
  `3PPMd$CsWqqeYxxTwLBYT5` : `IfcWall`, propriété
  `Fadi_Identite.Identifiant` = `EX118-rdc-W-009`, étage RDC.
- Le BCF de cette copie (SHA-256
  `e74e915171f2f400ed1c8afc1c912df612cda1ef42a44132269f1f95b22d73ee`)
  porte le sujet `a0381af8-528e-4fa7-8c92-8686bdd528dd`, la vue
  `3f98895a-f955-447f-9f72-3198ddabba45` et le même GlobalId.
  Caméra, projet, incarnation et révision retrouvent la même provenance.
- Avant le correctif, le proxy et le mur non évalué figuraient dans
  l'index des cibles. Les tests reproduisent leur refus et le motif, puis
  le réexport d'un GUID reçu non résolu sans lien natif.

## Recettes à exécuter en intégration

- API DB-3 : `atelier-commands.test.ts`, test « Q07-b P.118 ». Contrôle
  de l'historique r1, de la copie persistée, du 403 lecteur, de l'écriture
  propriétaire et du modèle de référence avant/après.
- Chromium : `BASE_URL=http://127.0.0.1:3001 node apps/web/e2e/atelier-bcf-p118-q07b.mjs`
  sur instance locale avec PostgreSQL de recette. Le script charge TS
  via `tsImport` et **n'a pas besoin** de `NODE_OPTIONS=--import=tsx`.
  Il relit les octets du vrai IFC HTTP avec son en-tête de révision,
  réimporte sur la révision active, recharge, vérifie le rejeu sans
  écriture et relit le BCF téléchargé après reprise.
- Le témoin IfcOpenShell et les tests modèle ne valent **pas** DB-3,
  ni recette Chromium sur une instance persistante, ni validation
  préproduction. Ne pas déclarer Q07-b accepté avant ces contrôles.

### Renvoi Q07-b-R

L'import garde une preuve technique seulement pour un mur dont Q02 confirme les données source non normalisées
(et dont le niveau a une altitude explicite). Le doublon, le repli d'identifiant et la projection d'un axe 3D peuvent
encore produire un IfcWall historique ; ils ne produisent pas de lien BCF qualifié. Une révision ancienne sans preuve
ou un mur retouché qui n'a plus la géométrie attestée ne reçoit pas de qualification par défaut.
Un sujet avec une révision explicite indisponible garde le motif, même sans composant. Une caméra seule sans
révision déclarée ne reçoit pas ce motif.

La recette attend la révision exacte en état enregistré, compare la révision lue de l'API et observe l'absence de
POST de commande du rejeu. Le natif, une dérivation IFC pure de la référence et la révision archivée de la copie sont vérifiés
avant et après. Le téléchargement IFC journalisé n'est utilisé que sur la copie. Le témoin IFC historique indépendant peut être fourni en lecture seule par Q07B_IFC_HISTORIQUE ;
il a sa propre empreinte connue, qui ne doit jamais être substituée par celle de l'export de référence de la recette.
Son absence laisse cette preuve non évaluée. La qualification connectée reste conditionnée à la recette sur base
jetable ; ne pas la déclencher en préproduction persistante.
