# Position du terrain et membres d'un projet

Qui lit la position d'un terrain, et ce que lisent les autres membres.

## Règles

- **La position suit le droit d'export.** Le propriétaire, un éditeur et un lecteur à qui l'export est accordé la lisent.
  Un lecteur sans export et l'accès support ne la lisent pas. Un nouveau lecteur est sans export.
- **Un lecteur invité avant la règle d'export garde son droit.** Collaboration, Membres montre au propriétaire « Qui voit la
  position du terrain aujourd'hui ».
- **Ce qui est retiré** : coordonnées cadastrales et géographiques, altimétrie, numéro de parcelle, commune, source et
  observations du site, position jointe à un message. Le nom d'un fichier géographique (KML, KMZ, GeoJSON, DXF, SHP, GPX, IFC)
  devient son type et sa date. Un nom qui contient des coordonnées devient « Nom non montré », comme tout nom de zone
  d'étude, dont la surface reste lue.
- **Ce qui reste** : la forme du terrain, ses côtés et ses surfaces, en repère local ; le projet, les plans et les études.
- **Une propriété libre est refusée par défaut.** Son nom est saisi, ou lu dans un fichier CSV ou IFC : il peut être
  quelconque. Sans l'export, sa valeur devient « masqué : droit d’export requis », de même dans le modèle, ses niveaux, ses
  versions, son journal et Studio. Passent un oui ou un non, et les propriétés que l'application connaît, nommées dans
  `apps/api/src/lib/position-proprietes.ts` ; une propriété nouvelle de l'application s'y ajoute.
- **Le serveur retire, l'écran l'écrit.** Chaque écran concerné dit « Position non montrée par le propriétaire ».
- **Refus par défaut.** Un compte sans export ne reçoit que les réponses et les champs déclarés dans
  `apps/api/src/lib/position-formes.ts`. Un champ non déclaré est retiré ; une route ou un format non déclarés sont refusés
  (403 `position_masquee`), avec leur motif. Le propriétaire et les comptes qui ont l'export ne passent par aucun filtre.
- **D'un projet à l'autre** : reprendre un modèle, fusionner ou mettre à jour une variante, dupliquer un projet ou le
  référencer demande le droit d'export sur chaque projet lu. Sans lui, l'opération est refusée avec son motif.
- **Hors du projet aussi** : historique, notifications, messages, revues externes, courriels d'invitation, études de Studio 05
  et 06. Le code et le nom d'un projet y suivent la même règle, ensemble : `identiteDeProjet` est le seul chemin.
- **Écrire sans lire la position** : le Concepteur d'une seule étude ou variante peut renvoyer un objet dont un nom lui est
  masqué. Le serveur compare avec ce qu'il lui a servi et garde la valeur rangée, même si l'export a été rendu pendant
  que son écran restait ouvert.
- **Mettre à jour une variante depuis une Planche** demande le droit d'export, à l'aperçu comme à l'application.
- **Export retiré** : le navigateur du membre oublie ses copies à sa prochaine lecture du projet, dans la minute si le projet
  est ouvert. Le propriétaire le lit au moment du retrait. Export rendu : les écrans ouverts relisent tout.

- **Lien de consultation d'une Planche** : ouvert sans compte, il n'envoie que le dessin et les rubriques cochées par son
  auteur. La position n'y est que si l'auteur a coché « Inclure la position du site », et si la Planche, enregistrée avec
  cet emplacement, est rattachée à un projet ou située sur le site d'un projet, avec le droit d'export sur chacun, et au
  moins un site déclaré à cet endroit. Un point de base sans système reconnu, ou des coordonnées écrites, la font refuser.
  Le lien garde la liste de ces projets : le droit y est relu à chaque ouverture, comme le site
  déclaré ; sans site ouvert à cet endroit, la position n'est plus servie, ni les objets du site : une seconde copie, composée
  sans eux à la création (`modele_sans_position`), la remplace aussitôt, et un lien qui ne l'a pas ne sert rien. Un projet reste en cause après le
  détachement de la Planche, ou après avoir partagé son site, pour elle et pour toute Planche du même compte au même lieu
  (`planches_projets_traces`, migration 0145), même supprimé par une autre personne ; le propre projet supprimé d'un
  compte ne lui retient rien. Tant qu'un compte a une telle Planche liée à un projet fermé pour lui, ses autres dessins ne
  montrent leur position que si rien n'y reprend ce lieu. Un lien antérieur n'a pas cette liste et ne montre pas la
  position. Limites : un compte qui connaît une position peut toujours la saisir lui-même ; les rattachements sont suivis
  depuis la migration 0145.

## Ce que porte chaque fichier

| Fichier | Propriétaire, éditeur, lecteur avec export | Lecteur sans export, support |
| --- | --- | --- |
| IFC, STEP, DXF, archive, rapports, fichiers des étapes | complet, position comprise | refusé |
| Photo jointe à une observation, une illustration ou une revue (JPEG, PNG) | telle que déposée | sans ses métadonnées ; un autre format est refusé |
| Export de Studio | tous les formats | SVG, HTML, CSV relus ; les autres refusés |
| Session de dessin à plusieurs | ouverte | refusée : elle porte le dessin entier de la personne qui l'ouvre |
| Présentation montrée aux membres | sans la position (voir `contenus-du-projet.md`) | lecteur : sans la position ; support : rien |
| Présentation ouverte par son lien, organisation de l'auteur | sans la position | sans la position |
| Présentation hors ligne | fichier de son auteur ; Fadi ne le partage avec aucun membre | rien |

## Ajouter une route ou un champ

`npm test --workspace=@fadi/api -- position-formes` nomme la route ou le champ qui manque, et la liste de
`position-formes.ts` où l'ajouter :

- une route : dans `routes` du fichier où elle est écrite, et dans `DOCUMENTS` si elle envoie autre chose que du JSON ;
- un champ : dans `champs` du même fichier, ou dans `RETIRES` s'il peut dire où est le terrain. En cas de doute, `RETIRES`.
  L'écran écrit alors « Non montrée ».

Une lecture d'un autre projet que celui de l'adresse, ou d'un nom de projet hors d'une route de projet : l'essai
`position-lectures` la nomme tant qu'elle n'exige pas l'export de sa source, ou ne dit pas pourquoi rien n'en sort.

Une route servie hors de `/projects/:projectId` qui touche à un projet : l'essai `position-hors-projet` la nomme tant
qu'elle n'exige pas l'export, ne contrôle pas sa réponse, ou ne dit pas pourquoi rien n'en sort. Une réponse contrôlée
nomme les champs couverts. Un code ou un nom de projet s'y lit en SQL sous `projet_code` et `projet_nom`, puis se sert par
`identiteDeProjet` : l'essai nomme toute autre lecture, et toute ligne lue qui partirait entière. Un aperçu et son application portent la même déclaration.

## Limites connues

- Une saisie écrite par la personne et pas encore envoyée reste sur son appareil.
- Un fichier déjà téléchargé ne peut pas être repris, ni une copie sur un appareil qui ne se reconnecte pas.
- Un lieu écrit en toutes lettres dans un texte libre (nom du projet, commentaire, note de plan) n'est pas reconnu : seuls
  les nombres d'une position (dans le système de la parcelle ou en degrés), un numéro de titre foncier et les noms de fichiers géographiques le sont.
- Une présentation ne déclare aucun lieu : deux nombres à virgule sans unité dans un même texte la font refuser, et son
  auteur écrit l'unité ou change le texte. Une Planche montrée est comparée au lieu du projet ; quand ce lieu n'est pas
  connu, la même règle s'applique.
- Une position très arrondie, écrite dans un texte libre, peut y rester. Certaines comparaisons confirment une valeur déjà
  connue, sans en donner une nouvelle.
- L'orientation du projet reste lue ; les empreintes d'une parcelle permettent d'en confirmer une déjà connue, pas de la
  trouver.
- Un dessin montré ne contient pas le terrain quand Fadi en connaît l'origine. Les ombres capturées n'y sont pas non plus. Un terrain éclaté dans une version plus
  ancienne, ou lu d'un fichier IFC qui ne le déclare pas comme un site, n'est plus qu'une géométrie ordinaire. Avant de
  rouvrir les invitations, `npm run contenus:controle -w apps/api` (serveur : `node apps/api/dist/contenus-montres-controle.js`)
  compte les Planches montrées qui ont une forme de relief, sans rien modifier ; leur auteur les relit.
- La forme exacte d'un terrain peut permettre à un expert de le retrouver sur un plan cadastral public.

Code : `apps/api/src/lib/position-projet.ts`, `apps/web/src/lib/project-cache-guard.ts`. Recette :
`apps/web/e2e/position-membres.mjs`, qui tire la liste des lectures du code du serveur.
