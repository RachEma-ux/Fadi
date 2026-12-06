# Mission Dot 12 — capacités du pilote IA/MCP

Ne pas étendre les permissions existantes. Le diagramme et les calculs restent des services des hôtes Fadi ; l'agent prépare une demande, pas une autorisation. Ce candidat ne publie aucun outil ni nouvelle méthode MCP. Il spécifie et éprouve le filtre minimal à placer derrière les gestionnaires authentifiés existants avant tout branchement.

| Intention | Point d'entrée ou comportement retenu | Effet maximum |
| --- | --- | --- |
| Consulter | Planche ne publie aujourd'hui que planche_lister et planche_lire. Studio distingue lecture d'étude, variante, registre et état de proposition. | Lecture bornée aux références autorisées, sans faire hériter du droit de calcul ou d'export. |
| Simuler | Utiliser un calcul éphémère dans l'hôte si ses droits, sa méthode et sa limite de charge sont connus ; ne pas créer un nouvel outil public dans ce lot. | Aucune révision, aucun artefact durable et aucun job serveur. |
| Proposer | Studio : studio_proposer_commandes, enveloppe du registre, base courante exacte, aperçu avec le noyau natif. Cette méthode crée une proposition en attente, pas une révision ; ne pas l'annoncer comme une lecture. Aucun équivalent d'écriture dans MCP Planche. | Proposition à confirmer, auteur et révision fixés, sans validation par l'agent. |
| Confirmer | Panneau humain Agents (MCP), point d'entrée transactionnel studio-agents, contrôle des droits et de la révision. | Révision éventuellement créée par l'hôte après décision humaine, jamais par le jeton d'agent. |
| Écrire, diffuser, exporter | Non exposés dans le pilote ; ne pas transposer les autorisations du SDK d'extension ni celles d'une couche consultable. | Refus. |

Le filtre pur vérifie l'espace, le projet, la variante, la révision et chaque version de couche. Le contexte est établi côté serveur et n'est pas un objet à reprendre du client ; les droits effectifs restent vérifiés par les routes natives. Une couche retirée, une version non qualifiée et une autorisation de calcul inconnue ne déclenchent ni recherche de secours ni requalification. Aucun identifiant de session, jeton ou donnée de fournisseur n'est transporté par la pré-admission. Une admission ne dispense ni du parseur d'enveloppe Studio, ni du verrou, ni de la confirmation, ni de l'enregistrement natif du motif.

Le SDK Planche a un autre cadre de confiance : les permissions d'une extension installée et les opérations qu'elle peut appeler ne sont pas les permissions d'un agent MCP. En particulier modele.modifier et operation.valider ne doivent pas devenir des commandes d'agent par simple transposition.

Tests du filtre + suites déclaratives natives Planche, Studio et SDK. Aucune route ni intégration d'agent activée, aucune écriture d'étude, aucune recette sur un compte réel.
