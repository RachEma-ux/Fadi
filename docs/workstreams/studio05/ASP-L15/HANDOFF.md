# ASP-L15 · Passation

Appliquer la migration 0119 après 0053. Depuis la racine :

- `node_modules/.bin/vitest run packages/domain-model/src/studio05-resultat.test.ts` (forme du résultat, empreinte canonique) ;
- `cd apps/api && ../../node_modules/.bin/vitest run src/routes/analyse-sites-resultats.test.ts` (routes, pilote SQL simulé) ;
- sur base attestée (DB-3) : `src/routes/geodata.test.ts`, cas « ASP-L15b », qui enregistre une mesure, la rejoue, la relit en légère et en forte, puis contrôle `zone_divergente` après révision de la zone et le refus SQL de modification.

Retour arrière : la migration n’ajoute que des tables ; l’ancien code ne les lit pas.
