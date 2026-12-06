# SU-3 — Site de projet et import KML / KMZ confidentiel

Programme GeoData « Source universelle » (Issue parapluie [#687](https://github.com/RachEma-ux/Fadi/issues/687)),
branche `claude/geodata-su3-site-projet`, partie de `main@b446dbe8`. Mandat du 5 décembre 2026 (fil « geoData ») :
Claude supervise, un agent spécialiste réalise le lot ; le superviseur pousse, ouvre la PR, suit la CI et fusionne.

## Concept décidé par le maître d'ouvrage

Fadi commence par la localisation du site du projet immobilier. Deux entrées convergent vers un même objet
« Site de projet » :

1. import d'un KMZ / KML confidentiel ;
2. navigation libre, puis sélection ou dessin.

Depuis le site, des périmètres d'analyse (local, urbain, territorial, régional) dont les dimensions sont **déclarées** par
l'utilisateur : aucune distance par défaut, une valeur absente est « non définie ». GeoData garde son autonomie pour
l'exploration sans projet. Trois espaces logiques : données communes GeoData, données privées du site, données d'analyse
du projet. Les fichiers KMZ ne sont **jamais** transmis à un fournisseur externe ; les requêtes distantes qui pourraient
révéler la localisation confidentielle d'un site sont contrôlées.

## Livrables attendus

1. Modèle pur (`packages/geodata-model`) : site (nom, géométrie WGS 84 taguée `geographic`, origine
   `kml` | `dessin` | `selection` | `emplacement`, portée `privee`), périmètres déclarés, validation.
2. Lecture KML / KMZ dans le navigateur seulement (polygones, multipolygones avec choix explicite, lignes / points
   écartés avec compte rendu, KMZ sans réseau) ; seule la géométrie retenue va à l'API, en espace privé.
3. Garde de confidentialité : site privé actif ⇒ aucune requête serveur vers un fournisseur paramétrée par sa géométrie ;
   avertissement visible ; test qui le prouve ; ce qui est garanti et ce qui ne l'est pas, documenté.
4. Interface GeoData : entrée « Site de projet » (icône, place, raccourci), import, dessin, reprise d'un emplacement,
   périmètres ; téléphone 390 px ; français source et `en.json`.
5. Tests (modèle, lecteur synthétique, garde, API sous DB-3), e2e si faisable.
6. Documentation : ce dossier, sections SU-3 de `STATUS.md` et `HANDOFF.md`.

## Hors périmètre

Données d'analyse du projet (troisième espace : rattachement à un projet du Parcours), parcelles cadastrales et bornes
(repère `cadastral`), documents confidentiels, convergence avec la base partagée `sites_projet` (décision à prendre,
voir `PLAN.md` § Choix à valider), production (Release du maître d'ouvrage).
