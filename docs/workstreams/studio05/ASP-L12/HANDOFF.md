# Reprise ASP-L12

`AnalyseSites.tsx` lit la version liée par `comparaison-client.ts` à l’ouverture de Comparer et passe la lecture à `ComparerEtude.tsx`. L’écriture de l’étude n’envoie la comparaison que si les critères ont été modifiés ; sinon le serveur conserve celle de la révision scellée. La saisie est pure (`saisie-criteres.ts`), son affichage dans `CriteresEtPoids.tsx`.

À l’intégration, ce lot touche les mêmes fichiers qu’ASP-L11 : `messages.ts`, `AnalyseSites.tsx`, `PersistanceEtude.tsx`, `independance.test.ts` et `en.json`. Garder les deux ajouts.

Suite : définir les variantes et relier les critères aux résultats enregistrés (ASP-L15).

Missions : [serveur](../../../../analyses/missions/voie-d-asp-l12-contrat-serveur-mission.md) et [web](../../../../analyses/missions/voie-d-asp-l12-web-mission.md) · [État](STATUS.md)
