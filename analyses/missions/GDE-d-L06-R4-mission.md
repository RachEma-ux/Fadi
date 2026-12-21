# GDE-d · L06-R4 — Profondeur de l’axonométrie

Base exacte L06-R3 `0c560d6c`. Ce lot corrige le désaccord entre couleur et sélection sur des triangles coplanaires de tailles différentes et sur des faces séparées de 5 mm dans une vue kilométrique.

- Le panneau GeoData calcule la profondeur du fragment par intersection avec le plan métrique du triangle. La profondeur reste comparable entre lots après zoom. Deux faces au même plan utilisent le même calcul et sont dessinées selon leur rang visible.
- Les plans sont calculés sur les positions locales en double précision avant leur passage au GPU. Les constantes de projection tiennent compte de la taille du tampon et de la translation de la caméra. Les géométries de rendu sont dépliées à la construction pour affecter un plan à chaque triangle. L’ordre des triangles est conservé pour la sélection.
- Périmètre limité au panneau `DiagrammeAxonometrie.tsx`, au calcul de profondeur et à son test, puis à l’hôte et à la recette d’axonométrie. Dépendances L06-R2 et L06-R3. Aucune migration.

La recette conserve les 18 profils existants et ajoute huit profils de 1 km et 2 km, chacun avec deux ordres de dessin, les deux langues et les mêmes vérifications de couleur et de sélection. Elle relève la version de Chromium et le pilote SwiftShader. La tranche CI `complements` appelle déjà cette recette.

Vérification locale du calcul des plans, de l’adaptateur et de la sélection avec 15 tests ciblés. Un banc WebGL équivalent en OpenGL ES 3 sur llvmpipe a vérifié 1 280 vues, dont trois au zoom plancher étaient hors de la couverture du triangle attendu, contrôlé isolément. Le résultat CI Chromium/SwiftShader fait l’objet du rejeu d’intégration.
