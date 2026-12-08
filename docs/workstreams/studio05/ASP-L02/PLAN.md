# Exécution et raccord

1. Conserver le format GeoData /1 et réutiliser sa vérification d’empreinte. Éprouver les lectures /1 et /2, la perte de périmètres lors de la réduction, les trous et les changements de repère (QA-11, QA-12).
2. Valider un import Globe avec références versionnées, marqueurs, notices, liens, licences et catégories superposées. Rejeter doublons et références absentes (QA-06, QA-10).
3. Séparer la définition analytique, les sorties avec unités et provenance, et leur représentation. Injecter une autorité serveur pour les transferts privés et contrôler la révocation au prochain accès (QA-14, QA-28). Les essais serveur de L03 complètent ce contrôle de contrat.
4. Dans L03, brancher les schémas sur POST/GET /studio05/api/studies, PUT /studio05/api/studies/:id, GET /studio05/api/studies/:id/versions/:revision et GET /studio05/api/catalogues/:id/versions/:version. Restaurer les références enregistrées et vérifier les droits actuels à chaque lecture.
5. Exécuter les suites et contrôles de types des deux paquets depuis la racine.

```sh
npm run typecheck -w @parcours/domain-model -w @parcours/geodata-model
npm test -w @parcours/domain-model -w @parcours/geodata-model
```
