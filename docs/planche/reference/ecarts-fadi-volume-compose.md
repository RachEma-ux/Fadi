# Écarts Fadi — volume composé (famille F04 « Solides et booléens », lot 0)

Référence du socle du **volume composé**, le booléen qui garde ses volumes sources (fiche D2-F1-015 du catalogue des
extensions ; feuille de route `analyses/familles/F04-Solides/` du dossier du projet, validée par le maître d'ouvrage le
29 novembre 2026 : volume composé repris, retouche directe du résultat refusée avec l'offre de « Finaliser », liste des
opérations dans Info entité, option décochée par défaut). Le lot 0 ne pose que le modèle : aucune commande, aucun
affichage (lots 1 à 4, chacun avec sa maquette).

## § 1 — Modèle (`packages/sandbox-planche-model/src/volume-compose.ts`)

- Un volume composé est un **groupe** dont la définition porte `volumeCompose` : la liste ordonnée de ses sources
  (définition d'un groupe solide, place dans le repère du volume, opération `union`, `soustraction` ou `intersection`,
  état actif). La première source active est la **base**.
- **Fermé** : le contenu de la définition est le **résultat** (faces planes), seul lu par l'affichage, les exports, les
  coupes, le plan vectoriel et les métrés. Les sources ne sont posées nulle part.
- **Ouvert** (`ouvrirVolume`) : le contenu montre les sources comme des groupes ordinaires (un par source, même
  identifiant), modifiables par tous les outils ; le dernier résultat est rangé dans la définition `resultat`.
  `fermerVolume` relit chaque groupe (place, définition), ajoute à unir un groupe nouveau, retire une source effacée,
  recalcule et remet le résultat. De la géométrie libre laissée dans le volume ouvert est refusée avec son motif.
- **Composer** (`composerVolume`) : mêmes conventions que les outils de solides (Soustraction : le premier choisi est
  retiré du second, qui est la base). Une source posée ailleurs, ou un composant, est copiée pour rester privée ; un mur
  est refusé (il se régénère lui-même).
- **Recalcul** : même calcul que les outils de solides (origine recentrée, faces recalées sur les plans des sources,
  matières reportées). Un échec (source non solide, résultat vide) **ne change rien en silence** : le dernier résultat
  reste, le motif est noté (`motif`). Chaque opération rend un seul modèle : **un seul pas d'annulation**.
- **Retouche directe** : `Travail.ouvrir` refuse d'éditer le contenu d'un volume fermé, avec le motif « ouvrez-le pour
  modifier ses volumes sources, ou finalisez-le pour le retoucher directement ».
- **Finaliser** (`finaliserVolume`) : le volume devient un groupe ordinaire (son résultat) ; les sources sont retirées.
- **Imbrication** : un volume composé fermé peut être la source d'un autre. Un volume qui se contiendrait est refusé.
- **Copies** : un volume posé plusieurs fois (copié) est rendu privé, sources comprises, avant d'être ouvert, fermé,
  recalculé ou finalisé ; les autres copies ne changent pas. Toute copie reçoit des identifiants neufs (sources comprises).

## § 2 — Purge, enregistrement, dessin à plusieurs

- `Travail.fermer` ne purge jamais une définition citée par un volume composé gardé (`definitionsCitees`,
  `volume-compose-refs.ts`, fichier sans dépendance lu aussi par `delta.ts`).
- Lecture d'un document ou d'un delta : forme de `volumeCompose` jugée (`estVolumeCompose`), définitions citées
  présentes et aucune boucle (`volumesCoherents`) ; sinon le document est illisible.
- Le recalcul se fait chez celui qui ferme le volume ; le résultat voyage par le delta comme toute définition.

## § 3 — Écarts déclarés

- L'extension de référence recalcule à la fermeture du groupe ; Fadi aussi, mais le résultat n'est jamais retouché à la
  main (décision du 29.11.2026) : on ouvre le volume ou on le finalise.
- Booléen de maillage (manifold-3d), jamais exact au sens B-Rep, comme les outils de solides du lot 6.

## § 4 — Recette

`apps/web/src/modules/sandbox/planche/volume-compose.test.ts` (vrai moteur, 12 cas) : composer, ouvrir-déplacer-fermer,
désactiver puis réactiver, échec gardant le dernier résultat, retouche refusée, survie des sources à la purge,
finaliser, imbrication et boucle refusée, relecture et delta, refus motivés ; copie d'un volume rendue privée avant de l'ouvrir, finaliser ou recalculer, identifiants neufs pour une copie imbriquée (relecture Codex).
