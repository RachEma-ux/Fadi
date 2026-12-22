# Reprise ASP-L12

`AnalyseSites.tsx` lit la version liée par `comparaison-client.ts` à l’ouverture de Comparer et passe la lecture à `ComparerEtude.tsx`. L’écriture de l’étude n’envoie jamais la comparaison : le serveur conserve celle de la révision scellée.

À l’intégration, ce lot touche les mêmes fichiers qu’ASP-L11 : `messages.ts`, `AnalyseSites.tsx`, `PersistanceEtude.tsx`, `independance.test.ts` et `en.json`. Garder les deux ajouts.

Suite : la saisie des critères, des repères et des poids n’est pas conçue ; elle demande une maquette.

Missions : [serveur](../../../../analyses/missions/voie-d-asp-l12-contrat-serveur-mission.md) et [web](../../../../analyses/missions/voie-d-asp-l12-web-mission.md) · [État](STATUS.md)
