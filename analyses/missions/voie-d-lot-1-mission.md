# Voie D · lot 1 · Studio 05 ASP-L02

## Mandat

Contrats d'étude autonome et écriture serveur des révisions, sur Studio 05. [#791](https://github.com/RachEma-ux/Fadi/issues/791) fait foi, avec les [décisions](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7871470906) et le [visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7871674202). Le report reprend `studio05/asp-l02@5fe5970a` pour les contrats et `studio05/asp-l03@295395dc` pour les routes et la migration d'étude. La branche de report proposée est `codex/voie-d-lot-1`, issue de main. #800 fournit le shell L00–L01.

## Fichiers et ordre

- Les contrats versionnés et leurs tests dans `packages/domain-model` et `packages/geodata-model`, leurs exports, manifestes et déclarations de dépendances. Le codec du brouillon existant reste distinct du numéro de révision serveur.
- Le routeur `apps/api/src/routes/analyse-sites-etudes.ts`, les révisions et liaisons de source en base, le montage dans `app.ts` et les garde-fous des préfixes API. Les migrations `0052_studio05_geodata_version_empreinte.concurrent.sql` et `0053_studio05_etudes.sql` créent l’index concurrent avant les tables et la clé étrangère composite. Les liaisons versionnées référencent les versions GeoData existantes.
- Le job DB-3 de validation exécute `analyse-sites-etudes.test.ts` et le contrôle de schéma SQL. Rejouer les suites de contrats, le contrôle des préfixes, la recette #800 et le cycle du projet. Donner la preuve sur une base jetable attestée.

## Hypothèses à vérifier

La source d'une lecture qualifiée se désigne par l'identifiant et l'empreinte exacts de sa version GeoData, transmis dans `sources`. Les chaînes d'un brouillon antérieur restent des déclarations. Le codec de fichier les préserve. Les écritures et lectures serveur refusent une déclaration sans couple version et empreinte exact dans `sources`. La clé `projectId` est réservée à toute profondeur, y compris dans les extensions. La réouverture et l'export contrôlent les droits au moment de la lecture. La mise à jour requiert la révision attendue et un nouvel identifiant de requête lors d'une modification du contenu.

L03A rassemble la sauvegarde, la reprise et le conflit côté interface. L03B rassemble les références présentées et la consommation des formats de reprise et d'export. Ces répartitions restent des hypothèses. Le geste Globe vers Cadrer de L01 reste à qualifier en J0 en conservant la recette #800.

## Suite L03A

Le mandat L03A couvre l'enregistrement, la réouverture, l'historique et la conservation du brouillon en cas de conflit, sur le shell #800 et le contrat L02 corrigé. [Mandat](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7872516920) · [Correctif L02](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7872804201)

`AnalyseSites.tsx` raccorde le panneau `PersistanceEtude.tsx` dans Cadrer. `messages.ts` réutilise les textes FR/EN du catalogue. `independance.test.ts` vérifie l'usage du client API commun et l'absence d'écriture du brouillon dans le navigateur. La recette `apps/web/e2e/studio05-analyse-sites.mjs` couvre la création, une révision suivante, la réouverture explicite, la lecture historique, une réponse tardive, un conflit et le rejeu de la duplication.

Valider que le cadrage et la saisie en cours sont restaurés séparément. Une réponse tardive doit préserver les modifications saisies pendant l'ouverture. Après un conflit, consulter la tête ou une révision historique laisse le brouillon local intact jusqu'au choix entre Dupliquer, Abandonner ma saisie ou Annuler. Une révision historique peut servir de brouillon pour une autre étude. Éprouver une famille absente, les deux liaisons ordonnées d'une révision dont une sans déclaration, et un refus après retrait de source. L'identifiant de demande est réutilisé si la même écriture est retentée après une réponse incertaine. L'export et l'impression d'une révision utilisent son contrôle d'export L02. Le JSON du brouillon porte le statut « brouillon, non exporté » et omet les références liées à cette révision. La recette doit couvrir une impression avec l'instantané autorisé, puis un refus 422 d'export et d'impression sur une révision encore consultable. La résolution des déclarations de source de l'ancien registre reste dans L03B.

## Suite L03B

Les parties visées couvrent la qualification explicite des références et la reprise des documents /1 et /2. Le report part de `ca2105cb73153c0738cd3772d2938ae64ccb3d32`. [Plan](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7874159886) · [Visa](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7874336613) · [Base](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7874513754)

- `PanneauReferences.tsx` lit le registre documentaire et le catalogue natif GeoData. Il revérifie auprès de GeoData le couple choisi, la publication et les droits de consultation et de stockage avant de le retenir. La requalification d'une ancienne déclaration est explicite. Les liens déjà présents, y compris sans déclaration, conservent leur ordre. Une référence dont GeoData n’expose aucune couche consultable reste à qualifier.
- `references-etude.ts` valide le champ facultatif `referenceSite` du brouillon avec le codec partagé. `SiteRepris.tsx` affiche la lecture et ses exclusions et, en /2, tous les périmètres. Le document original reste intact. Les couples des périmètres et des lectures doivent figurer dans les liaisons vérifiées de la révision. Le JSON du brouillon est annoté et les provenances liées sont réservées à l'export de révision contrôlé par L02.
- `AnalyseSites.tsx` et `PersistanceEtude.tsx` conservent distinctement cadrage, formulaire, document de site, révision et liaisons. `globe.catalogue` épinglé est conservé. Le Globe épinglé est non évalué et indisponible. **Dépendance ouverte hors L03B**. Un lot GeoData dédié doit fournir l'archive, les notices et la géométrie historiques par version. [Décision Globe](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7874339552)

Vérifier avec `references-etude.test.ts`, `independance.test.ts` et `apps/web/e2e/studio05-analyse-sites.mjs` les versions /1 et /2, l'ordre et l'identité des paires, un droit de stockage refusé par GeoData, le retrait et la non-substitution, la conservation de la saisie, les polygones avec trous, l'absence de lecture active pour un Globe épinglé et les formats d'export L02. Utiliser des fixtures synthétiques. Le témoin Globe v1/v2 relève du lot GeoData dédié. Le contrôle du champ de site est effectué dans le raccord Web et les droits des couples restent contrôlés par L02. Un document valide qui dépasse le plafond de 256 Kio de L02 reste dans le brouillon local après le refus d’enregistrement. Le seuil du serveur relève du contrat L02.

## Suite L04a, J1 en lecture seule

Base `36e8a26effa561160e56eb77e2ae4606d7fe71d8`. Le visa couvre les familles 02 à 05 d'Analyser. [Plan L04](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7874862462) · [Visa L04a](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7874970679)

- `TerrainEtContexte.tsx` consulte Sites via le client public et lit les zones actives de l'espace GeoData. La parcelle juridique est distincte des rôles zone d'étude, contexte et comparaison. L'aire cadastrale déclarée, la mesure plane du contour métrique qualifié et l'aire ellipsoïdale native sont distinctes. Le résultat de Sites atteste le repère du contour. Une lecture de site dont la tête diffère de la sélection donne un état indisponible.
- `ProfilTerrain.tsx` renseigne le transect WGS 84 et le pas du MNT. La réponse native porte la version, le datum, l'attribution, les transitions, l'interpolation et les lacunes. La pente est calculée par `contexte-terrain.ts` entre deux points successifs valides et de datum déclaré compatible. Les observations du bâti et du paysage accompagnent leur source et leur date.
- Les lectures vivent en mémoire. La persistance typée `fadi.site-context/1` relève de L04b avec son propre visa. La restitution des archives du Globe relève du lot GeoData dédié. Le relief et les surcouches 3D relèvent d'A10 et d'A11.

Vérifier les tests `contexte-terrain.test.ts`, `independance.test.ts` et la recette `apps/web/e2e/studio05-terrain.mjs` avec des données synthétiques. Éprouver un contour et une surface cadastrale différents, un site dont le CRS est inconnu, une lecture refusée ou révisée, une zone avec trou et deux polygones, une valeur nulle et un zéro dans le profil, une interpolation, une rupture de datum et une date d'observation absente. Les services natifs Sites, Zones et MNT sont vérifiés sur DB-3 lors de l'intégration. Toute inscription de la nouvelle recette à la CI s'accompagne de son entrée dans `E2E_DEFAUT`.

## ASP-L04b · Contexte de site versionné

- Les gestes Retenir la référence et Retirer modifient la sélection de travail. Enregistrer transmet facultativement les couples natifs. Le serveur construit `fadi.site-context/1` et le scelle dans `studio05-brouillon/2`. L’enveloppe `/1` conserve ses règles historiques.
- Un Site réel est requis. La parcelle provient de Sites et les trois autres rôles utilisent les zones GeoData autorisées. Le contexte conserve les repères et les surfaces justifiées. La mesure plane reste non évaluée quand le CRS métrique est inconnu. Les transformations restent vides.
- Les créations, mises à jour et rejeux contrôlent les couples exacts dans la transaction Studio. Une étude dont seul le contexte devient indisponible peut être rouverte avec ce contexte expurgé. Un retrait ou une nouvelle adoption doit être explicite. L’export Site exige la révision exacte du compte et l’autorisation de la révision Studio. Un contexte contenant une zone reste soumis au visa de son autorité d’export.
- Vérifier la compatibilité des anciennes révisions, la concurrence native et Studio, la purge et l’immutabilité dans la suite DB-3. La recette Studio 05 couvre la consultation sans adoption, le retour de la sélection, la reprise expurgée, le brouillon local et les impressions autorisées ou refusées.

## ASP-L05 · Ratios spatiaux

- La famille 06 mesure la couverture d’une couche GeoData polygonale qualifiée sur une zone retenue dans le contexte L04b. L’utilisateur choisit la version et la couche dans ses liaisons L03, puis déclenche le calcul. La définition `emprise-couche-sur-perimetre` version 1 affiche ses entrées, sa méthode et sa provenance.
- GeoData contrôle l’espace, les révisions, l’empreinte, la qualification et les droits de lecture et de calcul dans une vue transactionnelle cohérente. PostGIS projette en EPSG:6933, intersecte et unit les emprises avant de mesurer. Le dénominateur reste distinct des surfaces cadastrale et ellipsoïdale. Les lacunes ou géométries incompatibles laissent des résultats non évalués.
- La mesure en mémoire garde les couples exacts utilisés. Un nouveau couple écarte le résultat précédent. La comparaison pondérée et la publication suivent les lots prévus au plan Studio 05.
- Rejouer `ratio-spatial.test.ts`, les témoins GeoData DB-3 et la recette Studio 05. Vérifier les trous, les chevauchements, les doublons, les refus, les versions épinglées et le témoin historique 66 m² sur 96 m² avec 30 m² non classés. Le témoin synthétique sert à recetter la méthode.


## ASP-L06 / J2 · GDE, modes et vues

Le registre GDE et le contrat de représentation dépendent d’ASP-L02–L03 et des résultats disponibles. Le raccord des sous-parties 1 et 2 part de la tête intégrée d’ASP-L05, `e683ea7b`. [Plan](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877765430) · [Ordre du lot](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7877827823)

- Le registre, son générateur et les tests vérifient les 36 familles de la matrice. Situation et son adaptateur lisent le contour de la zone d’étude retenue dans le client commun, au couple exact. Les messages de l’interface sont dans le catalogue.
- `studio-affichage.ts` utilise les schémas existants pour lier un résultat exact et modifier l’affichage sans changer l’identité du résultat.
- Vérifier `registre-gde.test.ts`, `contexte-terrain.test.ts`, `independance.test.ts`, `studio-affichage.test.ts` et `studio05-analyse-sites.mjs`. La recette éprouve le contour à trous, une vue indisponible, la divergence de révision, le contrôle de l’impression et le maintien du ratio sans nouveau calcul après un changement de présentation.
- Raccorder Présenter après les sous-parties 1 et 2, selon la maquette visée. Attendre le contrat neutre G06 pour la légende effective. [État](../../docs/workstreams/studio05/ASP-L06/STATUS.md)

## Preuves requises

| ID | Vérification |
| --- | --- |
| DAT-01 | Identités et schémas versionnés, compatibilité du brouillon et du site. |
| DAT-02 | Lecture du registre par autorité existante, aucune écriture de source, contrôles de lecteur, d'usage et d'export. L'autorité des transferts à un autre destinataire reste à éprouver sur sa route consommante. |
| DAT-05 | Réouverture des révisions exactes et de leurs références, y compris après une mise à jour concurrente. Contrôle des droits au rejeu. Le commit vérifie le scellement des positions et le lien de chaque déclaration. Éprouver la cascade de suppression d'un compte avec références privée et commune. |
| DAT-06, DAT-07 | Les contrats distinguent définition, résultat et représentation. Le moteur, l'invalidation sélective et la visibilité en situation doivent être vérifiés à leur raccord. |
| OPS-01 | Rejeu de création et de mise à jour, refus d'une révision périmée et retour arrière sur contrainte de référence. |
| BMCP-R19, R24 | Repères et transformations explicités par les schémas. Conservation du brouillon antérieur et des références exactes. Cas intégré de publication et de transformation à éprouver. |
| BMCP-R35 | Lien exact version et empreinte protégé par la contrainte de référence différée. Protection du cycle de publication et de ses autres ressources à vérifier à son raccord. |

Le suivi distingue la preuve documentaire, les tests exécutés et la réception. Aucune preuve de production ou de recette intégrée n'est attribuée avant exécution.
