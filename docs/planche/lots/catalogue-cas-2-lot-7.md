# Catalogue, cas 2 « Amélioration d'un élément existant » — lot 7 : versions, jalons, brouillon et fiche du projet

Suite du lot 6 (`catalogue-cas-2-lot-6.md`) ; le lot 5 (niveaux et point de base) attend le noyau du cas 4. Maquettes du
lot 7 (`analyses/catalogue-extensions/cas-2/lot-7/lot7-1..4.png`) validées par le maître d'ouvrage le 27 novembre 2026 à
21 h 16 (heure suisse) : « Ok, implimente ».

## Ce qui est livré (10 entrées)

| n° | Entrée | Où |
|---|---|---|
| 33, 41 | Comparer deux états (jalon, état courant, original ou brouillon) objet par objet : ajoutés, supprimés, modifiés et ce qui a changé | `versions-l7.ts` `comparerModeles` (occurrences de la racine, cotes, textes, plans de coupe ; aspects géométrie, matière, balise, nom, données, état ; géométrie libre comptée à part) ; panneau « Comparer » |
| 48 | Différences surlignées dans la vue 3D | `segmentsDifferences` ; `VuePlanche.poserDifferences` (ajoutés, modifiés, supprimés en pointillés) |
| 38 | Jalon nommé, daté, figé avec son empreinte SHA-256 | `poserJalon`, `contenuJalon`, `lireContenuJalon` (contenu canonique relu contre l'empreinte, refusé s'il a changé) ; `versions-stockage.ts` |
| 40 | Statut et indice de révision sur la Planche, recopiés par chaque jalon | `poserRevision`, `revisionDe` ; statuts proposés : liste `statuts` du gabarit d'agence puis statuts des jalons (`statutsProposes`) |
| 62 | Registre des émissions et partages : date, pièce, indice, format, destinataire déclaré | `noterEmission`, `declarerDestinataire` ; noté à chaque export (IFC, OBJ, STL, .planche, PNG, SVG du plan) et partage |
| 73 | Brouillon d'essai sans toucher l'original : appliquer (un pas d'historique), garder comme variante, abandonner | `InfoPlanche.brouillonDe` ; panneau « Brouillon » et bandeau |
| 76 | Variante dérivée d'un jalon, origine (Planche et jalon) affichée et ouvrable | `InfoPlanche.origine`, `enVariante`, `variantesDe` |
| 86 | Consultation seule (Planche courante ou jalon), mesure permise | état `consultation` de `Planche.tsx` : lecture seule (outils de modification refusés, Ctrl+Z refusé, rien n'est enregistré), bandeau |
| 109 | Fiche du projet saisie une fois, reprise dans les pièces émises | `poserFiche`, `ficheDe`, `lignesFiche` ; `IFCPROJECT` / `IFCSITE`, rapports d'échange, titre et description du SVG du plan |

## Règle d'or

Famille `version`, neuf commandes, chacune avec son icône Tabler, la barre de son panneau et un raccourci en deux temps
(Ctrl+Maj+Espace, puis une touche ; mécanisme repris tel quel du cas 4, PR #510, pour que la fusion soit sans écart) :

| Commande | Icône | Raccourci |
|---|---|---|
| `versions` — Versions et jalons | `history` | Ctrl+Maj+Espace, V |
| `poser-jalon` — Poser un jalon | `flag` | Ctrl+Maj+Espace, Maj+J |
| `consultation` — Consultation seule | `lock-access` | Ctrl+Maj+Espace, G |
| `restaurer-jalon` — Restaurer un jalon (22.12.2026) | `flag-up` | Ctrl+Maj+Espace, Maj+L, J |
| `comparer` — Comparer deux états | `git-compare` | Ctrl+Maj+Espace, Q |
| `brouillon` — Essayer en brouillon | `git-branch` | Ctrl+Maj+Espace, Maj+V |
| `fiche-projet` — Fiche du projet | `id-badge-2` | Ctrl+Maj+Espace, Maj+F |
| `appliquer-brouillon` — Appliquer le brouillon à l'original | `git-merge` | Ctrl+Maj+Espace, Maj+A |
| `garder-brouillon` — Garder le brouillon comme variante | `git-fork` | Ctrl+Maj+Espace, Maj+G |
| `abandonner-brouillon` — Abandonner le brouillon | `git-branch-deleted` | Ctrl+Maj+Espace, Maj+Z |

Ctrl+Maj+Espace affiche l'encadré des secondes touches. Consultation : du jalon choisi quand « Versions et jalons » est
ouvert, sinon de la Planche courante (écrite d'abord) ; la même commande en sort. Les trois commandes du brouillon
ouvert (ajoutées à la revue de #514) portent leur icône sur les boutons du panneau « Brouillon ».

## Écarts déclarés par rapport aux maquettes

- « Nom du jalon » : aucun champ ajouté au panneau. « Poser un jalon » (bouton ou Ctrl+Maj+Espace, Maj+J) fait attendre
  le nom dans Mesures, dont le libellé devient « Nom du jalon » ; Entrée pose le jalon, Échap l'abandonne (décision du
  28 novembre 2026 : réglage interactif plutôt qu'un champ hors maquette ; maquette lot7-1 mise à jour, `lot7-1-jalons-v2.png`).
- Destinataire d'une émission : champ de saisie sur la ligne du registre (la maquette montre le destinataire déclaré).
- Statut : champ avec liste proposée (la maquette montre une liste ; la saisie libre reste permise, note du panneau).

## Données

- Aucune donnée inventée : statut, indice, fiche et destinataires viennent de la saisie ; un champ vide reste « non
  renseigné » (écrit absent, `$`, dans l'IFC). Les statuts proposés viennent du gabarit d'agence importé.
- Jalons, registre et brouillons restent dans ce navigateur, comme les Planches de Sandbox (`localStore`, clés
  `sandbox-planche-versions/<planche>` et `sandbox-planche-jalon/<planche>/<jalon>`) ; supprimer une Planche retire ses
  jalons et son registre.
- Cartouche des feuilles : les feuilles (cas 4, PR #495) ne sont pas encore sur `main` ; la fiche y sera reprise après leur
  fusion. Aujourd'hui elle est reprise dans l'IFC, les rapports d'échange et le SVG du plan vectoriel.

## Contrôles

- `packages/sandbox-planche-model/src/versions-l7.test.ts` (10 tests) ; registres mis à jour (`registre-sandbox.test.ts`,
  `registre-commandes.test.ts` : routage des raccourcis en deux temps).
- Recette `apps/web/e2e/planche-versions.mjs` (CI, tranche `planche` ; préprod) : 35 contrôles verts en local.

## Restaurer un jalon (22 décembre 2026)

« Versions et jalons » complété, sans nouvel écran : jours pliés avec leur résumé, version courante du compte (numéro,
date, taille ; « Non évalué » tant que le compte ne l'a pas confirmée), « Ouvrir en lecture » et « Restaurer comme
nouvelle version » sur le jalon choisi, empreinte rangée dans « Références techniques ».

- Le dessin actuel est d'abord gardé dans un jalon daté « Avant restauration », relu ; s'il l'est déjà, ce jalon est
  nommé et aucun n'est ajouté ; s'il ne peut pas l'être, rien n'est restauré et l'écran le dit.
- L'ancien dessin devient un pas de l'historique (Annuler rend celui d'avant), enregistré comme tout changement : une
  version plus récente du compte ouvre le dialogue de conflit et n'est jamais écrasée.
- Le ±0,00 du projet vit hors du dessin : il n'est pas changé. Chaque jalon note désormais sa valeur à la pose
  (`Jalon.altitudeZero`) ; un écart est dit à la confirmation. Un jalon d'avant ce lot n'en a pas noté : rien n'est dit.
- Offert au seul propriétaire ; inactif, avec sa raison, pendant une session de dessin ou en vue éclatée.
- `restauration-jalon.ts`, `restauration-jalon.test.tsx` ; recette `apps/web/e2e/planche-versions-restaurer.mjs`.

Reste au backlog, non codé : garder aussi des enregistrements automatiques. Le compte ne garde aujourd'hui que le dernier
enregistrement. Règle proposée : un par heure sur 24 heures, un par jour sur 30 jours, un par mois sur 12 mois, soit 66
versions au plus par Planche ; un dessin de 8 Mo pèse 2,0 à 2,9 Mo une fois compressé, soit 132 à 191 Mo au plus.
