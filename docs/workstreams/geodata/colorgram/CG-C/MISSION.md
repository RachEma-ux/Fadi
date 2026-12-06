# Colorgram CG-C — Mission

Issue #692 · branche `claude/colorgram-cg-c`, créée depuis `claude/colorgram-cg-a` (PR #705, noyau pur) · propriétaire :
agent Claude · 5 décembre 2026.

## Objet

Persistance, base, API et compatibilité de Colorgram (contrat d'intégration V1, sections 4, 5, 6, 8 et 10) :

1. Brouillon de session par **compte × carte** (session validée par `validateColorgramSession`, révision, horodatage),
   écriture atomique sous révision attendue, **409** en conflit multi-onglets.
2. Palettes privées nommées et favoris privés par compte (pas de vote, pas de compteur public).
3. Catalogue des 23 ambiances (paramètres) et des palettes de démonstration : **données en base** (D-GD-29), chargées par
   la chaîne d'import depuis des fichiers archivés (`geodata_fichiers`, rôle `colorgram`).
4. Style appliqué enregistré avec la carte : colonne additive versionnée, la composition et D-GD-55 inchangées ;
   anciennes cartes lues avec les défauts natifs.
5. Client typé pour CG-B (fonctions ajoutées seulement), sans interface.

## Décisions appliquées

Brouillon distinct de l'appliqué ; trois actions distinctes Appliquer / Enregistrer la carte / Enregistrer la palette ;
plafond 80 instantanés (modèle CG-A) ; favoris privés ; aucune clé fournisseur ni fond tiers dans une palette, un
brouillon, un style ou un export ; D-GD-32 et D-GD-55 préservés ; migration **0028** (0023–0027 réservées à SU-1…SU-5).

## Hors périmètre

Interface (CG-B), adaptateurs 2D / 3D et export d'image stylée (CG-E), contrat Studio (CG-E), contenu réel du
catalogue (Codex 1 : fichiers JSON à livrer sous `docs/geodata/sources/colorgram/`).
