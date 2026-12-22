# Supprimer un projet

Le propriétaire peut supprimer un projet où personne d'autre n'a travaillé. Sinon le projet se clôt ou sa propriété se
transmet : le travail d'un autre membre n'est jamais effacé, son compte fût-il supprimé.

## Routes (`apps/api/src/routes/projects.ts`)

- `GET /projects/:projectId/suppression`, propriétaire seulement : `possible`, `blocages` (`code`, `message`, sans nom de
  membre), `effaces`, `gardes` et `membres` en nombres, `empreinte` de cette liste.
- `DELETE /projects/:projectId`, corps `{ code, empreinte }` : le contrôle est refait dans la transaction, sous verrous.
  409 si un blocage est apparu, si le code n'est pas celui du projet ou si la liste a changé.

| Blocage | Cause |
|---|---|
| `publications_diffusees` | une publication Studio est diffusée ou retirée |
| `revues_partagees` | un paquet de revue externe a été partagé |
| `transmission_approuvee` | une étude est transmise au Parcours |
| `autre_editeur` | un autre compte a, ou a eu, le droit de modifier le projet |
| `travail_signe` | une ligne porte la signature d'un autre compte |
| `controle_illisible` | la base contient une table ou une colonne de compte sans sort déclaré |

## Ce qui part, ce qui reste

Part : le contenu du projet et ses études rattachées, le lien de son site. Reste : Planches, cartes et présentations (seul le
lien est coupé), feuilles émises à une organisation, projets copiés, journal d'administration, qui reçoit `project.deleted`
avec des nombres seulement.

## Ajouter une table

Toute table qui suit un projet par une clé en cascade se déclare dans `apps/api/src/lib/projet-suppression-tables.ts` :
`auteurs`, `acteurs`, `cites` ou `raison`. `projet-suppression-tables.test.ts` nomme ce qui manque, sans base ; la suite
`projet-suppression.db3.test.ts` compare le registre à la base migrée.
