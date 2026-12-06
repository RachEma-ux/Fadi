# Colorgram CG-A — Plan

1. Intégrer le diff de Codex 1 sur `b446dbe8` (fait, `11d33581`).
2. Revue contre le contrat : 2 à 10 couleurs, HEX sRGB 8 bits canonique (`/^#[0-9A-F]{6}$/`), IDs stables et uniques,
   verrous jamais modifiés par les opérations ordinaires, annuler / rétablir restaurant les verrous, redo invalidé
   après une nouvelle édition, plafond de 80, brouillon distinct de l'appliqué, résolveur déterministe par ID (une
   suppression ne décale pas les rôles ; rôle non affecté = défaut versionné), réhydratation JSON robuste.
3. Corriger dans les seuls fichiers réservés, sans changer les signatures publiées à CG-B (tout écart est signalé
   dans #692).
4. Tests : cas limites, propriétés (invariants sur séquences aléatoires à graine, déterminisme du rejeu,
   idempotence, bornes 2 à 10), régressions, mutations hostiles de JSON, pureté du noyau.
5. Vérifications : `check-module-deps`, `npm run typecheck`, tests du paquet, puis `npm test` et `npm run build`.
6. Rendu à l'intégrateur : commits, défauts corrigés, corps de PR. Aucune PR avant le choix d'ordre avec #687.

## Invariant central ajouté

Tout état produit par le modèle (session créée, éditée, annulée, rétablie, appliquée) se réhydrate à l'identique par
`validateColorgramSession` après un aller-retour JSON. Une commande qui produirait un état non réhydratable est
refusée avec un chemin d'erreur.
