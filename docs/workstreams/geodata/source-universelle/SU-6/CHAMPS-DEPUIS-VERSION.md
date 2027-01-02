# Champ lu depuis la version publiée d'une source (E57)

Méthode citée par la preuve de chaque champ chargé ainsi (`methodologyRef`). Code :
`apps/api/src/lib/geodata/champs-version.ts` ; description : `docs/geodata/sources/champs/champs.json`, clé
`couchesDeVersion`.

## Ce que porte la description, ce qu'elle ne porte jamais

Identifiant, source, nature (`modelled` ou `estimated`), grandeur, unité, maille, décimales, et pour chaque pas la bande
du fichier et sa période. **Aucune valeur** : elles viennent du GeoTIFF archivé en base (`geodata_fichiers`), dont
l'empreinte est celle de la version publiée. Version absente, non publiée ou fichier non archivé : la couche n'est pas
chargée et le bilan d'import le dit.

## Calcul

1. Maille : moyenne simple de `agregation` × `agregation` cellules du fichier. Une seule cellule source sans valeur
   laisse le nœud **non évalué** ; rien n'est complété, jamais de zéro à la place d'une absence.
2. Le nœud est posé au centre de sa maille ; les lignes vont du sud au nord ; repère EPSG:4326 pour l'affichage.
3. Arrondi à `decimales`, plus fin que la précision déclarée par la source ; la lecture n'affiche que trois chiffres
   significatifs.
4. Les bords sans valeur communs à tous les pas sont retirés. Un nœud hors du cadre est non évalué.
5. Révision = empreinte de la version + empreinte de la description : une version remplacée ou une description changée
   donne une révision nouvelle, l'ancienne reste lisible et marquée retirée.

## Niveau et légende

- CHIRPS est une estimation (satellite et pluviomètres) : **E1**. Global Wind Atlas est un modèle : **E2**. Le niveau se
  déduit de la nature, il ne se déclare pas.
- Légende commune à GeoData et à Studio 05 (`packages/geodata-model/src/legende-champ.ts`) : une seule échelle pour tous
  les pas d'une couche, bornes « ≤ » et « ≥ » au même arrondi dans les deux écrans.
- Titre, producteur, attribution, licence et précision sont lus dans la version publiée à chaque demande.

## Animation

| Champ | Lecture animée |
|---|---|
| E0 | jamais |
| E1, estimation dont chaque pas a sa période | oui, à quatre conditions ci-dessous |
| E1 sans période par pas, ou dérivé | non |
| E2 / E3, plusieurs pas | oui (règle d'origine) |
| Un seul pas (vent moyen, cumul annuel) | non |

Conditions pour une estimation datée (décision du 25 décembre 2026) : le mois de chaque image et la mention
« estimation (E1) » restent visibles ; aucune image n'est calculée entre deux mois ; l'échelle est la même pour tous ; la
lecture ne démarre jamais seule et s'arrête quand la page est cachée.

## Limites

- Les douze mois sont ceux de **2025** : la copie de Digital Earth Africa n'a pas juillet 2024 ; aucun mois n'a été estimé.
  Le cumul annuel chargé est celui de **2024** : les deux jeux ne se comparent pas, l'écran nomme l'année de chacun.
- Moyenne de cellules et non reprojection : la surface des cellules varie avec la latitude, l'écart à l'intérieur d'une
  maille de 5 cellules est négligé et dit ici.
- Une maille n'est pas une mesure au point touché : elle vaut pour toute sa surface.
