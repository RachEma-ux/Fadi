# Assistant intégré de la Planche

Base de travail initiale : `01ae290cb915f3667b3d90eeed33fab42b735688`. Livraison empilée après les huit commits de F18.R (`9ddd59d3aad411c37a67a09aaeb6539899bc1da2`). Candidat local d’intégration, pas un déploiement ni une configuration de service.

## Intégration

1. Visa d’intégration #7877827649 : la migration est `apps/api/src/db/migrations/0067_sandbox_assistant_integre.sql`. Elle est transactionnelle : trois nouvelles tables et deux index uniquement sur la nouvelle table des consentements. Elle ne réserve pas 0066 et n’ajoute aucun index sur une table préexistante.
2. L’état initial est « Assistant intégré non configuré ». Le registre serveur est vide, les trois tables aussi. Aucun fournisseur, compte, transport, modèle, URL d’egress ni secret n’est ajouté ou activé. Le panneau Agents existant (Maj+L puis A) conserve son contenu initial ; la nouvelle rubrique repliée suit Propositions et Jetons, sans nouveau raccourci.
3. Ne relier à la composition côté serveur qu’un port déjà contrôlé et autorisé. Sa destination (service et lieu de traitement), sa version, son contrat, les droits, les quotas, son accès, sa devise, son coût et sa conservation doivent être déclarés. La politique de transfert Studio en vigueur doit autoriser expressément le même service, contrat et classement ; une attestation ou un paramètre manquant bloque. Aucun réglage en base ni côté client ne peut créer un port ou modifier une URL.
4. Seule une session administrateur active ayant satisfait la double authentification peut choisir un port admissible et enregistrer en base plafond, code devise et durée. Sans durée déclarée, pas d’envoi, pas de valeur de repli.
5. Le propriétaire peut bloquer le transfert dans **Projet → Collaboration → Accès**. La Planche autonome ne contient pas d’identifiant projet apparié : l’utilisateur choisit explicitement le projet dont relèvent **les seules données déclarées**, le contenu tapé. Le serveur recontrôle le droit projet de modification et d’export, l’interdiction de ce projet ainsi que la propriété, la version et l’incarnation exactes de la Planche. Aucune donnée issue de la Planche, du projet, d’une vue ou d’un fichier n’est ajoutée au texte envoyé. La classification déclarative du texte est limitée aux classes admises ; l’utilisateur reste responsable du rattachement et de la classification du texte qu’il saisit.

## Garanties de la demande

- L’aperçu affiche le texte exact, le projet et sa classification, le destinataire, la conservation, le plafond et la devise. Aucun appel de génération à ce stade.
- L’acceptation doit être explicite et ne porte que sur cette demande. L’identifiant aléatoire, lié au compte et à la session, est gardé par empreinte, expire après cinq minutes (validité de l’aperçu, différente de la conservation par le destinataire) et est consommé atomiquement avant tout envoi. Refuser, fermer la rubrique, quitter la Planche ou son rôle d’édition, ou fermer la page envoie une révocation de l’accord inutilisé. Aucun texte ni résultat n’est stocké dans ces trois tables. Le repli après une coupure où la révocation n’arrive pas est l’expiration serveur, non une exécution.
- La génération transmet exclusivement le texte et les bornes de coût/devise/conservation, sous délai borné, sans réessai. La sortie ne permet ni HTML, ni script, ni écriture. Elle reste « Généré, non contractuel ».
- Une enveloppe de proposition structurée, dans la version validée, ne peut entrer dans la file historique que si le port atteste séparément un jeton existant, valable pour le même compte et la même Planche. La file existante simule pour contrôle sans modifier la Planche ; seul le guichet de confirmation humain préexistant peut ensuite écrire. Une proposition non recevable est simplement omise.

## Contrôles d’intégration

Exécuter `sandbox-assistant.test.ts` et le contrôle SQL sur PostgreSQL jetable ; après numérotation, les contrôles de schéma attendus. Le scénario navigateur `apps/web/e2e/planche-agents-assistant.mjs` est inscrit dans le shard Planche. Il couvre 1280 et 390 px en FR/EN, le défaut fermé du serveur, l’absence de réglages pour une session ordinaire et l’envoi simulé seulement après accord. Les réponses navigateur configurées sont des fixtures locales, jamais un service ni une préproduction.
