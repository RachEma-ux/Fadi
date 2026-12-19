# Maquette « GeoData — Onglet Source (proposition) »

Fournie par Roch le 7 décembre 2026 (6 h 50 heure suisse), fichier HTML autonome de 937 Ko (8 écrans, aucune requête réseau). Le HTML n'est pas versé dans le dépôt (CLAUDE.md : « jamais de HTML de référence dans un commit ») : il est dans le dossier du projet (`analyses/concepts/maquette-source-proposition/GeoData-Onglet-Source-proposition.html`) et dans le Drive CLAUDE HQ. Les captures ci-dessous en sont tirées telles quelles (Chromium, 1500 px de large).

| Écran | Capture | Usage pour la Mission Design Source |
|---|---|---|
| 1 · Vue Données — accueil (bureau) | `ecran-1-vue-donnees-accueil-bureau.png` | **Écart** : trois vues parallèles « Données / Sources (registre) / Couches publiées » et filtres en listes déroulantes ; ni quatre blocs numérotés, ni bloc Présentation. Contredit la configuration validée (concept V4.2 §6.2, §6.7, §14). À refaire en SRC-0b selon §6.2 ; la carte inchangée à gauche, la légende SU-4 et les cartes de domaine restent réutilisables. |
| 2 · Domaine C ouvert | `ecran-2-domaine-c-familles.png` | Conforme à §6.3 (liste Familles, lecture native) |
| 3 · Fiche de sous-famille C01.02 | `ecran-3-fiche-c01-02.png` | Conforme à §6.4 (fiche de donnée) ; natures à renuméroter N01–N07 ; boutons « Retenir » à ajouter |
| 4 · Fiche Sentinel-2 | `ecran-4-fiche-sentinel-2.png` | Conforme à §6.4 (fiche fournisseur) ; même remarque |
| 5 · Téléphone | `ecran-5-telephone.png` | **Écart** : mêmes trois vues parallèles ; à refaire selon §6.8 « Téléphone » (quatre blocs dans la même page) |
| 6 · Les 15 domaines | `ecran-6-quinze-domaines.png` | Conforme à §4.1 au niveau famille (pas des 333 rattachements par sous-famille) |
| 7 · Référentiels | `ecran-7-referentiels.png` | Conforme à §4.2 (15 référentiels) |
| 8 · Nature de la source | `ecran-8-nature-source.png` | **Écart** : 6 natures (1 Officielle … 6 Dérivée) au lieu de N01–N07 ; le concept V4.2 scinde « Officielle » en N01 opposable (0 attestée) et N02 (47) |

Données : la maquette ne contient **ni** la liste des natures des 109 références (seulement les comptes 47 / 3 / 47 / 6 / 4 / 1 + 1 inconnue, identiques au concept), **ni** `matrice-metier.json` (seulement la correspondance des 15 domaines vers les familles, écran 6).

Symbole Unicode visible (« › » des fils d’Ariane et des listes) : à remplacer par des icônes SVG dans l'implémentation (règle de Roch).

**Remplacée le 7 décembre 2026 (7 h 20)** par la maquette V4.2 validée, retrouvée par le lien du concept §15 : `../maquette-source-v4.2-validee/`. Les écarts des écrans 1, 5 et 8 ci-dessus n'existent pas dans la version validée. Ce dossier reste comme trace.
