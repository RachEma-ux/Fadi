# Assistant Note 1

*29 novembre 2026, Roch. Note de spécification : elle retrace une étape de l'évolution des spécifications. Les validations officielles restent celles du chat de projet. Famille F23 IA et assistants ; suite de [Blender Note 1](Blender%20Note%201.md).*

Résumé de la discussion avec Roch du 29 novembre 2026 (20 h 26 à 21 h 35) sur ce que l'assistant de la Planche doit savoir faire.

## Objectif fixé par Roch

> « L'idée est d'accorder à l'assistant mes capacités Jarvis pour profiter pleinement des possibilités de Claude. Avec comme objectif une présentation 3D top du top […] avec toujours la tech igloo.inc à l'esprit. »

L'assistant ne se contente pas de lire le modèle : il **voit la vue de la Planche**, et il sert à produire une **présentation 3D animée** du niveau d'igloo.inc, à partir du vrai bâtiment.

## Sources étudiées

1. **OpenJarvis (Stanford, Apache 2.0)** : cadre d'assistant personnel local (modèles sur l'ordinateur via Ollama, cloud facultatif). Il utilise n'importe quel serveur MCP externe comme outil et expose une API compatible OpenAI (`jarvis serve`). Candidat d'assistant local et gratuit, branché à la Planche par jeton ; piste pour le lot 6 (modèle local au lieu d'un fournisseur payant). Limite : petits modèles locaux faibles en géométrie 3D.
2. **Vidéo TechGG, « I Gave My AI Assistant the Power to Reverse Engineer ANYTHING! »** (youtu.be/4EbN0RG9flU) : un assistant « Jarvis » équipé de l'outil libre REA (environ 170 instruments d'inspection, branchés par MCP) observe un site ou une application et en sort l'architecture. Sur igloo.inc, en 40 s : Three.js pour la 3D, GSAP et ScrollTrigger pour les animations au défilement. Leçon : une IA qui voit ne code plus à l'aveugle.
3. **Vidéo Jason Lee, « Claude Design + New Design Skill = $10,000 3D Animated Websites »** (youtu.be/GJxchJkk4Lk) : site de réservation d'un chalet avec survol « drone » au défilement, extérieur puis pièce par pièce. Méthode : référence visuelle d'abord, maquette avec Claude Design, images et vidéos générées par Higgsfield (MCP), skill libre « Scroll World » dans Claude Code qui propose un plan de vol scène par scène avant de produire, mise en ligne par Hostinger (MCP). Limite avouée : pièces inventées par l'IA (un sauna qui n'existe pas) et parcours faux faute de plan.

## Notre avantage

La Planche a le **vrai modèle** : plan, pièces, dimensions. Le survol est calculé depuis le bâtiment réel, fidèle au plan. L'IA d'image ne sert qu'à l'ambiance (lumière, matières, végétation), jamais à inventer le bâtiment.

## Les six capacités de l'assistant

1. **Voir** : capture de la vue de la Planche (lot 2 de F23) et état du moteur 3D (caméras, lumières, matières, fluidité). Un serveur MCP d'observation de la Planche, l'équivalent de REA pour notre application.
2. **Agir sur la mise en scène** : caméras et trajectoires, scènes (F14), matières et lumières (F12), animations liées au défilement.
3. **Vérifier et corriger** : il propose, fait le rendu, regarde le résultat, corrige jusqu'à trois fois à blanc, puis montre. Rien n'est écrit sans accord.
4. **Étudier des références** : il ouvre un site comme igloo.inc dans un navigateur et en tire la recette technique, avec des preuves. On comprend une technique, on ne copie pas un site.
5. **Produire la présentation** : une page web 3D animée au défilement, prête à partager ; Blender pour les rendus lourds (voir Blender Note 1).
6. **Proposer un plan de vol** : à partir du plan, il propose le parcours de la caméra scène par scène, le montre pour accord, puis le produit.

## Où ça se range

- Capacités 1 à 4 et 6 : feuille de route de F23 (avec F14 Scènes, F12 Matières).
- Capacité 5 : moteur de présentation = **C2**, gelé. L'ordre de Roch ne change pas : sa méthodologie d'analyse et de résolution de problème, puis l'étude d'igloo.inc, puis C2. L'étude d'igloo.inc peut se faire avec un assistant équipé d'outils d'observation.
- Rien n'est implémenté sans maquette et accord de Roch dans le chat de projet.

## Décisions et compléments (21 h 07 à 21 h 23)

- **REA retenu pour l'étude d'igloo.inc** : dépôt officiel `morluto/rea` (MIT ; installer seulement depuis morluto/rea, rea.tools ou le paquet npm `rea-agents`, beaucoup de copies circulent). Un seul serveur MCP **local** : sites web et activité réseau, applications JavaScript et Electron, binaires natifs (avec Ghidra, Hopper ou IDA), .NET, Android, firmware. Analyse sur la machine, chaque conclusion avec ses preuves et ses limites. Usage proposé : dans un fil cloud (Node, npm et Chromium y sont), éventuellement ajouté au script d'installation de l'environnement. Son principe « preuves et inconnues » sert de modèle au serveur d'observation de la Planche. On comprend une technique, on ne copie pas.
- **Décision de Roch (21 h 23) : le serveur d'agents de la Planche se branche directement sur son compte claude.ai**, comme connecteur MCP personnalisé en ligne (adresse sur preprod.fadimmo.com, connexion sécurisée), utilisable depuis Claude sur téléphone, sans ordinateur. Le relais local du lot 1 devient optionnel ; F23 revoit la suite (lot 1b). Le connecteur s'ajoute par Roch lui-même (« + » dans Connecteurs) une fois le serveur en ligne.
- **REA dans les fils cloud (accord de Roch, 21 h 28, option 2)** : essai fait le 29.11 à 21 h 30. `rea-agents` 6.10.1 s'installe et démarre ; il pilote le navigateur Chromium du fil par le protocole DevTools (liste des pages : correct). L'inspection d'une page refuse tant que toutes les origines que le site appelle ne sont pas déclarées (`--allowed-origins`), et ces hôtes doivent aussi être autorisés dans le réseau de l'environnement : à régler au début de l'étude d'igloo.inc. Les analyses de binaires (Ghidra, Hopper, IDA) ne sont pas installées et ne sont pas nécessaires pour un site web. REA est ajouté au script de démarrage de l'environnement cloud « preprod.fadimmo.com » (`npm install --global rea-agents@6.10.1`, approuvé par Roch) : chaque nouveau fil l'a d'office ; non encore vérifié sur une session neuve.
