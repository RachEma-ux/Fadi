# Igloo Note 1

*29 novembre 2026, Roch. Note de spécification : elle retrace une étape de l'évolution des spécifications. Les validations officielles restent celles du chat de projet. Lot C2 (moteur de présentation 3D) ; suite d'[Assistant Note 1](Assistant%20Note%201.md).*

Étude d'igloo.inc demandée par Roch (22 h 01 : « Ok lance l'étude d'igloo.inc en utilisant REA »), qui dégèle C2. Rapport complet avec preuves : `analyses/etudes/igloo-inc/RAPPORT.md` (dossier de projet).

## Recette technique d'igloo.inc
- **3D** : Three.js r165 (WebGL2). Maillages compressés Draco, textures KTX2, éclairage par environnement EXR, texte 3D en MSDF.
- **Animation** : GSAP 3.12.5 (CustomEase). **Pas de ScrollTrigger** : la page ne défile pas ; molette et toucher sont lissés en une seule « progression » de 0 à 1 qui pilote caméra et scènes.
- **Finition** : bloom, étalonnage LUT, grain, aberration chromatique ; une ambiance sonore par scène.
- **Fluidité** : décodage en tâche de fond (workers), chargement progressif (~14 Mo).
- Coquille de page Svelte ; site du studio abeto.co.
- Limite de l'étude : fil sans carte graphique, la page a planté pendant les captures.

## Ce qu'on garde pour C2
1. Une progression unique, découpée en scènes par le **plan de vol** de l'assistant, calculé depuis le vrai bâtiment.
2. Three.js (déjà la base 3D de la Planche) et GSAP pour les courbes.
3. Export glTF compressé (Draco, KTX2) à partir des outils de F15.
4. Ambiance : environnement HDR, bloom léger, LUT, grain ; étiquettes de pièces en MSDF.
5. Chargement progressif pour rester fluide sur téléphone ; son facultatif.

## Suite
Le fil « Construire le moteur de présentation 3D (C2) » prépare la maquette C2 à partir de l'étude, pour accord de Roch dans le chat de projet avant tout code.
