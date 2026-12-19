# Planche — compagnon Blender (F23.3 bis)

Le panneau **Blender** s’ouvre dans la Planche avec Ctrl+Maj+Espace, Maj+L, B, dans la famille Collaboration. Le raccourci est enregistré une seule fois, dans le registre de la Planche. Ce compagnon n’est ni un service cloud, ni une nouvelle scène graphique dans Fadi, ni un outil MCP qui peut agir seul.

## Installer et appairer

1. Utiliser Blender 4.2 LTS ou ultérieur sur le même ordinateur que le navigateur. Depuis la racine de cette copie du dépôt, créer l’archive avec `cd outils && zip -X -r fadi-blender-planche.zip blender-planche -x '*/__pycache__/*' '*/test_*' '*/recette-*'`.
2. Dans Blender, Préférences → Modules complémentaires → Installer depuis le disque. Choisir le ZIP puis activer **Fadi – Compagnon Planche**. Dans une vue 3D, ouvrir la barre latérale (N), onglet Fadi.
3. Dans la Planche, copier l’origine affichée, exactement (HTTPS, sans chemin, ni barre finale). Vérifier le domaine. La saisir dans Blender et cliquer sur « Démarrer l’appairage ». Saisir le code affiché dans la Planche. Le code expire après 2 minutes et est invalidé après cinq erreurs ou dès son premier usage, et la session expire après 30 minutes.
4. Autoriser l’accès local uniquement si le navigateur affiche la demande pour la véritable origine Fadi attendue. Si l’accès est interdit, la Planche affiche « connexion perdue ou accès local bloqué » ; elle ne contourne pas le navigateur. Le mobile ne peut pas atteindre Blender sur un autre appareil par ce compagnon.

La fenêtre détachée est une fenêtre normale : déplacez-la vers l’autre écran depuis le système. Elle utilise le même état, et sa fermeture rattache le panneau. Ce n’est pas le mode image dans l’image.

## Échanges et consentement

- « Envoyer » exporte les géométries visibles de la Planche avec l’export glTF natif, en mètres. Les objets masqués et les balises éteintes ne sont pas inclus. Les géométries passent dans une scène Blender nommée **Fadi – Planche (aperçu)**, indépendante de la scène personnelle. Un nouvel envoi remplace uniquement la scène de travail du compagnon ; ne pas utiliser cette scène pour conserver un travail Blender non sauvegardé.
- « Caméra = vue de la Planche » transfère position, visée, angle et mode de projection. « Rendre » demande un rendu explicite avec le moteur de la scène Blender. Le panneau consulte l’état au plus deux fois par seconde ; il ne promet pas un flux vidéo ni une cadence de rendu. « Garder dans cette Planche » conserve le PNG dans IndexedDB pour ce compte et cette Planche. Il reste consultable dans « Images gardées » après rechargement du navigateur, même sans Blender. La provenance Blender et la mention « Image non contractuelle » accompagnent chaque image ; aucune image n’est envoyée à l’API ni inscrite dans le dessin. « Télécharger le PNG » est une action distincte.
- « Rapporter » prépare une proposition via le Worker d’import glTF existant ; la Planche affiche son nombre d’objets puis demande un deuxième clic explicite pour insérer en un seul pas annulable. Refuser ne change rien. Une Planche modifiée entre la préparation et l’accord rend la proposition caduque. Les sessions partagées, les vues en lecture et le dessin en contexte d’un groupe n’autorisent pas ces opérations.
- Le serveur HTTP est limité à `127.0.0.1:41726`, une origine déclarée exactement et un jeton éphémère en mémoire. Pas de compte Fadi transmis, pas de chemins fournis par le navigateur, pas de script exécuté à sa demande. Le GLB est borné et autonome : un chemin externe dans son JSON entraîne un refus. Les fichiers temporaires des opérations sont effacés automatiquement. « Couper la connexion » côté Blender révoque immédiatement le jeton.

## Vérifications

- Sans Blender : `cd outils/blender-planche && python -B -m unittest -v test_transport`.
- Avec Blender : `blender -b --factory-startup -t 2 --python-exit-code 1 --python recette-blender.py` dans le même dossier. Ce scénario utilise le vrai export natif Blender, importe un cube dans la scène indépendante, rend un PNG, rapporte un GLB et vérifie la préservation de la scène personnelle.
- Recette Chromium sur une instance de test Fadi : `node apps/web/e2e/planche-blender.mjs`. Le compagnon est **simulé** dans ce scénario ; le panneau, le dialogue, le Worker d’import et le modèle sont réels. Séparer cette preuve du test inter-applications sur un poste Blender/navigateur. La recette n’utilise aucune donnée réelle.
