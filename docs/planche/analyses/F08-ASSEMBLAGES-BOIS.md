# F08.10 — Assemblages bois

Outil **Assemblage bois** (Ctrl+Maj+Espace, Maj+B, 9), extension Bois. Quatre types : tenon-mortaise, queue d'aronde, mi-bois, tourillons. Cuisine CNC et Skrine ne sont pas dans ce lot.

## Données

- L'assemblage est enregistré dans les définitions des deux pièces, sous `donnees["bois-assemblages"]` (format `bois-assemblages/1`), en cotes propres à chaque pièce : aucune position de terrain, aucun nom de personne.
- La géométrie n'est jamais retouchée par-dessus : elle est refaite depuis la pièce d'origine, ses perçages puis ses assemblages. Avant d'assembler, ce recalcul doit redonner la géométrie présente (écart de volume inférieur à 1e-8 m³) ; sinon la pièce est refusée, car elle a été modifiée à la main.
- Une définition posée plusieurs fois garde un usinage identique sur chaque pose. Une copie des deux pièces garde son assemblage.
- Clé admise à l'envoi vers le Studio (`planche-vers-studio.ts`, refus par défaut). La copie partagée d'une session (`partage-session.ts`, branche du groupe C) la reçoit par un patch séparé.
- Un dessin sans assemblage s'enregistre à l'identique et ses CSV de débit ne changent pas d'un octet.

## Sorties

- Débit des profilés et des panneaux : tenons et queues ajoutés à la cote entre arasements, formule dite. Onglet Assemblages et `assemblages-bois.csv`.
- Export IFC, volumes et métré lisent la géométrie recalculée.
- Résistance, collage et choix d'un tourillon du commerce : **non évalués**.

## Qualification

- `apps/web/src/modules/sandbox/planche/assemblages-bois-manifold.test.ts` : moteur booléen réel (volumes, jeu mesuré, absence de pénétration, refus, recalcul, copie, annulation, suppression, IFC, CSV).
- `apps/web/src/modules/sandbox/planche/panneau-assemblage-bois.test.tsx` : saisie, sections pliées, décimales par langue.
- `apps/web/e2e/planche-assemblages-bois.mjs` : parcours complet à 1280 et 390 px, en français et en anglais (débordement, cibles de 44 px, contenu entièrement visible au-dessus de Confirmer, CSV, modification, suppression, annulation).

## Limites

- Profilés à section rectangulaire pleine et bouts droits, panneaux rectangulaires. Les coupes d'onglet et les pièces déjà recoupées sont refusées.
- La queue d'aronde relie deux panneaux en angle.
- Déplacer une pièce après coup ne déplace pas l'usinage : la liste de débit le signale.
