# Importer la Planche dans Studio (cartes 01 à 04)

Demande du maître d'ouvrage du 22 décembre 2026 : les données de la carte 00 Planche s'importent dans les cartes 01 à 04 de Studio. Les quatre cartes lisent le même document de variante : une seule conversion les sert.

## IP-1b — Import

Conversion au serveur (`apps/api/src/lib/planche-vers-studio.ts`), par le propriétaire de la Planche seulement. Le bilan range chaque objet dans « Repris », « Converti » ou « Ne passe pas », avec son motif. Rien n'est inventé.

### Ce qui ne quitte jamais la Planche

- L'Emplacement, le point de base, le terrain, la limite, le voisinage, les gabarits et les surfaces libres.
- Tout objet qui porte une donnée absente de la liste blanche.
- Les objets venus d'un fichier IFC, sauf si leur origine est prouvée. L'import IFC enregistre la classe et les contenants lus dans le fichier (`donnees.ifc.origine`). L'objet passe si sa classe est un ouvrage connu et si tous ses contenants mènent à un bâtiment. Ni le nom ni une classe choisie à la main ne changent cette décision. Chaque contenant n'est remonté qu'une fois ; une boucle, ou une suite de contenants de plus de 64 classes différentes, ne prouve rien.
- `IfcSite`, `IfcGeographicElement`, les classes géotechniques et d'infrastructure, `IfcBuilding`, `IfcSpace`, `IfcCivilElement` et `IfcBuildingElementProxy` : ce dernier sert souvent à ranger le terrain.

### Dessin qui a contenu un site : seul le bâtiment prouvé part d'office

Suivre l'origine objet par objet ne couvre pas toutes les commandes. Une règle générale la complète :

- Le dessin garde la mémoire d'avoir contenu un site (`aContenuSite`, clé `origine-objets` / `site-importe` des données du projet) : objet du site, objet IFC dont l'origine ne mène pas à un bâtiment, ancien import IFC. Elle se pose à chaque sortie qui change un dessin : l'historique de l'écran (`suivreSiteHistorique`, dans `poserHistorique`), l'annulation en session à plusieurs, la copie vers un autre dessin, l'extraction en Planche liée et la proposition d'agent, à l'écran comme au serveur (`simulerPropositionAgent`). `site-importe.test.ts` liste ces sorties et échoue si une nouvelle apparaît. La mémoire survit à l'effacement, à l'annulation, à l'enregistrement et au fichier `.planche`.
- Dans un tel dessin, une seule fonction décide à la sortie, pour tous les genres de commandes (`trier`, `GENRES_COMMANDES`). Part d'office ce qui est prouvé (`preuve-ouvrage.ts`) : une fiche d'ouvrage de la Planche (mur et ses baies, dalle, toiture et lucarnes, escalier, garde-corps, rampe, menuiserie, sol et plinthe) tant que l'objet a la forme que la Planche a construite, une classe d'ouvrage posée par la personne tant que les faces sont celles qu'elle a classées, ou la donnée de bâtiment lue dans le fichier IFC tant que les faces de l'objet sont celles que l'import a posées. L'origine reçue d'un voisin d'éclatement ou de groupe n'est pas une preuve ; le nom non plus. Un groupe a besoin de la preuve de chacun de ses objets. Un niveau part avec un ouvrage qui s'en sert.
- Tout le reste, volumes, locaux, scènes, niveaux inutilisés et tout genre futur, est compté et décoché : « Copier aussi N éléments sans classe » (« volumes » s'il n'y a que des volumes), avec leurs noms. Non cochés, ils sont comptés dans « Ne passe pas ». Un genre de commande non déclaré fait échouer un essai.
- Un dessin sans site importé ne change pas.

### Limites connues

- Un terrain importé puis entièrement effacé avant cette version, sans import IFC, n'a laissé aucune mémoire.
- Un onglet resté ouvert sur une version antérieure de Fadi peut effacer un terrain sans poser la mémoire : le serveur enregistre le dessin tel qu'il le reçoit.
- Un terrain venu d'un fichier de maillage (OBJ, STL, glTF) n'est pas reconnu comme un site : ces fichiers ne disent pas ce qu'ils contiennent.
- Une classe d'ouvrage donnée à la main à un volume tiré du terrain le fait passer : c'est la décision de la personne. De même pour une dalle dessinée sur le contour de la limite.
- La preuve est par objet et par faces : chaque objet contenu a la sienne. L'empreinte est la signature de la fiche, écrite à la pose et à chaque reconstruction, ou celle que la pose de la classe enregistre. Absente ou différente (ancienne classe sans empreinte, ouvrage retouché, face poussée, objet rangé dedans), elle ne bloque rien : l'objet passe dans « Copier aussi N éléments », compté et nommé. Peindre, verrouiller ou déplacer un ouvrage ne change pas sa forme ; un escalier sur tracé ou hélicoïdal dont les pièces ont été peintes une à une est toutefois à vérifier. Pour prouver de nouveau un objet classé, la personne retire sa classe puis la repose.
- Copier un mur, une dalle, une toiture avec ses lucarnes, un escalier, une rampe ou un garde-corps tracé (une fois, en réseau, par collage) copie aussi sa fiche, sous une identité neuve, à deux conditions : la copie est seulement déplacée ou tournée dans le plan, au même niveau, et la fiche dit vrai. Pour un mur, l'original est d'abord reconstruit à sa place, avec ses voisins, et ses faces comparées ; sa copie se raccorde ensuite aux murs qu'elle rencontre. Pour les autres ouvrages, c'est la copie reconstruite qui est comparée. Un ouvrage peint passe la même preuve et garde sa peinture. Au croisement de deux murs copiés ensemble, le mur qui passe est le même que dans l'original.
- Au moindre doute la copie reste une forme : redimensionnée, mise en miroir, montée d'un étage, mur ajusté à une toiture (la toiture, elle, garde sa fiche), garde-corps ou escalier lié à un autre objet, sol et plinthes d'une pièce, ouvrage dont le niveau ou le sol fini a changé depuis la pose. Dans un dessin qui a contenu un site, une telle forme compte « à vérifier ».
- Un ouvrage copié a sa propre géométrie. Si le dessin devait dépasser 7 Mo (une Planche s'enregistre jusqu'à 8 Mo), rien n'est copié : un avis s'ouvre sur la vue, avec le nombre de copies possibles, et seul « Copier les formes seules » pose des formes sans fiche. Repères mesurés sur P. 118 bis (3,3 Mo) : 500 murs pleins passent en 1 s, 100 murs à dix fenêtres en 2,6 s ; au-delà de 100 de ces derniers, l'avis paraît.
- L'empreinte est une somme sans signature : refaite à la main dans un fichier `.planche`, elle est acceptée. Pour un fichier reçu d'un tiers, la preuve vaut ce que vaut l'expéditeur.
- L'axe d'un mur ne se tire pas d'un corps plus épais ou plus haut que sa fiche : le mur passe alors en forme.
- Une forme dessinée puis groupée seule parmi les faces d'un terrain éclaté peut être comptée comme objet du site.
- Un import IFC fait avant le 22 décembre 2026 n'a pas d'origine enregistrée : ses objets restent dans la Planche, listés avec le conseil de réimporter le fichier IFC. Un groupe dessiné avant cet ancien import et sans trace d'IFC reste aussi, car rien ne le distingue d'un objet importé sans identifiant lisible ; les ouvrages de la Planche (murs, dalles, toitures, escaliers) et ce qui est dessiné ensuite passent.
- L'origine suit l'objet dans la Planche (`origine-objets.ts`) : un terrain importé ou posé depuis le site, éclaté, regroupé, coupé puis collé, ou rangé ailleurs, reste reconnu et ne passe pas. Un volume calculé à partir de lui (union, soustraction, intersection, scission, coque, écrêtage, composant remplacé) ne garde aucune origine : il relève de la règle suivante. Un mur importé d'un bâtiment, éclaté puis regroupé, passe dans un dessin sans site ; il est à vérifier dans les autres. Seule une forme redessinée à la main ne porte aucune trace : elle est copiée, et l'interface le dit avant l'import. Une forme éclatée avant cette version, depuis un terrain posé par le site, n'en porte pas non plus.
- Un ouvrage trop lourd pour être enregistré retient la ligne « Source » avec lui : l'étude ne se dit pas importée tant qu'il manque.
- Enregistrement : les commandes partent en lots de 500 et de 240 000 octets au plus, sous les 256 Ko que l'API lit. Après un refus en cours d'envoi, « Enregistrer » reprend à la suite, sans doublon ; la ligne « Source » part en dernier. Si la page a été fermée entre-temps, la variante signale « Import interrompu » à son propriétaire et « Terminer l’import » ajoute ce qui manque, sans doublon, puis pose la « Source ». Une forme refusée par Studio reste dans la Planche et le bilan donne son nom.
- Vides de dalle : les vides qui se touchent par un côté sont réunis au volume exact. Une dalle de la Planche dont deux vides se touchent par un seul coin devient une forme. Une dalle dessinée à la main dans Studio avec deux vides en contact ponctuel garde un volume exact, mais son maillage n'est pas étanche au sens strict en ce point et son IFC garde deux vides en contact ponctuel (limite acceptée par le coordinateur le 22 décembre 2026).

### Preuves

`apps/api/src/lib/planche-vers-studio.test.ts` (objets fictifs, fichiers IFC lus par les deux vrais imports), `apps/api/src/routes/planches-studio-base-simulee.test.ts` (les deux routes, sans PostgreSQL), `apps/web/src/modules/sandbox/planche/site-importe.test.ts` (vrai moteur de solides, annulation, liste des sorties), `packages/sandbox-planche-model/src/agents-propositions.test.ts` (proposition d'agent), recette `apps/web/e2e/studio-import-planche.mjs`.

## IP-2 — Mettre à jour depuis la Planche

Le bouton « Mettre à jour » de la ligne « Source » ne paraît que si la Planche enregistrée est plus récente que la copie, et pour son propriétaire seulement. La Planche n'est jamais modifiée ; la variante reçoit une nouvelle révision, que « Annuler la dernière fusion » retire.

### Règles

- Comparaison propriété par propriété entre trois états : la dernière copie de la Planche, la Planche d'aujourd'hui convertie, et la variante.
- Une propriété changée d'un seul côté suit ce côté. Changée des deux côtés, elle est « À trancher » ; Studio est gardé si l'utilisateur ne choisit rien. Sans désaccord, cette section n'apparaît pas.
- La copie de référence suivante est la Planche convertie ce jour-là, jamais le résultat de la fusion : un désaccord gardé ne revient pas tant que la Planche ne change pas.
- Éléments à vérifier d'un dessin qui a contenu un site importé (volumes sans classe, locaux, scènes, niveaux inutilisés) : ceux déjà copiés dans la variante restent suivis, avec le niveau dont ils se servent ; les autres restent dans la Planche, et l'aperçu les compte.
- Une Planche n'est inscrite qu'une fois dans les sources d'une variante : Studio refuse la seconde ligne. Une variante qui en porte déjà deux (ou qui en reçoit deux par une fusion de variantes) se répare par « Mettre à jour », proposé avec un message même sans version plus récente : la ligne redatée reste seule, aucun objet n'est retiré.
- Import interrompu : la copie de référence est la dernière avant la tête. Si des objets importés ont été supprimés puis importés de nouveau, elle recommence là, avec ce que la variante gardait de la précédente ; les objets supprimés avant cette reprise reviennent donc avec « Terminer l'import », et l'aperçu les annonce.
- Import interrompu d'un dessin qui a contenu un site importé : les éléments à vérifier qui manquent sont comptés et nommés dans « Copier aussi », case jamais cochée d'office, même si elle l'avait été à l'import, car l'histoire n'en garde pas la preuve.
- Ce qui est dessiné dans Studio, les exigences, commentaires, scènes, cotes et feuilles sont conservés.
- L'accord porte sur l'aperçu montré : si la variante ou la Planche a changé entre-temps, l'écriture est refusée et l'aperçu refait.

### Données

Aucune migration. La copie de référence est retrouvée dans l'historique (commandes de l'import) ou dans la révision de fusion (`fusion.copie`) ; elle ne sort pas de l'API.

### Limites

- Une variante dont l'historique ne contient plus l'import ne propose pas de mise à jour.
- Un objet que la règle d'origine IFC écarte désormais est retiré de la variante à la mise à jour s'il n'y a pas été modifié ; les révisions antérieures le gardent.

### Preuves

`packages/atelier-model/src/studio/mise-a-jour-planche.test.ts`, `apps/api/src/routes/studio-planche-maj.test.ts` (base simulée), `apps/web/src/modules/studio/import/maj-planche.test.ts`, étapes 7a à 7n de la recette.

## IP-4a — Ouvrages

Un volume fermé de la Planche qui n'est ni un mur, ni une dalle, ni un poteau, ni une baie, ni un escalier arrive dans Studio comme **« Ouvrage »** : volume exact, nom, classe IFC déclarée et type écrits à la source. C'est une surface de subdivision au niveau 0 qui porte la déclaration `ouvrage` (`packages/atelier-model/src/studio/objets-3d/ouvrages.ts`).

### Règles

- La classe n'est jamais proposée ni déduite du nom : sans classe à la source, « Classe non déclarée ».
- Le type écrit à la main reste un texte. Une « Réservation » ne perce pas les dalles ; elle n'est comptée comme vide que si la Planche la déclare ainsi.
- La règle d'origine IFC d'IP-1b s'applique aussi aux ouvrages.
- Escalier et rampe en pièces : une volée d'escalier (`IfcStairFlight`), une volée de rampe (`IfcRampFlight`) et un palier (`IfcSlab`, type prédéfini `LANDING`) gardent leur classe de la Planche. Un palier n'est jamais compté avec les dalles : il a son propre total, et ressort en IFC comme palier. La classe vient de la déclaration dans la Planche, jamais du nom.
- Quantités : les ouvrages sont comptés à part, jamais dans les totaux des murs, dalles et poteaux. Un total par classe ; aucun total pour « Objet générique », détaillé par type déclaré. Un volume que la source dit « estimé » garde la mention, jusque dans le total de sa classe.
- Superpositions entre ouvrages (`superpositions.ts`) : volume commun calculé sur les faces, signalé à partir de 0,001 m³ et de 1 % du plus petit volume. Au-delà du plafond de calcul (1 000 000 de couples de faces par paire, 5 000 000 en tout), la paire est « Non évalué », jamais « aucune superposition ». Rien n'est corrigé ni déduit.

### Limites

- Les superpositions entre un ouvrage et un mur, une dalle ou un poteau ne sont pas cherchées.
- Un volume ouvert ou retourné n'est pas un ouvrage : il reste une forme, sans volume compté.

### Preuves

`packages/atelier-model/src/studio/ouvrages.test.ts`, `apps/api/src/lib/planche-vers-studio.test.ts`, `apps/web/src/modules/studio/quantites/csv-quantites.test.ts`, étapes 3b, 3c et 8a à 8c de la recette.

## IP-4b — Locaux et classe lue dans l'IFC

Un local de la Planche arrive dans Studio comme **local** : contour et vides, numéro, nom, usage, niveau, hauteur. C'est une polyligne fermée non extrudée qui porte la déclaration `local` ; la Planche n'est pas modifiée.

### Règles

- La surface est calculée par Studio sur le contour, vides déduits. Celle de la Planche est gardée à côté ; un écart se dit, il n'est jamais corrigé.
- La hauteur est « saisie » ou « mesurée » dans la Planche. Absente, elle est « Non évalué » et comptée dans le bilan de l'import. Un usage absent est « Non déclaré ».
- Les locaux sont comptés à part, dans une section pliée des quantités, avec un total par niveau. Ils ne s'ajoutent jamais aux murs, dalles, poteaux ni ouvrages.
- Dans le plan, seuls le contour et le nom se cliquent. Le nom garde 11 px à l'écran : numéro, nom et surface s'ils tiennent dans la pièce, sinon le numéro, sinon rien. Il revient en zoomant. Quand le plan montre des locaux de plusieurs étages, il n'écrit aucun nom et propose de choisir un étage.
- Un local se modifie dans la Planche, puis par « Mettre à jour », champ par champ.
- SVG et DXF portent le contour, les vides et le nom du local.
- Classe d'un ouvrage lue dans un fichier IFC : dite « lue dans l'IFC ». Une classe posée à la main l'emporte. Jamais déduite du nom.
- Dans un dessin qui a contenu un site importé, les locaux restent à vérifier : comptés, décochés.

### Limites

- Le DXF et le SVG écrivent le nom à une taille fixe du dessin (0,25 m au plus), réduite à la largeur de la pièce.
- Décaler le contour d'un local (commande Décaler) crée un contour libre, compté dans la surface de son calque comme tout tracé.
- Avec le rendu accéléré, le plan écrit le nom à la taille des exports.

### Preuves

`packages/atelier-model/src/studio/locaux.test.ts`, `apps/api/src/lib/planche-vers-studio.test.ts`, `apps/web/src/modules/studio/locaux/locaux-ui.test.ts`, étapes 9a à 9j de la recette.

## Import IFC complet : un ouvrage par objet

La Planche range un fichier IFC importé en entier dans un seul groupe (fichier, étage, classe). Studio lit les objets à l'intérieur, chacun avec son nom, sa place et sa classe. Personne n'a à dégrouper, et la Planche n'est pas modifiée.

### Règles

- Seul un groupe de rangement s'ouvre : visible, sans surface ni trait à lui, sans donnée IFC, et qui contient au moins un objet IFC.
- L'ouverture vient après le retrait du site : elle ne fait passer aucun objet que la règle d'origine écarte.
- L'objet hérite de la matière, de la balise et du niveau de ses groupes quand il n'en a pas.
- Son identifiant est le chemin de ses groupes : « Mettre à jour » retrouve le même ouvrage.
- Le nom d'un étage lu dans l'IFC, sans cote dans la Planche, ne crée pas de niveau. Le bilan le compte dans « Converti » : ses objets arrivent, sans niveau.
- Au-delà de ce qu'une étude porte (20 000 objets), le reste du dessin passe et l'import reste groupé ; le bilan le dit. Un dessin fait de ce seul import est refusé pour sa taille.

### Limites

- Un trait tracé à la main dans un groupe d'import écarte le groupe entier (règle d'IP-1b, inchangée) ; il est compté.
- Une étude importée avant ce lot garde l'ancien volume unique jusqu'à « Mettre à jour », proposé quand la Planche change : il est alors remplacé par ses objets. S'il a été modifié dans Studio, il reste à côté d'eux et la mise à jour le montre comme désaccord.

### Preuves

`apps/api/src/lib/planche-vers-studio.test.ts`, étapes 10a à 10d de la recette.

## Vantaux et sens d'ouverture

Une porte, une porte-fenêtre ou une fenêtre de la Planche arrive avec ses vantaux : un ou deux, la charnière d'un vantail seul (bord de début ou de fin, dans le sens de l'axe du mur) et le côté vers lequel ils s'ouvrent. Le modèle les porte dans `swing`, facultatif (`packages/atelier-model/src/studio/architecture/types.ts`).

### Règles

- Le plan montre le vantail ouvert à angle droit et l'arc de son bout, au même endroit que la Planche (essai qui compare les deux tracés). Une ouverture libre n'a pas de vantail.
- Sans déclaration, rien n'est dessiné, écrit ni supposé : les études déjà faites ne changent pas.
- La fiche de l'ouverture les déclare, les change ou les retire. Une saisie incomplète est refusée. « Inverser la charnière » et « Inverser le côté » agissent en un geste, annulable ; une flèche sur l'ouverture choisie montre le sens de l'axe.
- Une symétrie échange le côté ; une rotation, un déplacement ou une copie le garde.
- SVG, DXF et feuille dessinent les vantaux. L'IFC les écrit dans `Fadi_StudioOpening` et, pour une porte, dans `OperationType` ; un fichier de Studio relu les rend à l'identique.
- « Mettre à jour » les ajoute à une étude importée avant ce lot, quand la Planche change.

### Limites

- La vue 3D garde un vide : aucun vantail n'y est dessiné.
- `OperationType` d'un IFC d'un autre logiciel n'est pas lu. Pour une fenêtre, les vantaux ne sont que dans le jeu de propriétés.
- Le repère d'une baie (« P1 ») ne passe pas ; il est compté.

### Preuves

`packages/atelier-model/src/studio/vantaux.test.ts`, `apps/api/src/lib/planche-vers-studio.test.ts`, étapes 11a à 11e de la recette.

Étude importée avant les vantaux, puis « Mettre à jour » : la porte prend ceux de la Planche si son mur est intact. Si le
mur a été déplacé ou retourné dans Studio, la mise à jour demande de vérifier le côté et laisse la porte « Non déclarés »
tant que rien n'est choisi. Limite : une symétrie d'un mur centré sur son propre axe ne change ni son axe ni sa
justification ; elle ne se voit pas.

## Sens de lecture du plan

Le plan 2D de Studio se lit comme la Planche, la 3D et les exports : y du document monte à l'écran. La bascule se fait au
rendu, à un seul endroit (`REPERE_DOCUMENT`, `planche2d/geometrie-2d.ts`) ; tout ce qui convertit un point de l'écran passe
par `matriceDocument` ou `ecranVersPlanche`, tout texte tracé passe par `aLEndroit`. Aucune donnée ne change : la révision,
le SVG, le DXF, l'IFC et le PDF sont identiques avant et après. Essai : `planche2d/orientation.test.ts`.

## Grande Planche : calcul à part

La conversion et la comparaison de « Mettre à jour » (`lib/planche-calculs.ts`) tournent sur place jusqu'à 64 000
caractères, puis dans un processus à part, avec la file et les bornes des fichiers IFC et STEP (`lib/lecture-a-part.ts`) :
les autres comptes n'attendent pas. Un compte ne tient qu'une place, fichier ou Planche ; ses demandes se suivent, trois au
plus, et une demande abandonnée libère la sienne aussitôt. Au-delà de 30 s ou de la mémoire admise, la
Planche est dite trop grande ; si trop de fichiers attendent, l'écran propose de réessayer. La mise à jour se compare
avant la transaction, sur la révision acceptée ; sous le verrou, une révision remplacée est refusée comme avant.

Mesuré sur un poste de développement : 5 000 volumes distincts en 2,9 s ; 10 000 et 19 000 volumes répétés en 4,5 et 10 s ; pendant ce
temps, la plus longue attente d'une autre demande est de 63 ms. Restent dans le serveur principal : l'écriture d'une
révision et la relecture du document, communes à toute étude Studio.

## IP-3 — « Envoyer vers Studio »

Deux entrées, deux liens d'adresse ; ni la Planche ni « Contenus du projet » n'importent de code de Studio.

- « Contenus du projet » : `/studio/projets/<projet>?importer=<planche>`. Le projet est connu, la boîte d'import s'ouvre sur
  cette Planche. Montré à son propriétaire seulement, s'il peut écrire dans le projet et que le contenu y est rattaché.
- Menu Fichier de la Planche : `/studio?importer=<planche>`. L'accueil nomme la Planche et fait choisir le projet.

### Règles

- La Planche enregistre d'abord son dessin et attend le compte (`aJour`, `synchro-serveur.ts`). S'il n'y est pas (hors ligne,
  conflit, refus), l'entrée le dit et Studio ne s'ouvre pas : il lirait une version ancienne.
- `importer` est le seul paramètre de son adresse. Une Planche absente du compte est dite ; aucune autre n'est prise à sa place.
- Rien n'entre dans Studio avant le bouton de la boîte. Le droit reste jugé par le serveur, comme pour IP-1b.

### Limites

- Pour une variante existante, voir IP-3b.
- L'entrée du menu n'a pas de raccourci, comme les autres entrées de Fichier.

### Preuves

`routes-studio.test.ts`, `projet-contenus/textes.test.ts`, `synchro-serveur.test.ts`, étapes 12a à 12h de la recette.

## IP-3b — La Planche est déjà dans le projet

Quand une étude du projet contient déjà la Planche envoyée, l'écran le dit avant de proposer une nouvelle étude.

- « Déjà dans ce projet » : les cinq copies les plus récentes, puis « Voir les autres ». Chacune est « À jour » (Ouvrir),
  « La Planche a changé depuis » (Mettre à jour) ou « Import interrompu » (Terminer l'import). La boîte d'import ne s'ouvre
  d'elle-même que si le serveur vient de répondre qu'il n'y a aucune copie.
- « Mettre à jour » ouvre la variante sur la comparaison d'IP-2 (`?maj=<planche>`, retiré de l'adresse une fois lu).
- « Enregistrer dans » : cette variante (par défaut) ou une nouvelle variante, dont le nom proposé se change.

### Règles

- `GET /studio/api/planches/:id/copies?projectId=` : la base extrait le seul champ des sources ; aucun document n'est relu. La
  réponse porte des noms et des dates, aucune géométrie ni position. Seules les variantes modifiables par le compte y sont.
- Nouvelle variante : la comparaison est refaite sur la révision montrée ; si la Planche ou la variante a changé, rien n'est
  écrit et l'écart est refait. La tête de l'origine est revérifiée sous verrou (`siTete`). Une demande rejouée ne crée pas de
  doublon ; une coupure entre la dérivation et l'écriture se termine à la même demande.
- La nouvelle variante reprend le dessin, les scènes et les cotes. Les exigences valent pour l'étude ; commentaires et feuilles
  restent dans la variante d'origine.

### Limites

- Une copie indépendante a de nouvelles identités : elle ne suit plus la Planche. La liste le dit et ne propose que « Ouvrir ».
- Une copie retirée de la liste « Source » n'est plus reconnue. Les études archivées ne sont pas proposées.
- Mesure locale : 39 à 51 ms pour 21 variantes de P. 118 bis, 108 à 130 ms pour 41 dont 21 copies, 232 à 300 ms pour 81 dont une lignée de 40 (budget : 300 ms, atteint à cette taille).

### Preuves

`studio-planche-maj.test.ts` (API), `maj-planche.test.ts`, `routes-studio.test.ts`, étapes 13a à 13m de la recette.

## Altitudes réelles

Un dessin dont ni les objets ni un niveau n'approchent du ±0,00 à moins de 20 m (borne technique, `ALTITUDE_LOCALE_MAX`) est peut-être
posé à ses altitudes réelles, que les membres du projet liraient dans Studio. L'import le dit avant le bouton, sans refuser ni corriger.

## Angles des murs — bouts coupés en biais

La Planche coupe en biais deux murs qui se rejoignent ; Studio les finissait droit, avec un creux au coin extérieur et une
superposition au coin intérieur.

- `StudioWall.bouts` (`debut`, `fin`) : pente de la coupe, avance le long de l'axe par mètre vers la gauche, autour du milieu de
  l'épaisseur. Absent : bouts droits ; aucun document antérieur ne change. Plan, 3D, IFC, DXF et métré en découlent.
- L'import lit la coupe sur les deux faces du mur construit par la Planche ; il ne recalcule aucun raccord.
- Mesure : longueur entre les milieux des deux bouts × épaisseur × hauteur. La matière du coin est comptée une fois, répartie
  entre les deux murs. C'est la règle de la surface des murs dans le métré de la Planche.
- Bilan : « Repris » si le corps est identique ; un bout en pointe reste « Converti », avec son écart de volume. Un raccord que la
  Planche signale sans le résoudre (nœud sans murs alignés, couches incompatibles) est repris tel quel et compté à l'annonce.
- Angle trop aigu (limite d'onglet de Studio, 4 fois l'épaisseur, sous 29° à épaisseurs égales), ou baie au ras de la coupe : le
  mur reste un mur à bout droit, avec ses baies et son volume, dit « Converti ». Une copie ancienne n'est pas proposée pour cela.
- Mise à jour : si une baie posée ou déplacée dans Studio touche l'angle (ou si le mur y a été épaissi), ce bout reste comme dans
  Studio ; le reste de la mise à jour passe. L'aperçu nomme ces murs, section « Angles gardés comme dans Studio » (`boutsGardes`).
- Une baie qui touche la coupe est refusée. Modifier le tracé à un bout rend ce bout droit ; changer la référence, les deux.
- Mise à jour d'une copie ancienne (`planche-studio/1`) : section « Angles des murs mieux dessinés », volumes avant et après. Un
  mur dont le tracé a changé dans Studio se tranche : tracé, référence et coupes se prennent ensemble.
- Planche inchangée depuis la copie : la même mise à jour est proposée si un angle de la copie y gagne (`studioAnglesPerfectibles`,
  lu sur la copie seule) ; « Déjà dans ce projet » dit « Angles des murs à mieux dessiner ». Rien ne s'écrit sans l'accord, et
  « Annuler la dernière fusion » rend la copie d'avant.
- Un mur modifié dans Studio garde ses modifications. Si son tracé a changé, il garde aussi ses bouts, même quand le mur voisin
  reçoit sa coupe ; l'écran le montre avant l'accord.
- IFC : le jeu `Fadi_StudioWall` porte `CutStart` et `CutEnd` ; un corps à deux faces parallèles est relu en mur, d'un autre
  logiciel aussi. Une coupe déclarée qui n'est pas celle du corps est refusée.

### Limites

- Deux murs dessinés dans Studio finissent toujours droit. Un mur à plusieurs segments n'est pas relu en mur depuis un IFC, comme avant.

### Preuves

`bouts-murs.test.ts`, `planche-vers-studio.test.ts`, `mise-a-jour-planche.test.ts`, `maj-planche.test.ts` ; recette `studio-import-planche.mjs`,
étapes 14a à 14i.
