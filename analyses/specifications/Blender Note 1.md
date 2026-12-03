# Blender Note 1

*29 novembre 2026, Roch. Notes de spécification : chaque note montre une étape de l'évolution des spécifications. Version vivante : https://claude.ai/artifact/8BGGg1dokWT9WvwhDFGp1s*

Résumé de la discussion avec Roch du 29 novembre 2026 (19 h 50 à 20 h 03) sur l'assistant de la Planche et Blender. Famille F23 IA et assistants.

## Ce qui est décidé

- **Assistant de la Planche** : c'est l'assistant de la personne (Claude ou autre), branché par un jeton créé dans la boîte « Agents ». Il lit la Planche enregistrée sur le serveur et propose. Rien n'est dessiné sans confirmation. Aucun coût pour Fadi.
- **Ouverture de la boîte « Agents »** : par un bouton dans le coin en bas à droite de l'écran, à la place de Ctrl+Maj+Espace, Maj+L, A. Cela modifie le point 44. Nouvelle maquette à faire par F23.
- **Blender** : l'assistant doit pouvoir utiliser Blender directement. Il se branche à la fois à la Planche (jeton) et au Blender de l'ordinateur (pont local). Le modèle passe par un fichier glTF (export par F15). Ce qui revient dans la Planche reste une proposition confirmée.
- **Blender côte à côte (option 1 retenue)** : un panneau « Blender » dans la Planche, alimenté en direct par le Blender de l'ordinateur. Sans coût.
  - Le panneau se détache en fenêtre séparée, pour être mis côte à côte.
  - La Planche ou le panneau Blender peut aller sur un deuxième écran.
  - Limite : il faut l'ordinateur allumé ; ne marche pas depuis le téléphone seul.

## Options écartées pour l'instant

- **Deux fenêtres séparées sans panneau** (option 3) : reprise comme mode détaché de l'option 1.
- **Blender sur serveur** (option 2) : voir le but de la prochaine étape.

## But pour la prochaine étape

**Un vrai Blender diffusé dans le panneau.** Blender tourne sur un serveur avec une carte graphique, et son écran est diffusé dans la Planche, comme un bureau à distance. C'est complet et ça marche sur téléphone, mais ça coûte cher (une machine par session) et il y a un petit décalage.

À décider avec le lot 6 de F23 (assistant intégré) : fournisseur du serveur, coût par session, consentement.

## Suite

- F23 : maquette du bouton en bas à droite et du panneau « Blender » détachable ; lot Blender ajouté à la feuille de route.
- F15 : export glTF.
- Le coordinateur pose les points à Roch dans le chat de projet avant toute implémentation.
- Lien avec C2 (rendu vectoriel, gelé) : signalé, sans y toucher.
