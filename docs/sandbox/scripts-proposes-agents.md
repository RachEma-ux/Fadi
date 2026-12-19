# F23.4 · Script proposé par un agent

Dans **Agents**, le script est montré en lecture seule, avec la demande,
la portée et la version. L'ouverture et le défilement ne lancent aucun calcul.
Seul **Accepter et exécuter** commande le Worker Scripts existant, sur une
copie de la Planche. Refuser ne change rien au dessin.

Le format destiné aux agents n'est pas le JavaScript des scripts personnels :
une ligne `planche.fonction(arguments JSON);`, où la fonction existe dans
le catalogue, et des références `"$n"` vers un résultat précédent.
Les commentaires peuvent documenter le lot. Le serveur normalise les fins
de ligne, montre et conserve ce texte normalisé, et calcule l'empreinte
SHA-256 de l'enveloppe qui le contient avec la portée et la version.

Le Worker applique les commandes autorisées avec les fonctions natives,
le délai et les restrictions de portée de la proposition. Sa réponse
contient un modèle relu par le client ; une Planche ou un accord périmé
arrête le parcours. Le serveur ne reçoit aucun dessin de remplacement
en mode personnel, et ne fait pas confiance au delta client en F19 :
après avoir revérifié l'accord et les droits, il reconstruit lui-même le
lot issu du texte conservé et compare le résultat avant de l'enregistrer.
L'empreinte du résultat est un contrôle de cohérence, pas une preuve
cryptographique d'exécution du Worker. Cette voie n'exécute pas du JavaScript
libre sur le serveur. Elle réemploie le journal, les refus, les réservations
F19 et le pas unique d'annulation de F23.3 ; aucune migration supplémentaire.

- `planche-script-agent-worker.mjs` utilise le vrai Worker dans un fil Node.
- `planche-agents-script.mjs` vérifie dans Chromium l'accord, le texte lu,
  le refus hors portée et l'enregistrement ; tranche planche après F23.3.
- Les tests HTTP utilisent la migration F23.3 sans dépendre de son numéro.
