# SU-4 — Matrice de disponibilité et carte des sources : mission

Programme GeoData « Source universelle » (Issue parapluie [#687](https://github.com/RachEma-ux/Fadi/issues/687)).
Branche `claude/geodata-su4-disponibilite`, partie de `claude/geodata-su1-registre-en-base` (PR #706, non fusionnée au
5 décembre 2026) : SU-4 lit les tables du registre de SU-1.

## Concept (validé)

ArchiMap « Data Availability » fusionné dans GeoData : localiser, identifier les sources, vérifier la couverture et les
attributs, charger la zone, visualiser. Une donnée disponible n'a pas besoin d'être stockée ; on distingue « déclaré,
non vérifié » (registre documentaire), « publié dans Fadi » (version publiée et consultable), « couverture vérifiée » et
« inconnu ». Le territoire déclaré ne prouve jamais la couverture locale.

## Mandat

1. Modèle pur (`geodata-model`) : matrice territoire choisi × sous-famille, état le plus fort prouvé par cellule,
   agrégation par famille et domaine en comptes (aucun pourcentage), aucune déduction de couverture depuis le territoire
   déclaré.
2. Rattachement des fiches qualifiées livrées aux sous-familles par un **fichier de données** versionné
   (`docs/geodata/sources/registre/disponibilite-correspondances.json`), chargé en base par la chaîne d'import
   (migration **0026**), chaque lien justifié ; rien de codé en dur (D-GD-29).
3. API `GET /geodata/api/disponibilite?pays=…[&code=…][&rang=…]` calculée côté serveur à partir de la base.
4. Interface : vue « Disponibilité » de l'onglet Source (matrice repliable, légende accessible, fiche détaillée de
   sous-famille), territoire sélectionné et emprises des publications concernées sur la carte ; 390 px ; FR + `en.json`.
5. Tests du modèle, de l'API (sans base) et recette `geodata.mjs`.
6. Documentation de lot et sections SU-4 de `STATUS.md` / `HANDOFF.md`.

Décision du maître d'ouvrage (déléguée) : l'usage de Fadi est commercial ; une source sous licence non commerciale n'est
pas exploitable commercialement, et l'interface l'affiche.

## Hors périmètre

Qualification des sources du registre (SU-2), plans et exécution d'acquisition (SU-5), toute activation de source, toute
restructuration de `BarreOutilsCarte.tsx` (Colorgram CG-B). Pousser, ouvrir la PR, fusionner : superviseur.
