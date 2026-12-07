# SU-7 — historique

## 6 décembre 2026 — SU-7a

- SU-6c fusionnée (#743, main `9b3ddb27`). SU-1 à SU-6 sont dans `main`.
- Décisions (mode Auto) :
  - la recette tourne en CI sur un KML **synthétique** créé à la volée (carré de 0,01° au large du golfe de Guinée,
    aucune parcelle réelle) ; le rapport dit « ce n'est pas la recette P.118 » ;
  - le passage P.118 attend le fichier du site, que seul le maître d'ouvrage détient (aucun polygone P.118 dans le dépôt
    ni dans les fichiers du projet ; TER-D2 : la parcelle n'est jamais substituée) ;
  - le contrôle de confidentialité porte sur ce que le navigateur envoie : aucun corps de requête vers `/sites` ne
    contient du KML, une archive KMZ ou le nom du fichier ; avec le fond neutre, aucun hôte externe n'est appelé ;
  - le site est retiré à la fin (sauf `P118_GARDER=1`).
