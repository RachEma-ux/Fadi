# ASP-L06 / J2 · État du raccord

Le plan est visé sur `e683ea7b899daa31e6149554eb5ec5c34e8a6f52`, tête d’intégration d’ASP-L05. La maquette Présenter est visée pour la suite des sous-parties 1 et 2. [Plan](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877765430) · [Ordre du lot](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877827823) · [Visa du coordinateur](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877842970)

## Sous-parties 1 et 2

- Le registre projette les 36 lignes de la matrice d’audit. La projection conserve l’état documentaire, les prérequis, le producteur ou sa limite, les rendus et leurs preuves. Le contrôle Vitest compare chaque champ au CSV. Pour régénérer, exécuter `node --experimental-strip-types apps/web/scripts/generer-registre-gde.ts`. [Matrice GDE](../../../../Studio/Fadi-Studio-V3-Matrice-GDE.csv)
- Situation dans Analyser affiche le contour Plan 2D de la zone d’étude retenue lorsque l’API Zones personnelle renvoie la paire exacte. Une zone hors de la liste native de 500 zones, modifiée, archivée ou illisible laisse le plan indisponible. L’échelle du contour est indicative. La légende analytique affiche l’état non qualifié. Le contrôle de révision du dossier continue de régir son export.
- Le helper de représentation utilise les schémas `studio.analysis-result/1` et `studio.representation/1`. Il lie un résultat exact validé et révise l’affichage en gardant les couples et l’ordre des références. Un affichage équivalent conserve la révision courante. Le contour Situation constitue une lecture du contexte. Le ratio L05 vit en mémoire et attend une identité de résultat persistante pour un raccord versionné.

## Colorgram et suite

Les limites retenues sont celles de GeoData, avec 80 instantanés d’historique, 200 palettes et 80 caractères par nom. Le plan Studio prévoyait 40 instantanés, 20 palettes et 60 caractères. Le coordinateur a visé l’utilisation des limites natives et d’un seul moteur. Eau reste en lecture seule pour les sources qui ne fournissent pas le rôle natif. La voie G2 porte le rôle partagé et le contrat de légende effective. [Arbitrage Colorgram](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877842970)

Présenter affiche les quatre sections visées et conserve les préférences et les récits importés. L’ajout au récit attend un résultat versionné. Colorgram édite un brouillon en mémoire, sauvegarde les palettes nommées via l’API privée existante et reporte les couleurs d’étude au geste Appliquer. La configuration héritée conserve Eau. Depuis une source sans rôle Eau, son contrôle est en lecture seule.

Le repli de la grille utilise la borne Studio de 850 px. Le prototype visé repliait à 820 px. La description de PR doit consigner cet écart. Le seuil des choix en deux colonnes est 540 px. Studio fournit au moteur partagé son profil d’origine pour les trois rôles natifs. Réinitialiser reste un geste réversible qui conserve les couleurs verrouillées et le statut d’Eau. [Visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878405458) · [Relecture G2](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878446390) · [Diff révisé du moteur](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878446965)

## Preuves

Les trois suites Web ciblées totalisent 18 tests verts. Les deux suites du contrat d’étude et de représentation totalisent 10 tests verts. Le build Web/API, les frontières et la recette `studio05-analyse-sites.mjs` passent sur la branche. La maquette déjà visée a été vérifiée dans Chromium à 1 440, 390 et 360 px. La vérification de fusion sur `main@0d0d3d21` passe.

La recette Terrain L04a est rouge à l’ouverture de Ratios, à l’identique sur la base L05 propre. DB-3 reste une vérification en CI. [Signalement Terrain](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878069189)

Les sous-parties 1 et 2 ont été remises, avec build et typecheck globaux verts. Les tests Web totalisent 2 164 succès. Le cycle local global attend les suites sur base attestée. Le correctif Terrain séparé passe en Chromium sur la base L05. [Remise registre et contrat](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878224656) · [Correctif de la recette Terrain](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7878262620)

La recette Studio 05 avec Présenter passe dans Chromium. Elle vérifie les catalogues, la navigation, la réponse du service de palettes, l’application différée, la conservation d’Eau et la réouverture d’un récit historique. Le profil Studio, les verrous, l’annulation et le rétablissement sont vérifiés au niveau du moteur et dans le raccord Studio, y compris pour une case partagée entre deux rôles.

## Sous-partie 3 · Repli de légende

Sur la tête intégrée `84af4652`, Modes et Vues annoncent « Légende analytique non qualifiée » dans la carte Représentation en l’absence de résultat. Situation annonce le même état pour le contour de contexte. La recette contrôle le retrait du contour et de son état de légende quand sa révision diverge. Elle contrôle aussi que la légende de présentation reste dans Colorgram, où elle accompagne son schéma. [Découpage visé](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879158082)

Le témoin analytique positif relève d’un lot ultérieur. Il attend l’identité persistée de la révision du résultat L05 et un fournisseur de légende autorisé pour ce résultat et cette portée. Le ratio L05 est encore en mémoire et le GET d’un indicateur GeoData porte sur la couche entière. Le raccord réutilisera la légende effective G06 à travers un point d’entrée visé et la projection publique `legendeLue` pour les indicateurs. La source fournit les classes, effectifs, absences, dates et unités. [G06](https://github.com/RachEma-ux/Fadi/commit/5f50e7d5) · [Qualification du fournisseur](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879083516)
