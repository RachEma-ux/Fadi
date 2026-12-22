# Importer la Planche dans Studio (cartes 01 à 04)

Demande du maître d'ouvrage du 22 décembre 2026 : les données de la carte 00 Planche s'importent dans les cartes 01 à 04 de Studio. Les quatre cartes lisent le même document de variante : une seule conversion les sert.

## IP-1b — Import

Conversion au serveur (`apps/api/src/lib/planche-vers-studio.ts`), par le propriétaire de la Planche seulement. Le bilan range chaque objet dans « Repris », « Converti » ou « Ne passe pas », avec son motif. Rien n'est inventé.

### Ce qui ne quitte jamais la Planche

- L'Emplacement, le point de base, le terrain, la limite, le voisinage, les gabarits et les surfaces libres.
- Tout objet qui porte une donnée absente de la liste blanche.
- Les objets venus d'un fichier IFC, sauf si leur origine est prouvée. L'import IFC enregistre la classe et les contenants lus dans le fichier (`donnees.ifc.origine`). L'objet passe si sa classe est un ouvrage connu et si tous ses contenants mènent à un bâtiment. Ni le nom ni une classe choisie à la main ne changent cette décision.
- `IfcSite`, `IfcGeographicElement`, les classes géotechniques et d'infrastructure, `IfcBuilding`, `IfcSpace`, `IfcCivilElement` et `IfcBuildingElementProxy` : ce dernier sert souvent à ranger le terrain.

### Volumes sans classe d'un dessin qui a contenu un site

Suivre l'origine objet par objet ne couvre pas toutes les commandes. Une règle générale la complète :

- Le dessin garde la mémoire d'avoir contenu un site (`aContenuSite`, clé `origine-objets` / `site-importe` des données du projet) : objet du site, objet IFC dont l'origine ne mène pas à un bâtiment, ancien import IFC. Elle se pose au seul point par où passe chaque changement du dessin (`suivreSiteHistorique`, appelé par `poserHistorique`). Elle survit à l'effacement, à l'annulation (seul et en session à plusieurs), à l'enregistrement, au fichier `.planche`, à la copie vers un autre dessin et à l'extraction en Planche liée.
- Dans un tel dessin, un volume que rien ne rattache à un ouvrage n'est pas copié d'office. Passent comme avant : murs, dalles, poteaux, baies, toitures, escaliers, garde-corps, rampes, menuiseries, sols et plinthes de la Planche, objets d'une classe d'ouvrage, objets IFC d'un bâtiment. « Objet générique » vaut sans classe ; le nom ne compte pas.
- L'interface montre « Copier aussi N volumes sans classe », décochée, avec leurs noms. Non cochés, ils sont comptés dans « Ne passe pas ».
- Un dessin sans site importé ne change pas.

### Limites connues

- Un terrain importé puis entièrement effacé avant cette version, sans import IFC, n'a laissé aucune mémoire.
- Un terrain venu d'un fichier de maillage (OBJ, STL, glTF) n'est pas reconnu comme un site : ces fichiers ne disent pas ce qu'ils contiennent.
- Une classe d'ouvrage donnée à la main à un volume tiré du terrain le fait passer : c'est la décision de la personne.
- Une forme dessinée puis groupée seule parmi les faces d'un terrain éclaté peut être comptée comme objet du site.

- Un import IFC fait avant le 22 décembre 2026 n'a pas d'origine enregistrée : ses objets restent dans la Planche, listés avec le conseil de réimporter le fichier IFC. Un groupe dessiné avant cet ancien import et sans trace d'IFC reste aussi, car rien ne le distingue d'un objet importé sans identifiant lisible ; les ouvrages de la Planche (murs, dalles, toitures, escaliers) et ce qui est dessiné ensuite passent.
- L'origine suit l'objet dans la Planche (`origine-objets.ts`) : un terrain importé ou posé depuis le site, éclaté, regroupé, coupé puis collé, ou rangé ailleurs, reste reconnu et ne passe pas. Un volume calculé à partir de lui (union, soustraction, intersection, scission, coque, écrêtage, composant remplacé) ne garde aucune origine : il relève de la règle suivante. Un mur importé d'un bâtiment, éclaté puis regroupé, passe. Seule une forme redessinée à la main ne porte aucune trace : elle est copiée, et l'interface le dit avant l'import. Une forme éclatée avant cette version, depuis un terrain posé par le site, n'en porte pas non plus.
- Un ouvrage trop lourd pour être enregistré retient la ligne « Source » avec lui : l'étude ne se dit pas importée tant qu'il manque.
- Enregistrement : les commandes partent en lots de 500 et de 240 000 octets au plus, sous les 256 Ko que l'API lit. Après un refus en cours d'envoi, « Enregistrer » reprend à la suite, sans doublon ; la ligne « Source » part en dernier. Une forme refusée par Studio reste dans la Planche et le bilan donne son nom.
- Vides de dalle : les vides qui se touchent par un côté sont réunis au volume exact. Une dalle de la Planche dont deux vides se touchent par un seul coin devient une forme. Une dalle dessinée à la main dans Studio avec deux vides en contact ponctuel garde un volume exact, mais son maillage n'est pas étanche au sens strict en ce point et son IFC garde deux vides en contact ponctuel (limite acceptée par le coordinateur le 22 décembre 2026).

### Preuves

`apps/api/src/lib/planche-vers-studio.test.ts` (objets fictifs, fichiers IFC lus par les deux vrais imports), `apps/api/src/routes/planches-studio-base-simulee.test.ts` (les deux routes, sans PostgreSQL), `apps/web/src/modules/sandbox/planche/site-importe.test.ts` (vrai moteur de solides, annulation), recette `apps/web/e2e/studio-import-planche.mjs`.
