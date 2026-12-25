# Allers-retours par format (E71, 26 décembre 2026)

Chaque fichier que GeoData remet est demandé par sa vraie route, relu par un lecteur qui n'est pas son écrivain, puis comparé à
la base (PostGIS). Jeux synthétiques, lieux fictifs. Essais : `apps/api/src/routes/geodata-allers-retours.scenarios.ts` et
`geodata-prix.scenarios.ts`. Au-delà de la borne, l'essai échoue.

## Fichiers remis, puis relus

| Fichier | Relu par | Écart mesuré | Borne |
| --- | --- | --- | --- |
| Diagramme, SVG | import SVG de la Planche | distances contre le terrain : 0,286 % | 0,5 % |
| Diagramme, PDF | import PDF de la Planche | page : 0,000 15 mm ; sommets contre le SVG : 0,000 24 mm de papier | 0,01 et 0,02 mm |
| Diagramme, DXF | GDAL et import DXF de la Planche | distances contre le terrain : 0,286 % | 0,5 % |
| Diagramme, GLB | lecteur GLB de la Planche | sommets contre la base : 0,017 mm | 1 mm |
| Plan de zone, SVG | import SVG de la Planche | distances contre le terrain : 0,279 % | 0,5 % |
| Terrain, GeoTIFF | GDAL, puis import de terrain de GeoData | altitudes, cellule par cellule : 0 m | 0 m |
| Terrain, courbes GeoJSON | import GeoJSON de GeoData | tracés contre la base : 0,062 mm | 1 mm |
| Terrain, courbes DXF | GDAL et import DXF de la Planche | sommets contre la base : 0,000 6 mm | 1 mm |
| Prix, CSV (agrégats et cellules) | lecteur des imports de prix | aucune valeur différente | égalité |
| Tableau de bord, CSV | GDAL | aucune valeur différente, absences gardées vides | égalité |
| Feuille de carte, SVG et PDF | recette `geodata-export-carte.mjs` | distances contre la base et dimensions de la page | 0,1 % et 0,01 mm |
| Site, JSON | recette `k1-raccord.mjs` | dépôt et reprise dans la Planche | égalité |

L'écart de 0,28 % des plans vient de leur projection (Mercator et ellipsoïde) : la feuille dit « échelle locale approximative ».

## Ce qui ne revient pas

- **PDF** : le texte est écrit avec une police embarquée. Un lecteur PDF le lit ; l'import PDF de la Planche garde les tracés, pas ce
  texte, et ne peut donc pas proposer l'échelle écrite sur la feuille.
- **DXF et SVG du diagramme** : un point devient un cercle. Les couleurs du DXF sont ramenées à la palette du format.
  Collé dans la Planche, le DXF garde ses tracés ; ses textes sont écartés et comptés comme refusés.
- **GeoTIFF** : une fenêtre plus grande que le terrain ajoute un bord « sans donnée ». Aucune altitude n'est ajoutée ni déplacée.
- **Courbes GeoJSON** : les tracés reviennent à plat ; l'altitude reste une propriété de chaque courbe.
- **Courbes DXF** : la Planche et GDAL lisent les polylignes 3D ; l'import DXF des Studios les écarte et le compte comme refusé.
- **CSV des prix** : un texte qui commence par `=`, `+`, `-` ou `@` reçoit une apostrophe, pour ne jamais devenir une formule.
- **CSV du tableau de bord** : point-virgule entre les colonnes, point pour les décimales.
- **PNG de la carte** : une image, sans coordonnées. Seules la taille et l'attribution se relisent.
- **KML et KMZ** : import seulement. GeoData n'en remet pas.

## Corrigé avec ce lot

Les deux DXF de GeoData (diagramme, courbes) ne déclaraient pas leur unité : la Planche la demandait. Ils déclarent maintenant le mètre
(`$INSUNITS` = 6).

## Bloqué par les droits

| Cas | Ce que la personne lit |
| --- | --- |
| Terrain dont l'export est refusé (GeoTIFF, courbes GeoJSON ou DXF) | « Usage « export » refusé pour … », aucun fichier |
| Diagramme dont une source refuse l'export (SVG, PDF, DXF, GLB) | la source nommée et « refusé par les conditions de la source », aucun fichier |
| Prix dont une source n'est plus autorisée | « Export non autorisé par les conditions de la source. », aucun fichier |
| 3DM, à l'import dans la Planche | « 3DM se lit avec la bibliothèque OpenNURBS, non intégrée. » et les formats à prendre à la place |
| SKP, à l'import dans la Planche | « SKP est un format propriétaire : sa lecture demande un composant sous licence, non intégré. » et les formats à prendre à la place |

3DM et SKP ne sont pas proposés à l'export. IFC et STEP sont traités par le lot « Importer la Planche dans Studio 01 à 04 ».
