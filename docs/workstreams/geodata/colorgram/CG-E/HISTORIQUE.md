# CG-E — historique

## 6 décembre 2026 — CG-E1, carte 2D

- Décision (mode Auto) : la palette d'origine (jamais modifiée, ou « Couleurs natives pour la carte ») ne peint rien,
  pour que l'ouverture d'une carte ne change pas son apparence ; seuls les rôles affectés sont peints.
- Décision : un fond image reste intact (contrat Colorgram : fond fournisseur protégé, matrice CG-D T4).
- Le test de pureté du noyau Colorgram (CG-D) liste désormais `rendu.ts` (pur, imports relatifs seulement).

## 6 décembre 2026 — CG-E2, contrat 3D et Studio

- CG-E1 fusionné (#726) après correction du retour Codex : « Couleurs natives pour la carte » remet aussi la palette
  appliquée de la session à l'origine (`retirerApplique`), la carte retrouve ses couleurs à l'écran.
- Audit du dépôt : GeoData n'a pas de scène 3D (aucune extrusion de bâtiments) ; la 3D existante (Atelier, Studio,
  Planche) est liée aux projets, que GeoData ne peut pas importer (indépendance) ; aucune carte Studio « Analyse du Site
  de Projet » n'existe. Décision (mode Auto) : livrer le contrat pur commun (contrat Colorgram §7 et §8) sans inventer de
  scène ni de géométrie ; chaque moteur déclare ses groupes de rendu par rôle, aucune correspondance devinée.
- Studio ne reçoit que la carte enregistrée (jamais brouillon, verrous, favoris ni historique) ; un style identique ne
  crée pas de nouvelle révision de présentation ; une présentation relue est reconstruite depuis sa palette.
- Contrôles : `vitest` geodata-model 424 tests verts (dont 7 nouveaux), typecheck geodata-model et web verts ; typecheck
  API non concluant dans cette session (dépendances locales incomplètes, erreurs présentes aussi sans le changement) : CI.
