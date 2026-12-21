# Série 21 — Planche | maquette validée et amendée

Base auditée : main `ceea5f49b4c45cc4ba58cd85a16cfa9cb3b997d0`. Visas #7470121075 et #7470369887 (aucun mécanisme d’activation depuis le panneau). Une PR d’intégration (deux commits fonctionnels, un par lot), aucun changement hors Planche, pas de porte ni de moteur supplémentaire.

## F05.2 — Outils › Navigateur, dans le même panneau

```text
Navigateur                           [barre O-4 inchangée]
[ Rechercher un nom…                         ] [Filtres (2)]
Type [Groupe ▾]  Balise [Structure ▾]  Visibilité [Toutes ▾]
Verrou [Tous ▾]                 [Effacer les filtres]
▾ Bâtiment A                                 (parent de passage)
  ▾ RDC                                      (parent de passage)
    ● Poteau P01  Structure                  [⋯]
                                      ┌ Cibler
                                      │ Renommer
                                      │ Remonter d’un niveau
                                      │ Isoler / Quitter l’isolement
                                      │ Masquer / Réafficher
                                      └ Supprimer
```

- Texte normalisé (casse/accents), type natif groupe/composant, balise (y compris Sans balise), visibilité et verrou effectifs, composés en **ET**. Options issues du dessin ; effacer rétablit l’arbre et ses dépliages manuels. Les ancêtres nécessaires au chemin sont visibles, atténués, distincts des résultats. Aucun effet sur la scène ; compteur et résultat vide annoncés.
- Pastille à la teinte native de la balise, avec nom explicite (la couleur n'est pas le seul indice). Sans balise, pas de fausse teinte ; données invalides donnent un libellé neutre.
- Bouton « ⋯ » et menu clavier/souris/tactile attachés à l’**occurrence de cette ligne**, non au canevas. Échap referme et rend le focus, Entrée active, flèches naviguent. Mutations indisponibles en lecture seule et selon les gardes O‑4 ; motifs exposés. Le menu ne change pas la sélection à son ouverture.
- « Remonter d’un niveau » propose de sortir l’objet de son parent immédiat vers le contexte du grand-parent (vers la racine à profondeur 1). Même action native O‑4 que le déplacement, pose monde conservée et un Undo ; racine/verrou/contexte partagé non valable : refus sans mutation. Le glisser-déposer garde ses trois zones. Cette sémantique a été validée dans #7470121075 ; il ne s’agit pas de fermer le contexte.
- Le suivi révèle la sélection canevas via le **chemin complet** des parents fermés, sans déplier l’autre instance d’un composant partagé, sans reprendre le focus ni relancer le suivi après une fermeture manuelle. Si les filtres cachent la sélection, texte « Sélection hors filtres » et bouton pour la révéler en effaçant les filtres ; ne pas changer les filtres en silence.
- « Isoler » cible précisément la ligne même si une autre est active, réutilise le moteur O‑5 et le témoin existant ; aucune écriture CAD, sortie par même menu/barre ou raccourci existant. Cibler/renommer/masquer/supprimer restent les actions natives et leurs gardes.

## F09.5 — Site et terrain › Retouches du terrain › Pinceau

```text
Retouches du terrain                         [Rupture existante]
Pinceau ▱   Terrain fini [Fini terrasse nord ▾]
Rayon au sol [____ m]     Variation [____ m, signée]
    ⊕ cercle + sommets touchés sur le canevas natif
    Aperçu : 12 sommets · +0,30 m au centre
[Annuler · Échap]                                  [Appliquer]
```

- Activation par le raccourci existant de famille, uniquement — `Ctrl+Maj+Espace, Maj+T, J` : J seul libre sur ce main après lecture du registre natif, des 15 manifestes et du registre Web. O reste à F09.7 « Disperser » par `modele.disposer` (copies de composants en zone/sur courbe) ; M reste à cote/arête au pointage, Maj+M à rupture. Le pinceau global IFC `Maj+I, Maj+C` ne change pas. Pictogramme dédié (brosse + relief, pas applicateur IFC).
- Cible le terrain **fini** à la racine, sélection explicite s’il y en a plusieurs ; sans fini, hors emprise, verrou effectif ou contexte de groupe : pas de modification et motif. Aucune sélection implicite du terrain naturel. Rayon métrique positif fini et dénivelé signé explicite, ni valeur cadastrale déduite ni valeur vide prise pour zéro.
- Survol : cercle à l’échelle projet et témoins de sommets, aucune écriture. Presser-glisser-relâcher produit un seul **aperçu sans mutation**, ou clic pour une touche ; chaque sommet est compté une fois, par influence maximale du geste (pas de dépendance au débit d’événements). Dans le cercle, variation continue au bord : `delta × max(0, 1 - (distance/rayon)²)²` ; hors cercle, zéro. Distance XY dans le repère métrique local, Z seul modifié. Échantillonnage par segments en plan, jamais à travers trou/zone hors terrain ; aucun sommet valide ou valeur non finie ⇒ refus. Aucun nouveau maillage ni lissage des arêtes : connectivité et XY préservés.
- Appliquer vérifie l’identité et la version de la cible et envoie uniquement les Z à l’opération native atomique réservée à Site en **une seule opération Undo/Rétablir**, avec métadonnées et balise préservées ; Échap/Annuler, changement de cible ou source périmée = aperçu jeté, aucune écriture. Sources naturelles et terrain hors empreinte intacts. Analyses antérieures signalées à recalculer comme les autres retouches, jamais actualisées fictivement. Aucune API d’activation d’outil ni aucun bouton de lancement dans le panneau. Un test d’indépendance impose le refus de la capacité en écriture pour toute autre extension.

## Recette et intégration

1. Chromium + API/PostGIS jetables : filtre nom+type+balise+états, parents conservés, deux instances imbriquées, menu par clavier, pose monde et Undo de Remonter, O‑4 DnD inchangé, Isoler/restaurer depuis ligne sans écriture.
2. Chromium : terrain fini et naturel avec relief et trou ; cercle/aperçu sans mutation, un geste confirmé/Undo/Redo, naturel identique, sortie/débordement/rayon vide/terrain verrouillé refusés, O toujours actuel. Unitaires : chute d’influence, indépendance densité d’échantillons (même trajectoire), contexte partagé et chemins, interactions sans historique.
3. Contrôles demandés : typage/tests, frontières et Continuité, plus recettes Chromium exécutées et rapportées. Raccorder les commandes du Navigateur dans `commandes-objets.ts`, et l’outil Site au manifeste/registre hôte par le chemin existant sans double raccourci ; traductions FR/EN et SVG livrés. Le catalogue EN partagé et les fichiers Planche sont réservés au moment du raccord, après relecture sur le SHA attribué par Claude.

## Lettres et icônes (vérifiables dans l'arbre, revue F2 de #866)

- Lettre : **Maj+T J** = pinceau de terrain (outil `extension:site:pinceau-terrain`), inscrite au registre des lettres des portes le 7.12.2026 (visa de la maquette série 21). Elle n'entre en collision avec aucune autre lettre : Maj+T O reste « Disperser » (F09 lot 7), et la recette `apps/web/e2e/planche-site-terrassement.mjs` vérifie que Maj+T J active le pinceau sans toucher à Disperser.
- Icône : `apps/web/extensions/site/pages/pinceau-terrain.svg` reprend le pictogramme Tabler **`brush`** (Tabler Icons 3.49.0, licence MIT), au trait des autres pictogrammes de l'extension Site (viewBox 24, trait 1,6) ; la référence est inscrite en commentaire dans le fichier. Décision du coordinateur, 21.12.2026, contre-revue F2 de #866 (règle d'or : chaque icône a sa référence Tabler).
