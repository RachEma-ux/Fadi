# Écarts Fadi — plan de vol de la présentation 3D (cas 4 du catalogue des extensions, lot C2, volet P, étape 1)

Référence de la commande « Plan de vol » de la Planche (« C2 Note 1 » du 29 novembre 2026, volet P, étape 1 ; maquettes
`cas-4/maquettes/c2/c2-p1a-plan-de-vol.png` et `c2-p1b-apercu.jpg`, accordées par le maître d'ouvrage le 29 novembre 2026
à 22 h 38 ; décisions du 22 h 31 : nombre de plans libre avec avertissement au-delà de 20, scène sautée et signalée quand
le modèle est incomplet). L'outil de référence n'a pas de plan de vol : la commande est propre à Fadi, hors catalogue (exclue
nommément du contrôle du catalogue dans `registre-sandbox.test.ts`).

## § 1 — Commandes, panneau, vue

- **Plan de vol** : Ctrl+Maj+Espace, Maj+M, F (famille « Matières et rendu » du menu par familles ; icône et entrée dans
  Outils, panneau du même nom). Dans le panneau : **Lire l'aperçu** (Maj+M, J), **Recalculer** (Maj+M, Maj+C),
  **Accepter le plan de vol** (Maj+M, Maj+F), « Demander à l'assistant » remplacé par la section « Assistant », pliée (AP-2, `docs/sandbox/propositions-agents.md`).
- **Story-board** calculé par `proposerPlanDeVol` (paquet `sandbox-planche-model`, pur) : Arrivée (3/4 sud-ouest de la
  boîte du dessin), Approche de l'entrée (porte unique, sinon à désigner dans le panneau), un plan par local fermé et
  nommé, niveau par niveau et dans l'ordre des numéros, « Passage au <niveau> » à chaque changement de niveau, Vue
  d'ensemble. Chaque ligne : numéro, vignette rendue depuis la vue, titre, niveau, numéro et surface du local (« surface
  non évaluée » s'il y a lieu), plage de progression. Plans sautés listés avec leur motif.
- **Vue** : trajectoire dorée, stations numérotées ; on glisse une station (plan horizontal de la caméra) ou la pointe de
  sa visée ; la frise du bas règle la durée d'un plan en glissant une séparation. Tout reste un brouillon jusqu'à
  « Accepter », qui écrit `annotations.planDeVol` en un pas d'annulation (porté par le delta et « Dessiner à plusieurs »).
- **Aperçu** : la vue joue la progression unique 0 → 1 (lissée, Catmull-Rom entre les stations) ; lecture automatique,
  pause, plan précédent / suivant (bandeau du haut, flèches, Page haut / bas), molette ou doigt, clic sur un plan ; Échap
  ou « Arrêter » rend la caméra de travail ; « Plein écran » sur le cadre de la vue.

## § 2 — Écarts déclarés

1. **Ambiance de l'aperçu.** La maquette p1b montre l'aperçu avec l'ambiance (lumière chaude, halo, grain) et l'étiquette
   du local dans la vue. L'ambiance arrive avec l'étape 4 (post-traitement) et les étiquettes de présentation avec
   l'étape 3 (lecteur) : l'aperçu de l'étape 1 joue la caméra sur le rendu de travail.
2. **« Passage au R+1 ».** La maquette dit « toit retiré » : à l'étape 1, la caméra plonge sur l'étage sans retirer
   d'objet ; le retrait (coupe à la hauteur de l'étage) viendra avec le lecteur.
3. **Arrivée.** La maquette dit « orbite autour de l'enveloppe » ; la station d'arrivée est fixe et la trajectoire part
   d'elle vers l'entrée. Le libellé dit « approche de l'enveloppe ».
4. **Porte d'entrée.** Les baies n'ont pas de marque « entrée » : la seule porte du modèle est retenue ; avec plusieurs
   portes, la personne la désigne dans le panneau ; sans porte, le plan est sauté et dit.
5. **Pièce sans nom.** Un local a toujours un nom à la création ; le cas « sans nom » reste traité (local sauté et dit).
6. **Texte libre par scène.** Le modèle le porte déjà (`texte`, 280 signes) ; sa saisie arrive avec le lecteur (étape 3).
