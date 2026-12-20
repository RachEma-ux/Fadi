# Famille F17 « Analyses » — lot 7 : zones thermiques, parois typées, constructions, export énergétique

Feuille de route : `analyses/familles/F17-Analyses/Feuille de Route - F17 Analyses (énergie, soleil, structure).md`
(dossier partagé du projet). Fiche de mission : `docs/planche/missions/f17-lot-07.md`. Maquettes
`analyses/familles/F17-Analyses/maquettes/f17-lot7/` (`f17-lot7a-zones.png`, `f17-lot7b-parois.png`,
`f17-lot7c-constructions.png`, `f17-lot7d-export.png`, README avec les 14 points à valider) validées le 5 décembre 2026
(validation 107, délégation du maître d'ouvrage au coordinateur) : les 14 recommandations du README sont acceptées.

## Ce qui est livré

| Entrée | Où |
|---|---|
| Zones thermiques formées de locaux existants (aucun nouvel objet) : locaux choisis dans la vue (faces de sol) ou au tableau (Maj pour en ajouter) ; Former (nom proposé « Zone n »), Renommer, Retirer de la zone, Supprimer ; un local n'est que dans une zone (refus motivé `local-pris`) ; surface et volume repris des locaux, SHAB reprise de Surfaces réglementaires, sinon « non évaluée » | `zones-thermiques.ts` `creerZone`, `modifierZone`, `supprimerZone`, `mesurerZones` ; panneau Locaux, section « Zones thermiques » (`panneau-zones-thermiques.tsx`) ; colonne Zone du tableau des locaux (`panneau-locaux.tsx`) |
| Persistance : `annotations.zonesThermiques` (zones, confirmations par clé de paroi, conductivités par matière) ; chaque geste = un pas d'annulation ; suivi par le delta ; une donnée illisible est refusée à la lecture ; données vides = clé retirée | `ecrireDonneesZones`, `estDonneesZones` ; `annotations.ts`, `delta.ts`, `geometrie-libre.ts` |
| Parois proposées d'après la géométrie (côté du sol → mur qui le porte → ce qu'il y a derrière), puis confirmées : tableau Proposé / Retenu / orientation (azimut depuis le nord vrai, secteur de 45°) / aire ; baies portées ; masques « non évalués » ; « Confirmer les propositions » (un pas) ; « Rendre à la proposition » | `paroisDesLocaux`, `confirmerParoi`, `confirmerPropositions` ; section « Parois » |
| Vue : sols des locaux zonés teintés à la couleur de leur zone ; parois verticales du local choisi en tirets (proposées) ou en trait plein (confirmées), lettre et couleur par genre (jamais la couleur seule) ; toucher la lettre choisit la paroi ; légende | `vue-planche.ts` `poserZonesThermiques` ; `LegendeParois` |
| Constructions lues sur les types de murs (sinon couches du mur), de l'extérieur vers l'intérieur ; coupe à l'échelle en surcouche ; λ saisie par matière avec source obligatoire, sinon « non renseignée » ; planchers et toitures « non évaluée » | `constructionDeParoi`, `saisirConductivite` ; section « Constructions », `CoupeConstruction` |
| Export « Exporter vers la simulation énergétique » : niveaux à cocher, origine au point de base, nord vrai de l'Emplacement, comptes ; refus motivés (aucune zone, aucun local, local percé, hauteur non évaluée, parois à confirmer), toucher le motif choisit le local ; constats sans blocage ; fichier gbXML 7.03 téléchargé | `controlerGbxml`, `apercuGbxml`, `ecrireGbxml` ; `DialogueExportEnergie` |
| IFC structuré : `IfcRelSpaceBoundary` par paroi des locaux zonés (PHYSICAL / VIRTUAL, INTERNAL / EXTERNAL / EXTERNAL_EARTH, nom = genre de la paroi, description = confirmée / proposée), géométrie relative à l'étage ; élément = le mur exporté, sinon `IfcVirtualElement` (IFC4, IFC4X3), `$` en IFC2X3 ; relu après écriture (écart « limites ») ; rien ne change sans zone | `ifc-structure.ts` (à partir de `limitesEspacesIfc`) |

Rien n'est inventé : aucune conductivité, résistance ni U fourni ou calculé ; une conductivité sans source est refusée ;
une donnée absente est « non évaluée » (SHAB, orientation sans Emplacement, construction des planchers).

## Règle d'or

Famille `local`, deux commandes nouvelles, chacune avec son icône Tabler, sa barre et un raccourci en trois temps :

| Commande | Icône | Raccourci | Barre |
|---|---|---|---|
| `zones-thermiques` — Former une zone thermique | `layout-grid-add` | Ctrl+Maj+Espace, Maj+B, Maj+Z | Panneau Locaux, section Zones thermiques |
| `exporter-energie` — Exporter vers la simulation énergétique | `file-code` | Ctrl+Maj+Espace, Maj+I, E | Porte Échanges ; boîte d'export |

Unicité vérifiée : Maj+B, Maj+Z et Maj+I, E sont libres dans le code (porte Échanges : T, K, Maj+K, R, S, G, Maj+G, D,
Maj+D, P, C, Maj+C, X, H, O, W, B, L, N, V…) ; l'export Maj+I, X de #677 n'entre pas en conflit (lettre différente).
Le test du registre (`registre-sandbox.test.ts`) contrôle icônes et raccourcis uniques ; pictogrammes régénérés
(`npx tsx apps/web/scripts/generer-pictogrammes-sandbox.ts`, 411 pictogrammes).

## Validation du fichier gbXML (XSD)

Le dépôt public GreenBuildingXML/gbXML-Schema (page GitHub et README lus le 5 décembre 2026) ne porte **aucune licence**
(ni fichier LICENSE, ni mention dans le README) ; l'en-tête du XSD 7.03 ne contient que des avis de marques (ACCA,
ASHRAE). Sans autorisation explicite de redistribution, le XSD **n'est pas commité**. La validation XSD reste un
contrôle local, hors dépôt :

```sh
# XSD téléchargé à la main, hors du dépôt
curl -o /tmp/gbxml-7.03.xsd https://raw.githubusercontent.com/GreenBuildingXML/gbXML-Schema/master/GreenBuildingXML_Ver7.03.xsd
xmllint --noout --schema /tmp/gbxml-7.03.xsd export.xml
```

La recette e2e vérifie la structure du fichier exporté (espace de noms et version, Campus > Building > Space, Zone
après Campus, types de surfaces, mur intérieur à deux espaces, contours d'au moins 4 points, aucune valeur thermique
non saisie). L'ouverture dans OpenStudio Application (point 13) reste à faire à la main.

## Écarts déclarés par rapport aux maquettes

- Icône d'export : la maquette proposait `file-export`, déjà prise par « Exporter le débit » ; le test du registre
  exige des icônes uniques : `file-code`.
- Le tableau des locaux garde ses colonnes existantes (usage, niveau, périmètre, faux plafond, hauteur libre) ; la
  colonne Zone s'ajoute à la fin.
- Les quatre états des maquettes sont des sections du même panneau Locaux, l'une sous l'autre ; la barre d'état donne
  la consigne de la dernière section touchée.
- SHAB : l'extension Surfaces réglementaires ne garde pas de surface habitable par local (seulement logements et
  rattachements) ; la colonne SHAB affiche donc « non évaluée » tant qu'elle ne l'expose pas.

## Contrôles

- `packages/sandbox-planche-model` : `zones-thermiques.test.ts` (zones, parois, orientation, constructions, gbXML,
  refus, aperçu, persistance et delta, limites IFC dans les trois schémas) ; tests IFC existants verts ;
  `registre-sandbox.test.ts`.
- `apps/web` : `registre-interface.test`, `pictogrammes.test`, `plafonds.test` (couleurs existantes seulement).
- Recette `apps/web/e2e/planche-zones-thermiques.mjs` (shard `planche` de la CI) ; non-régression `planche-locaux.mjs`,
  `planche-ifc*.mjs`, `interface-anglais.mjs`.
