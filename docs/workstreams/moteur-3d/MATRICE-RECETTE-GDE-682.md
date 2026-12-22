# #682 — matrice de clôture Geospatial Diagram Engine
## Mise à jour du 22 décembre 2026

Le relevé ci-dessous est celui du 6 décembre, gardé tel quel : il ne décrit pas l'état actuel de main. Seules ces lignes ont été
rejouées depuis, sur l'application et une base jetable ; les autres sont à relire avant de s'y fier.

| Ligne | Rejoué le 22 décembre | Preuve |
| --- | --- | --- |
| Lot 08 (T01, T02) | Couverture par l'union des surfaces, méthode 2, superposition dite | `geodata-couverture-analyse.mjs` |
| T02 | Trou et îlots contre PostGIS | `geodata-decoupage-trous-http.mjs` |
| T08 | Reprise après panne, retard écarté, droit relu, annulation, dans un vrai fil Node | `geodata-worker-reel-t08.mjs` |

Pour le démonstrateur P.118 (GDE-L13), voir `GDE-L13-FIN-P118.md`.

## Relevé 6 décembre 2026, 04 h UTC

Lecture de main et preuves locales. **Une validation de Claude n'est pas une fusion. Une fusion n'est pas une recette en préproduction.** À ce relevé, le plan natif de #711 est visible sur main ; les fichiers nommés des candidats CE-01, cadres 8.3, terrain/site, qualification, C2-calques, agents, Portfolio, SVG et P.118 n'y sont pas retrouvés. Le lot 08 est validé par Claude (7450836250) mais etudes.ts est encore le blob 00c9270e, antérieur au correctif. C2 D8 approuvé pour intégration, fichier D8 non constaté sur main. Ne pas lui attribuer de statut de CI ou de préproduction.

Dans le tableau : « local » désigne un contrôle exécuté ou un extrait de comportement précisé ; « candidat » du code proposé et transmis ; « natif » du code vu sur main. Les droits ne se déduisent jamais d'un test de forme.

| Exigence | Preuve actuelle | Contrôle de sortie avant clôture |
| --- | --- | --- |
| GDE-01 | Plan natif #711 ; 3 masques 8.3 candidat ; révision vérifiée en HTTP et contours à trous testés. | Réouverture d'une définition figée qui résout **à la fois** ancienne zone et anciennes versions consultables, sans repli. |
| GDE-02 | CE‑01 candidat, références exactes, provenance, lecture autorisée et portée séparées ; preuve source dans le lot 08. | Picking d'un objet sémantique depuis 2D puis 3D, mêmes identifiants, droits revérifiés. |
| GDE-03 | Composition GeoData native et styles ; préadmission sait refuser une couche masquée ou remplacée. | Recette navigateur ordre, styles, masquage et Annuler entre carte et diagramme consommateur. |
| GDE-04 | Un plan 2D natif ; cadres et SVG nord/échelle/attribution en candidats 06/15. | Rendu navigateur des trois cadres et plusieurs couches, légende lisible, attribution réellement autorisée. |
| GDE-05 | Le passage local/vertical et le picking Planche natif du lot 10 ont été éprouvés ; IFC conservé. | Adaptateur axonométrique 8.4 branché avec caméra orthographique et picking sur une scène GeoData native. |
| GDE-06 | Poses transitoires C2 testées en avant/arrière ; aucune extraction dans le contrôleur. | Intégrer 8.5 ; éclater, empiler, déplacer, masquer et revenir à 0 dans le vrai renderer, invariance chiffrée du résultat scientifique. |
| GDE-07 | 36 familles qualifiées par inventaire, garde de forme validée ; preuve solaire F17 et couverture native. | État activé uniquement pour les jeux/méthodes qualifiés, témoins par famille et contrôle d'absence. |
| GDE-08 | Empreintes/provenances en Planche, preuves environnementales et distinctions dans dossiers; pas de couverture globale. | Symboles et repères liés à la cause et au terrain de la carte ; pas d'annotation hypothétique présentée mesurée. |
| GDE-09 | C2 normalisé, candidat mouvement réduit et pose par chapitre ; suites locales. | Raccord 8.5, navigateur molette/tactile/clavier, retour arrière et repli mouvement réduit, aucune requête SIG déclenchée. |
| GDE-10 | Courant natif et fiche d'export antérieure immuable vérifiés en API. Ancienne carte interactive non résolue. | Ouvrir ancien N publié après N+1, conflit d'édition et contrôle d'accès, sans remplacer ni recalculer implicitement. |
| GDE-11 | Fiche et droits natifs ; SVG autonome d'une couche candidat, reconnu en XML. | Décision serveur par forme d'export et validation des analyses jointes au moment autorisé ; sorties structurées réellement ouvertes. |
| GDE-12 | GeoData natif ; lots 08 et 14 validés localement jusqu'aux contrats ; IF‑001 refuse encore le type GeoData. | Rattachement explicite Studio, FR/EN, téléphone et repli WebGL via l'interface, sans créer d'outil concurrent. |
| GDE-13 | Témoin d'exemple P.118 à 4 bornes, 6 variantes, 21 étapes, plan 2D et zone indicative relue sans copie de coordonnées. | Zone/révisions et droits réels, datum vertical, raccord des modules et recette graphique dans l'environnement de validation. |
| GDE-14 | CE‑01 et CE‑04 pilotes en candidats ; réemplois de postes natifs. Pas de seuil de performance validé. | Charge, workers, cache stable par révision/droits, métriques GPU/mémoire et budget comparé sur même version/scène. |

| Test | État exact | Étape suivante |
| --- | --- | --- |
| T01 | Contrat et refus de source exercés dans CE‑01 / 08, repère dans 05/10 ; preuve composite locale. | Appel complet par l'hôte réel pour les références actives. |
| T02 | Polygones superposés, contigus, disjoints, contact, couverture et plafond 5000/5001 sur PostGIS ; trous du SVG et masques testés séparément. | La recette T02 sur PostGIS vérifie trou et multipolygone, puis sépare explicitement le masque d’affichage ; confirmer en cible. |
| T03 | Relecture du témoin P.118 et du plan 2D ; sauvegarde N/N+1 ; fiche N figée. | Réouverture interactive N avec version de chaque couche résolue ou indisponibilité explicite. |
| T04 | XML éditable, contour structuré, métadonnées attribuées, un calque ; candidat. | Export serveur multicouche et fichiers DXF/PDF admis par recette. |
| T05 | Picking/IFC Planche, pose de calques pure, pas d'éclaté GeoData branché. | Test natif 0→max→0 avec mêmes références et mêmes mesures. |
| T06 | Suite lecteur C2, coupes, retour arrière et mouvement réduit sur le modèle. | Relier rendu et contrôler gestes natifs en navigateur. |
| T07 | Source absente/périmée testée pour plusieurs usages, tiers refusé, décision passée sur fiche figée. | Révocation réelle recontrôlée au téléchargement et analyses adjointes traitées par même garde. |
| T08 | Vrai fil Node avec le Worker Studio natif : reprise après panne, annulation et écart du retard vérifiés ; droits relus. | Relier au consommateur final et contrôler la concurrence et le cache par version/portée dans le navigateur. |
| T09 | Vérifications TypeScript et frontières locales ; rendu FR/EN natif des cadres en SSR. | Confirmer chargement différé et repli WebGL mobile/desktop ; mesurer les ressources GPU quittant l'écran. |
| T10 | Mesures ciblées Node, aucune mesure de trame sur P.118. | Relever appels et latence/p95 avec le même corpus et le même poste avant/après. |
| T11 | 08 et 14 contrôlent les deux frontières ; P.118 fixture cohabite en local ; refus IF‑001 normal. | Intégrer ce port et assurer le transfert des mêmes versions jusqu'au Portfolio. |
| T12 | Suites et API locales étayées ; aucun statut CI agrégé ni preuve de déploiement de ces candidats. | Relevé CI sur SHA exact, journal de préprod et recette visuelle, avant acceptation. |

## Décisions les plus utiles pour le prochain raccordement

1. Consolider sur un SHA unique et vérifier les dépendances de patch (CE‑01 et cadres touchent le même index ; les 05/08/10/11/14/15/17 se rejouent en série).
2. Finir d'abord la résolution de provenance derrière IF‑001 et la réouverture explicite (T03/T07/T11). Ne pas déguiser des références en pièces d'étape.
3. Raccorder 8.4/8.5 au rendu et à la timeline C2 avant de compter une fonction 3D (T05/T06/T09). Le mouvement réduit natif n'est pas par lui seul une recette des éclatés.
4. Produire un relevé CI/visualisation séparé de la relecture du diff. Ne rien annoncer publié avant journal fiable.
