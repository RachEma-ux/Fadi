# Recette ASP-L06

Le panneau Présenter illustre les quatre rôles de Colorgram sur un schéma fictif. L’ouverture du catalogue GDE expose les 36 qualifications dérivées du CSV partagé. La fiche Situation permet de sélectionner une zone GeoData active de son espace et affiche son contour à la révision choisie en Plan 2D.

| Contrôle | Commande ou scénario | Résultat |
| --- | --- | --- |
| Génération | python scripts/generer-registre-gde.py, comparaison SHA-256 avant/après | Fichier identique |
| Colorgram et registre | Vitest, palette-etude.test.ts | 3 réussis. Le contrôle du quota a été porté dans la recette HTTP concurrente. |
| Contrats et révision de représentation | Vitest, studio-etude.test.ts et studio-affichage.test.ts | 6 réussis |
| Présenter | Chromium, apps/web/e2e/studio05-presentation.mjs | Verrou, sauvegarde via HTTP de recette, application, aller-retour de vue, chemin projeté conservé à r7, zéro appel /compute |

Chromium exécute le composant React et la projection de geodata-model. Authentification et lecture des zones utilisent des réponses HTTP de recette. La qualification d’une zone métier réelle reste à vérifier. La révision de représentation est testée contre le schéma métier L02. Le raccord à un calcul qualifié réel dépend des producteurs en aval. La comparaison pixel à pixel du schéma avec l’original reste ouverte.

## QA-21 sur API et base réelles

Une copie jetable de l’intégration `ac5b5fe729065983b076834dbfba9efdd5363859` a reçu le diff QA-21 de ce lot. Le build Vite et le scénario Chromium ont utilisé le même arbre. Le scénario s’exécute sans interception HTTP. Le transport de courriel local fournit les liens d’activation de deux comptes synthétiques. L’API Node 24.22.3 et PostgreSQL 16.9 avec PostGIS 3.5.2 ont répondu aux appels du navigateur Chromium 156.0.8078.79. Cette exécution utilise le serveur de développement et un rôle local propriétaire sur une base jetable.

`npm run db:migrate --workspace=@fadi/api` a appliqué la base et 39 migrations. La table `schema_migrations` atteste les empreintes suivantes.

| Migration Studio | SHA-256 |
| --- | --- |
| 0052_studio05_etudes.sql | ef3ae20c570cc7f89479ca629dca5025efd8e29efbfbbd0af4ee8c19cecdc7ab |
| 0053_studio05_scenarios.sql | da4523b3507557ba98b6799e2bd9d1848923a910576ee4b58e5ef8011cd6f1b2 |
| 0054_studio05_publications.sql | 4e0ff6d3431602f55ccf23845580d4e3dc98b1603b3df03feb66e6aac2b9d5b5 |
| 0055_studio05_palettes_privees.sql | c9683ef81a4f5741bedb569a8a79517c4d2a4c2861f00ceee83a2019eb5a4eba |

Le test `CHROMIUM_PATH=/usr/bin/chromium BASE_URL=http://127.0.0.1:4626 API_LOG=/tmp/asp-l06-qa21-api.log node apps/web/e2e/studio05-palettes-compte.mjs` a réussi. Il constate la lecture anonyme refusée, l’idempotence de la création, les noms invalides refusés, le changement de compte sur le même navigateur, la reconnexion, le refus de lecture de l’étude d’un tiers et le quota de 20 palettes sous écritures concurrentes. La palette privée du compte A garde la couleur d’eau `#112233`. L’ouverture explicite de son étude restitue `#223344` depuis sa révision 1 et vide l’historique local. La session du compte B reste indépendante, même si elle crée une palette avec la même clé de requête.
