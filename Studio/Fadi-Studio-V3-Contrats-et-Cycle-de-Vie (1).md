# Studio V3 — Contrats, calculs, droits et cycle de vie

**Document lié :** [Concept Studio consolidé V3](Fadi-Concept-Studio-V3.md).

**Nature :** note technique de proposition pour le concept Studio V3. Les constats ci-dessous résultent d’une lecture de sources au commit `a4353c4026164675ae3a827faa70233b55167b15`. Aucun test applicatif n’a été exécuté et aucun fichier du dépôt n’a été modifié pour cette note. Les noms de contrats nouveaux sont proposés ; ils ne désignent pas des schémas déjà adoptés.

## 1. Constats vérifiés et conséquences

### 1.1 La référence GeoData actuelle est un renvoi, sans copie des valeurs

Le fichier [reference-site.ts][S1] définit réellement `geodata.reference-site/1`. Son commentaire et son contenu portent une séparation forte : aucune valeur d’indicateur, de prix ou d’altitude, aucune donnée d’un autre module ; uniquement les versions lues, leurs empreintes, méthodes, paramètres et métadonnées. La référence est autoportante, sans stockage propre dans GeoData, et possède une empreinte canonique SHA-256.

L’entrée géométrique est un `Point` ou `null`. Les six rubriques sont `unites`, `indicateurs`, `services`, `prix`, `grilles`, `terrain`. Les exclusions sont motivées : source provisoire, données personnelles importées, empreinte absente, droits inconnus ou insuffisants, capacité d’export des prix absente. Une lecture partielle conserve également ses lacunes.

**Conséquence :** l’extension doit enrichir les périmètres et références de données sans transformer GeoData en stockage des études Studio. Les résultats d’analyse appartiennent à un contrat Studio distinct. Leur rattachement aux sources reste porté par l’étude et par les références de provenance.

L’empreinte assure une propriété d’intégrité du document comparé. Elle ne constitue ni une signature d’autorité ni un droit d’accès. Le validateur actuel vérifie le format, quelques éléments de structure et l’empreinte ; il ne faut pas le présenter comme une validation complète de toute la sémantique de la référence.

### 1.2 Les droits sont déjà distincts par usage

[droits.ts][S2] distingue consultation, stockage, calcul, tuiles, usage commercial, partage, téléchargement et export. Un droit absent reste `inconnu` et bloque l’usage concerné. Les imports personnels autorisent certains usages privés mais refusent le partage dans le périmètre actuel.

**Conséquence :** le passage de données privées de GeoData vers une étude Studio du même utilisateur ne doit pas être assimilé automatiquement à un partage public. Il exige un mécanisme explicite de consommation dans le même espace autorisé. Le transfert à un autre utilisateur ou à une organisation est une opération distincte, qui ne devient pas autorisée par l’ajout d’un champ `private: true`.

### 1.3 Le modèle de site est réutilisable au travers d’une interface stable

[site.ts][S3] contient `SiteParcel`, `SiteGeographic`, `SiteContext`, `SiteObservations`, `SiteElevation`, `SiteOption` et `siteOptions()`. Le modèle distingue repère cadastral, repère local et coordonnées géographiques, ainsi qu’observation et hypothèse. Les options sont des intentions de zonage ; elles ne représentent pas des droits à construire.

Un objet interne tel que `SiteContext` contient une fonction de conversion facultative. Il ne doit donc pas être sérialisé tel quel dans un contrat réseau. L’adaptateur cible extrait les données utiles et remplace cette fonction par la description d’une transformation ou sa référence, avec version, repères, unités et qualité connue. La structure historique d’altimétrie contient notamment des points typés `unknown[]` : la nouvelle interface doit les qualifier avant consommation.

## 2. Contrat proposé `geodata.reference-site/2`

### 2.1 Évolution compatible

Le format `/1` reste inchangé et continue d’être accepté par ses consommateurs. Le format `/2` reçoit son propre schéma et validateur, avec une négociation de capacité explicite. Une ancienne référence est conservée comme pièce source ; un adaptateur construit une lecture normalisée pour Studio sans réécrire son original ni lui ajouter de permissions.

La conversion `/1 → /2` peut représenter une entrée ponctuelle avec ses références existantes. Une conversion inverse n’est possible que pour le sous-ensemble réellement représentable. Polygones, multipérimètres, couches et accès privés ne sont jamais supprimés silencieusement pour faire croire à un échange complet en `/1`.

### 2.2 Sections proposées

| Section | Contenu et validation |
|---|---|
| Identité | Format, version de schéma, date de constitution et identité de la référence |
| Périmètres | Un ou plusieurs périmètres identifiés ; Point, Polygon ou MultiPolygon selon l’usage ; rôle du périmètre et révision |
| Repères | CRS horizontal, ordre des axes, unités, référence verticale si nécessaire, transformations explicitement décrites |
| Sources | Identifiants de jeux, versions, artefacts et empreintes ; sélecteur de couche ou d’objets lorsque nécessaire |
| Méthodes de lecture | Opération de préparation ou de lecture, version et paramètres ayant conduit à la sélection |
| Qualification | Couverture, date d’observation, date de publication, résolution, précision, lacunes et statut de qualification |
| Politique d’usage | Références vers les décisions de droits et conditions d’export, avec instant d’évaluation ; aucune permission accordée par le seul payload |
| Exclusions | Source ou portion non incluse, motif et effet sur la complétude |
| Intégrité | Canonicalisation spécifiée et empreinte du contenu ; éventuellement signature serveur si le besoin d’authenticité le justifie |

Le contrat peut référencer la géométrie d’un périmètre ou transporter une géométrie admissible selon la politique du producteur. Les valeurs et géométries sources protégées restent récupérées par les API autorisées. Le choix « renvoi ou copie autorisée » doit être connu avant chaque export.

Les coordonnées sont contrôlées : nombres finis, dimensions, anneaux et trous, validité topologique selon le type, domaine du CRS et limites de taille. Un polygone ne se résume pas à la présence d’une liste de sommets. Un CRS de visualisation ne devient pas automatiquement le CRS de mesure des surfaces.

### 2.3 Exemple structurel

L’extrait JSON suivant illustre seulement l’organisation du contrat proposé ; les identifiants sont fictifs et ne donnent accès à aucune donnée. Les empreintes et décisions effectives doivent être obtenues par le producteur et le serveur autorisé.

```json
{
  "format": "geodata.reference-site/2",
  "referenceId": "exemple-reference-site",
  "scopes": [
    {
      "scopeId": "exemple-emprise",
      "role": "study-area",
      "geometryRef": {
        "datasetId": "exemple-jeu",
        "versionId": "exemple-version",
        "artifactId": "exemple-polygone"
      },
      "horizontalCrs": "OGC:CRS84",
      "axisOrder": "longitude-latitude"
    }
  ],
  "sourceRefs": [
    {
      "datasetId": "exemple-terrain",
      "versionId": "exemple-version-terrain",
      "artifactId": "exemple-artefact-terrain",
      "role": "terrain",
      "rightsDecisionRefs": ["exemple-decision-droits"]
    }
  ],
  "exclusions": [],
  "integrityRequired": true
}
```

Ce format ne contient pas le projet destinataire ni un résultat produit par Studio. Le destinataire et les usages demandés appartiennent à la requête de consommation ou de transfert authentifiée. L’étude Studio référence ensuite cette entrée et les résultats qui en découlent.

## 3. Transfert privé et autorité des droits

Le protocole proposé comporte cinq opérations : choisir les références ; demander un usage dans un espace destinataire ; vérifier l’identité, l’appartenance, la portée des droits et la politique de chaque source ; créer un lien d’entrée autorisé ; journaliser la décision et les références effectivement utilisées.

L’ACL contrôle qui peut consulter ou agir dans l’étude. La licence et les décisions d’usage contrôlent ce qui peut être fait avec la source. Ces deux vérifications sont nécessaires : être administrateur d’une étude n’accorde pas un droit d’export que la source refuse.

Une autorisation est évaluée pour une opération précise : consulter, calculer, enregistrer un résultat dérivé, partager, télécharger ou exporter. Les droits historiques attachés à un résultat expliquent les conditions de sa création ; l’usage courant reste autorisé par le serveur au moment de l’accès.

Les résultats dérivés ont leur propre politique calculée à partir des sources et des transformations effectuées. Ils ne deviennent pas publics parce qu’ils sont agrégés. Une éventuelle exception autorisant un agrégat exige une règle explicite et une preuve de la transformation admissible.

La révocation doit bloquer les nouveaux accès et exports concernés, invalider les entrées de cache de droits et empêcher un travail en cours de publier un résultat sous une autorisation devenue invalide. Les liens ou signatures temporaires doivent avoir une portée et une durée bornées. Un téléchargement déjà remis à un destinataire ne peut pas être rappelé techniquement par une révocation ultérieure ; le produit ne doit pas promettre cette capacité.

## 4. Registre des contrats transversaux proposés

| Contrat | Propriétaire fonctionnel | Objet |
|---|---|---|
| `geodata.reference-site/1` | GeoData | Format existant maintenu |
| `geodata.reference-site/2` | GeoData | Références spatiales enrichies et versionnées |
| `fadi.site-context/1` | Contrat commun de domaine | DTO stable de parcelle, périmètre, observations, repères et transformations |
| `fadi.private-transfer/1` | Service d’autorisation et d’échange | Demande authentifiée de consommation ou de transfert, destinataire et usages |
| `studio.study-definition/1` | Module producteur 05 ou 06 | Question, entrées, scénarios, méthode, hypothèses et paramètres |
| `studio.analysis-result/1` | Module producteur ; calcul via Compute Engine | Résultat versionné, valeurs ou géométries, unités, provenance, qualité et limites |
| `studio.representation/1` | Module ou service de représentation | Référence au résultat, caméra, style, légende et état de présentation |
| `studio.parcours-handoff/1` | Studio pour la livraison ; Parcours pour la réception | Manifeste d’un résultat validé, usage, révision, preuves et conditions d’accès |

Ces noms constituent un registre de conception. L’implémentation devra les rapprocher des contrats existants pour éviter des enveloppes redondantes. Un contrat ne commande pas automatiquement un nouveau service, une nouvelle base ou un nouveau moteur.

## 5. Séparer définition, résultat et représentation

La **définition** est une révision de la question étudiée : périmètres, versions de sources, scénario, méthodes et paramètres. Un site ou périmètre est nécessaire pour une analyse spatiale ; il reste facultatif dans une étude économique dont la méthode ne l’exige pas.

Le **résultat** référence exactement la définition et les entrées exécutées. Il porte valeurs, unités, géométries dérivées, méthode, qualité, incertitudes et limites. Une ancienne exécution conserve son identité même lorsqu’elle n’est plus le résultat courant.

La **représentation** référence le résultat. Une couleur, une caméra, une légende ou l’écartement visuel d’un éclaté modifie cet objet. Elle ne modifie ni le terrain ni les quantités ni les résultats physiques. Changer la définition d’un indicateur, le périmètre ou le modèle de calcul constitue en revanche une modification analytique.

Le gel concerne la révision publiée et son manifeste. Une étude de travail peut continuer par création de nouvelles révisions. L’approbation d’une révision antérieure n’est jamais transférée automatiquement à la nouvelle.

### Statuts indépendants

| Dimension | États possibles |
|---|---|
| Définition et admissibilité | Brouillon, prête, entrées insuffisantes |
| Exécution | Non lancée, en file, en cours, terminée, échouée, annulée |
| Couverture | Complète pour le périmètre annoncé, partielle |
| Actualité scientifique | Conforme aux entrées retenues, à recalculer |
| Contrôle métier | Non examiné, en revue, accepté, refusé |
| Diffusion | Non publié, publié, retiré, remplacé |
| Disponibilité et droits | Accessible, accès limité, inaccessible, source indisponible |

Une révocation ne rend pas nécessairement un calcul mathématiquement périmé ; elle peut en rendre l’accès interdit. Une nouvelle version de source disponible ne remplace pas la version retenue : elle propose une actualisation. L’adoption de cette version change les dépendances et peut rendre le résultat à recalculer.

## 6. Calcul, cache et exécutions concurrentes

La clé de calcul durable doit inclure le contrat, la méthode et sa version, les empreintes des versions d’entrée, le scénario, les paramètres scientifiques, les unités, les CRS et transformations, ainsi que les options de précision et de résolution. Une géométrie dépendante du contexte doit porter les empreintes de ce contexte.

Les ensembles peuvent être triés pour canonicalisation ; les séquences dont l’ordre a un sens restent ordonnées. Les nombres ne doivent pas être arrondis arbitrairement pour produire une collision artificielle. Les réglages d’affichage relèvent d’une autre clé de représentation.

Le cache de résultat est cloisonné par espace de sécurité lorsque les données le nécessitent. Même si le résultat existe déjà, les droits sont réévalués avant restitution. Un cache partagé ne peut contenir que des artefacts explicitement admissibles à cette portée. Une référence opaque ou une empreinte ne constitue pas un secret d’accès.

Chaque tâche possède un identifiant, une révision attendue de définition, une empreinte d’entrée et un identifiant de tentative active. Le résultat ne devient courant que si ces éléments correspondent encore, au moyen d’une écriture conditionnelle côté serveur. Une tâche ancienne terminée après une nouvelle reste historique ou est écartée. L’annulation physique est souhaitable, mais l’interdiction d’engager un résultat devenu obsolète reste obligatoire même si le calcul ne peut pas être interrompu.

La file, le planificateur et les travailleurs existants du Compute Engine doivent être réutilisés. GDE prépare des diagrammes depuis des résultats et capacités communs ; il ne crée pas un second système de travaux asynchrones.

## 7. Solaire et champs environnementaux : précisions de l’audit

### Solaire

[etude-solaire.ts][S4] contient réellement `heuresEtude()`, `planEtudeSolaire()`, `diagrammeSolaire3D()`, `segmentsDiagramme()` et `poserDiagrammeSolaire()`. Le dernier écrit dans le modèle Planche : il reste un adaptateur métier. Les fonctions géométriques peuvent être extraites dans un contrat pur ou réutilisées au travers d’un adaptateur stable.

Le fichier importe `positionSoleil()` de [soleil-l5.ts][S5], qui décrit un algorithme de référence NOAA, avec distinction entre heure légale et heure solaire. Il contient aussi des fonctions de masques et de courses solaires, dont `silhouetteMasques()`, `estMasque()` et `courseSolaire()`. Il serait donc inexact de décrire toute l’étude solaire actuelle comme un simple calcul de déclinaison ou d’affirmer qu’aucun traitement de masque n’existe. La présence de ces fonctions ne constitue pas une validation indépendante de leur précision.

La cible doit séparer trajectoire astronomique, visibilité géométrique du soleil, durée potentielle d’exposition sur des récepteurs et rayonnement énergétique. Ce dernier nécessite des données et méthodes supplémentaires. Une ombre rendue à l’écran ne prouve pas une durée d’ensoleillement réelle observée ni un bilan thermique.

Les entrées reproductibles comprennent date, heure, fuseau et règle de décalage pertinente, nord, localisation, révision des obstacles, récepteurs, pas temporel, tolérance et méthode. Une géométrie issue du scénario A ne peut être évaluée avec les masques silencieusement hérités de B.

### Champs environnementaux

[champs-recit.ts][S6] déduit déjà E0–E3 à partir de la nature et d’une preuve complète : E0 illustratif, E1 indicatif pour estimated/derived, E2 modélisé, E3 observé ou officiel. Le rendu n’augmente pas cette qualification. E0 n’autorise ni valeur, ni légende chiffrée, ni animation ; E1 autorise valeurs et légende ; E2/E3 autorisent également l’animation. [champs-ops.ts][S7] reprend cette politique dans le client.

Cette règle doit rester distincte de l’aptitude à un usage. L’échelle, la méthode, la résolution spatiale et temporelle, l’incertitude et la couverture complètent le niveau existant. Une source observée n’acquiert pas automatiquement une résolution permettant de décrire les effets entre bâtiments.

[analytique-environnement.ts][S8] vérifie la **forme** de la preuve et indique que les décisions de droits doivent être vérifiées côté serveur. Il interdit l’extrapolation et la substitution des valeurs absentes par zéro dans ses primitives. Ces propriétés doivent rester visibles dans les adaptateurs Studio.

## 8. Remise Studio → Parcours

Le contrat de remise référence une révision publiée et validée pour un usage précis. Il comprend : module et étude producteurs, scénario, identifiant et empreinte du manifeste, références des résultats et pièces, date, preuve de contrôle, périmètre de validité, avertissements, conditions d’accès et étape Parcours destinataire choisie.

Parcours vérifie l’existence et l’intégrité des références, l’autorisation de consultation et l’acceptabilité de la pièce pour l’usage attendu. Il conserve une référence et une décision de rattachement. Il ne relance pas les calculs Studio pour reconstruire un résultat différent.

Une nouvelle livraison propose une mise à jour au responsable. La précédente demeure identifiable dans l’historique selon les règles de conservation applicables. Un accès révoqué bloque la restitution des contenus concernés, sans réécrire silencieusement la preuve de ce qui avait été accepté. Les 21 étapes V5 conservent leurs numéros et libellés.

## 9. Critères de validation des contrats

| ID proposé | Essai | Résultat attendu |
|---|---|---|
| CTR-01 | Consommer une référence `/1` après introduction de `/2` | Fonctionnement antérieur conservé ; original inchangé |
| CTR-02 | Convertir une référence polygonale `/2` vers `/1` | Refus ou rapport explicite des limites ; aucune perte silencieuse |
| CTR-03 | Fournir un CRS inconnu ou une géométrie invalide | Opération concernée bloquée, motif compréhensible |
| CTR-04 | Présenter une empreinte valide avec des droits insuffisants | Accès refusé ; intégrité et autorisation distinguées |
| CTR-05 | Consommer un import privé dans le même espace puis tenter un partage | Usages évalués séparément ; partage refusé si non autorisé |
| CTR-06 | Révoquer un droit après calcul, avant téléchargement | Contrôle courant bloque la restitution concernée, cache inclus |
| CTR-07 | Terminer un calcul ancien après le calcul courant | Aucun remplacement du résultat actif |
| CTR-08 | Changer caméra, couleurs ou éclaté | Aucun recalcul scientifique ; représentation révisée |
| CTR-09 | Adopter une nouvelle emprise ou source | Résultats dépendants marqués à recalculer ; historique conservé |
| CTR-10 | Publier puis modifier la définition | Publication conservée ; nouvelle révision et nouveau contrôle |
| CTR-11 | Afficher une source E3 inadaptée à l’échelle demandée | Qualification existante conservée ; insuffisance d’usage explicitée |
| CTR-12 | Lire un champ hors couverture ou sans donnée | Absence explicite ; aucune extrapolation ou valeur zéro fabriquée |
| CTR-13 | Recevoir une pièce dans Parcours | Référence validée et autorisée ; aucun recalcul Studio |
| CTR-14 | Rouvrir une étude économique sans site | Acceptation si sa méthode ne demande aucune entrée spatiale |
| CTR-15 | Demander un résultat en cache depuis un autre espace | Aucun accès transversal non autorisé |

## Sources vérifiées

- [S1 — Référence de site actuelle][S1]
- [S2 — Droits par usage][S2]
- [S3 — Modèle de site du domaine][S3]
- [S4 — Étude solaire et adaptateur Planche][S4]
- [S5 — Position solaire, courses et masques][S5]
- [S6 — Qualifications E0–E3 et récits][S6]
- [S7 — Politique de représentation des champs][S7]
- [S8 — Preuves analytiques et échantillonnage][S8]

[S1]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/reference-site.ts
[S2]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/droits.ts
[S3]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/domain-model/src/site.ts
[S4]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/sandbox-planche-model/src/etude-solaire.ts
[S5]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/sandbox-planche-model/src/soleil-l5.ts
[S6]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/champs-recit.ts
[S7]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/apps/web/src/modules/geodata/champs-ops.ts
[S8]: https://github.com/RachEma-ux/Fadi/blob/a4353c4026164675ae3a827faa70233b55167b15/packages/geodata-model/src/analytique-environnement.ts
