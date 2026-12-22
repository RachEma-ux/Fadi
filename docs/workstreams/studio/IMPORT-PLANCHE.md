# Importer la Planche dans Studio (cartes 01 à 04)

Demande du maître d'ouvrage du 22 décembre 2026 : les données de la carte 00 Planche s'importent dans les cartes 01 à 04 de Studio. Les quatre cartes lisent le même document de variante : une seule conversion les sert.

## IP-1b — Import

Conversion au serveur (`apps/api/src/lib/planche-vers-studio.ts`), par le propriétaire de la Planche seulement. Le bilan range chaque objet dans « Repris », « Converti » ou « Ne passe pas », avec son motif. Rien n'est inventé.

### Ce qui ne quitte jamais la Planche

- L'Emplacement, le point de base, le terrain, la limite, le voisinage, les gabarits et les surfaces libres.
- Tout objet qui porte une donnée absente de la liste blanche.
- Les objets venus d'un fichier IFC, sauf si leur origine est prouvée. L'import IFC enregistre la classe et les contenants lus dans le fichier (`donnees.ifc.origine`). L'objet passe si sa classe est un ouvrage connu et si tous ses contenants mènent à un bâtiment. Ni le nom ni une classe choisie à la main ne changent cette décision.
- `IfcSite`, `IfcGeographicElement`, les classes géotechniques et d'infrastructure, `IfcBuilding`, `IfcSpace`, `IfcCivilElement` et `IfcBuildingElementProxy` : ce dernier sert souvent à ranger le terrain.

### Limites connues

- Un import IFC fait avant le 22 décembre 2026 n'a pas d'origine enregistrée : ses objets restent dans la Planche, listés avec le conseil de réimporter le fichier IFC. Un groupe dessiné avant cet ancien import et sans trace d'IFC reste aussi, car rien ne le distingue d'un objet importé sans identifiant lisible ; les ouvrages de la Planche (murs, dalles, toitures, escaliers) et ce qui est dessiné ensuite passent.
- L'origine suit l'objet dans la Planche (`origine-objets.ts`) : un terrain importé ou posé depuis le site, éclaté, regroupé, fusionné, coupé puis collé, ou rangé ailleurs, reste reconnu et ne passe pas. Un mur importé d'un bâtiment, éclaté puis regroupé, passe. Seule une forme redessinée à la main ne porte aucune trace : elle est copiée, et l'interface le dit avant l'import. Une forme éclatée avant cette version, depuis un terrain posé par le site, n'en porte pas non plus.
- Un ouvrage trop lourd pour être enregistré retient la ligne « Source » avec lui : l'étude ne se dit pas importée tant qu'il manque.
- Enregistrement : les commandes partent en lots de 500 et de 240 000 octets au plus, sous les 256 Ko que l'API lit. Après un refus en cours d'envoi, « Enregistrer » reprend à la suite, sans doublon ; la ligne « Source » part en dernier. Une forme refusée par Studio reste dans la Planche et le bilan donne son nom.
- Vides de dalle : les vides qui se touchent par un côté sont réunis au volume exact. Une dalle de la Planche dont deux vides se touchent par un seul coin devient une forme. Une dalle dessinée à la main dans Studio avec deux vides en contact ponctuel garde un volume exact, mais son maillage n'est pas étanche au sens strict en ce point et son IFC garde deux vides en contact ponctuel (limite acceptée par le coordinateur le 22 décembre 2026).

### Preuves

`apps/api/src/lib/planche-vers-studio.test.ts` (objets fictifs, fichiers IFC lus par les deux vrais imports), recette `apps/web/e2e/studio-import-planche.mjs`.
