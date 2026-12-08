# Recette ASP-L06

Le panneau Présenter illustre les quatre rôles de Colorgram sur un schéma fictif. L’ouverture du catalogue GDE expose les 36 qualifications dérivées du CSV partagé. La fiche Situation permet de sélectionner une zone GeoData active de son espace et affiche son contour à la révision choisie en Plan 2D.

| Contrôle | Commande ou scénario | Résultat |
| --- | --- | --- |
| Génération | python scripts/generer-registre-gde.py, comparaison SHA-256 avant/après | Fichier identique |
| Colorgram et registre | Vitest, palette-etude.test.ts | 4 réussis |
| Contrats et révision de représentation | Vitest, studio-etude.test.ts et studio-affichage.test.ts | 6 réussis |
| Présenter | Chromium, apps/web/e2e/studio05-presentation.mjs | Verrou, sauvegarde de session, application, aller-retour de vue, chemin projeté conservé à r7, zéro appel /compute |

Chromium exécute le composant React et la projection de geodata-model. Authentification et lecture des zones utilisent des réponses HTTP de recette. Le stockage après réouverture et l’accès à une zone réelle restent à vérifier avec L03. La révision de représentation est testée contre le schéma métier L02. Le raccord à un calcul qualifié réel dépend des producteurs en aval. La comparaison pixel à pixel du schéma avec l’original reste ouverte.
