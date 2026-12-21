# Voie A · A10 · SIG et terrain multiéchelle

## Mandat

L’extension 7 fournit à Atelier et Planche un repère partagé pour la parcelle, le BIM et le relief, avec des points de contrôle et un tuilage multiéchelle. Elle conserve le parcours cartographique MapLibre. Le visuel en 3D est une vue dérivée. Le document et ses cotes continuent d’être gérés par leur hôte. [Plan exhaustif, Voie A](https://github.com/RachEma-ux/Fadi/blob/9b264ae296a53efc761d5af9ce28f0fbf91af2a2/analyses/concepts/Fadi-Plan-Implementation-Exhaustif-V1.md) · [Mandat et base](https://github.com/RachEma-ux/Fadi/issues/692#issuecomment-7879879523)

Base prescrite `9b264ae296a53efc761d5af9ce28f0fbf91af2a2`, arbre `27db69b365048ce8a05e5519a1f2311ad9976397`. Branche de travail prévue `codex/voie-a-lot-10`. Taille XL dans le plan. Le stock et la fiche précèdent le visa du code. Le raccord aux matières F12 relève des profils de rendu A13 dans ce plan.

## Stock à reprendre

| Stock | Constat sur la base et suite |
| --- | --- |
| A5, scène et mesure | Atelier compose déjà `Lecteur3D` dans `Scene3D`. Les caméras, lots, désignation et ressources GPU sont communs. A10 ajoute des objets du relief dans la scène de l’hôte. Le banc synthétique et le P.118 complet restent deux références distinctes. [État A5](https://github.com/RachEma-ux/Fadi/blob/9b264ae296a53efc761d5af9ce28f0fbf91af2a2/docs/workstreams/moteur-3d/STATUS.md#L48-L71) |
| B2 et B3 | `HoteWorker`, ordonnanceur, transferts et protocole commun sont présents dans `lib/calcul`. L’hôte raccorde calcul et rendu. Les deux noyaux restent indépendants. [B2/B3 fusionnés](https://github.com/RachEma-ux/Fadi/pull/756) · [Frontières](https://github.com/RachEma-ux/Fadi/blob/9b264ae296a53efc761d5af9ce28f0fbf91af2a2/scripts/frontieres.json#L32-L39) |
| G25 puis K1 | G25 ajoute `lireEnveloppeSite` au paquet GeoData. K1 la consomme et impose site, version, empreinte, axes `lon-lat`, nord vrai, zéro et référence verticale. Les deux livraisons viennent d’une branche divergente de la base. Faire viser le report de leurs seuls fichiers utiles, dans cet ordre, et confirmer le SHA composé. [G25](https://github.com/RachEma-ux/Fadi/commit/367f3a08ddf6f6f63cc12c9570299f6bf00912a3) · [K1](https://github.com/RachEma-ux/Fadi/commit/edda109fc3543bce189f26205f1132b905051d8d) |
| C3 et F09 | `depuisDessin`, `versDessin`, vérification verticale et triangulation déjà disponibles. Les altitudes de GeoData sont ramenées au zéro déclaré et les lacunes restent ouvertes. Les recettes du terrain et de l’emplacement couvrent le parcours Planche actuel. [Terrain du site](https://github.com/RachEma-ux/Fadi/blob/9b264ae296a53efc761d5af9ce28f0fbf91af2a2/packages/sandbox-planche-model/src/terrain-site.ts#L1-L73) |
| TER-04/05/09 et MapLibre | Les images de tuiles contiennent altitude colorée, pente ou ombrage. Les courbes sont des tuiles vectorielles. Le catalogue fournit droits, couverture, produit, pas et référence verticale. K1 conserve les points et la couverture des profils, tandis que les altitudes viennent du service numérique. La route de profil accepte le produit et le pas. Elle n’expose ni choix d’une version exacte ni garantie d’empreinte dans son reçu. [API terrain](https://github.com/RachEma-ux/Fadi/blob/9b264ae296a53efc761d5af9ce28f0fbf91af2a2/apps/api/src/routes/geodata/terrain.ts#L62-L151) · [Décisions TER](https://github.com/RachEma-ux/Fadi/blob/9b264ae296a53efc761d5af9ce28f0fbf91af2a2/docs/workstreams/geodata/terrain/DECISIONS.md) |

Contrôle de stock sur les blobs exacts, avec un lanceur Node et les assertions des suites existantes. G25 5/5, K1 4/4, terrain C3 8/8. Ces cas établissent la lecture et la géométrie déjà livrées. Le cycle complet se jouera sur le SHA d’intégration.

## Découpage proposé

1. **Repère et positionnement.** L’hôte établit `PorteeK1` d’après le site courant et les droits relus. L’adaptateur applique les conversions C3 aux points qualifiés, en mètres du dessin et avec le nord déclaré. La Planche et l’Atelier gardent leurs coordonnées BIM. L’origine et deux points de contrôle déclarés démontrent orientation, échelle et coïncidence parcelle/BIM. Si l’emprise sort du domaine qualifié du plan tangent ou si les contrôles manquent, la carte reste utilisable et le positionnement précis est non évalué. Le zéro numérique est admis. Un zéro absent ou un datum incompatible bloque le relief et laisse disponibles les données planimétriques déjà qualifiées.
2. **Charge utile et tuilage.** GeoData fournit les échantillons numériques, la couverture, la provenance et la preuve du couple version/empreinte autorisé. Reprendre le service de profil et les limites existantes. Si la version ne peut être exigée avec le stock, soumettre à l’intégration GeoData l’extension du profil pour lire la version imposée et vérifier son empreinte. La décision distingue les fichiers locaux des sources distantes déjà épinglées. Valeur, unité ou droit manquant produit un motif qualifié. Les tuiles choisissent des échantillons réellement lus, sur le même repère et la même référence verticale. Aux bords, les voisins partagent les mêmes points qualifiés. Un niveau grossier garde les lacunes de couverture. Le calcul passe par B2 côté hôte avec limite de points C3, annulation et exclusion des résultats d’une révision périmée.
3. **Rendu et recette.** Le noyau WebGL2 reçoit des géométries et métadonnées neutres et libère les ressources au remplacement. Le référentiel local garde les coordonnées GPU proches de l’origine. Atelier et Planche raccordent la même donnée à leur scène. MapLibre garde son moteur, ses sources colorées, ses contours et son attribution. La maquette, si un indicateur ou un interrupteur doit être ajouté, passe au visa en FR/EN à 1 280 et 390 px avant le code UI. Toute nouvelle commande emprunte le registre et le menu par familles. La source, sa couverture, le pas natif et la précision qualifiée restent lisibles dans les surfaces existantes appropriées.

### Fichiers proposés

- **Repère** — `apps/web/src/lib/contrats-projet/adaptateur-k1-terrain.ts` et tests, avec raccord aux lecteurs G25/K1. `packages/sandbox-planche-model/src/terrain-site.ts` et ses tests seulement si la signature C3 doit recevoir les champs minimaux du repère.
- **Tuilage** — `apps/web/src/lib/moteur-3d/terrain-multiechelle.ts` et tests, adaptateur hôte de lecture et travailleur bornés. La frontière `lib/moteur-3d` et `lib/calcul` passe par l’hôte. Si le raccord versionné exige une API, lot distinct avec l’intégration GeoData sur `routes/geodata/terrain.ts`, `lib/geodata/terrain/services.ts` et tests concernés.
- **Rendu** — `sandbox/planche/vue-planche.ts`, `atelier/nouveau/vue3d/scene3d.ts` et l’adaptateur de carte si une donnée de repère doit lui être transmise. Appels réseau recensés dans `independance.test.ts`. Fragments séparés pour `Planche.tsx`, `messages.ts`, `en.json` et `ci.yml` si un raccord visé les requiert.

### Recette d’acceptation

Lecture K1/G25, origine et deux points de contrôle avec nord non nul, zéro déclaré, absence de zéro, produit ou version substituée, datum incompatible, droits retirés. Passage gros/fin et bords de tuiles avec trou connu, altitude issue de la source, masque conservé, annulation et changements de révision. Vérifier le même placement dans Atelier/Planche et l’intégrité de la carte et des légendes. Comparer P.118 en configuration témoin, puis relever les appels et triangles avec relief en bureau et téléphone. Rejouer `geodata-terrain.mjs`, `planche-terrain.mjs`, `planche-emplacement-soleil.mjs` et `atelier-nouveau.mjs`. Build, typecheck, tests, build API si nécessaire et vérification de compatibilité avec main avant PRÊT.

### Décisions demandées

Confirmer la composition G25/K1 sur `9b264ae2`, puis l’ordre repère → tuilage → rendu. Désigner le producteur du reçu de lecture numérique versionné et les sources de référence qui serviront aux points de contrôle. Tant que ce reçu manque, le volet relief sort avec le motif « version numérique non attestée ».

## Tranche K1-M1 · producteur du document

Visa du 21 décembre 2026, base `main@3aedba5a`. La route de lecture GeoData remet une enveloppe G25 et une portée de droits pour la révision exacte d'un site privé. La frontière neutre assemble K1 avec le point et le nord déclarés. Le reçu numérique est déjà sur `main`. Le raccord de ce reçu aux hôtes et les sources du calage réel restent les tranches K1-M2 et K1-M3. [Visa](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7914775299) · [Fiche de clôture](../../docs/workstreams/moteur-3d/K1-CLOTURE.md)

Périmètre de K1-M1. Route `sites.ts`, helper `enveloppe-site-k1.ts`, référence `reference-site.ts`, contrat neutre `contrat-geodata-k1.ts`, leurs témoins, la garde K1 et le suivi du chantier. Vérifier l'assemblage en local et la lecture PostgreSQL sur DB-3 en CI. La tranche se déroule sans changement d'interface ni migration.

L'arbitrage du renouvellement ajoute `app.ts`, `middleware/require-auth.ts` et `lib/auth.ts` au périmètre. Le POST seul désactive la mise à jour glissante de la session, dont le contrôle reste commun. [Visa](https://github.com/RachEma-ux/Fadi/issues/847#issuecomment-7915846874)
