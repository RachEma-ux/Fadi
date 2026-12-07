# F10.C2.4 — Façades à l’échelle et contours ouverts

Dans Plan vectoriel, **Poser les quatre façades** ouvre un aperçu sur la feuille vide sélectionnée. Raccourci : Ctrl+Maj+Espace, Maj+S, Maj+F. Choisir l’échelle du panneau ; si les quatre vues et leurs titres ne tiennent pas, aucune pose n’est proposée. Confirmer pose quatre fenêtres natives en un pas d’annulation. La géométrie et les scènes du modèle ne sont pas modifiées.

Le cadre commun, l’origine verticale et les directions utilisent le calcul des exports F10.5. Les noms cardinaux exigent un nord déclaré ; autrement les axes du dessin sont affichés. Le cadre est conservé à la réouverture ; si le modèle sort du cadre, la vue est signalée périmée plutôt que rognée. L’échelle de la série n’est pas modifiable fenêtre par fenêtre. La pose ne valide aucun rôle de gabarit documentaire.

Dans Info entité, si **Créer** ou **Actualiser les faces de coupe** rencontre une chaîne ouverte, **Localiser le contour** affiche ses extrémités en XYZ et les repère sur la Planche. Les repères disparaissent quand on masque le diagnostic, quitte le plan ou corrige la source. Le diagnostic ne comble rien et une actualisation refusée laisse la dernière génération et son identifiant intacts.

Recette : poser-facades-c24.test.ts, diagnostic-contours-c24.test.ts, disposition-facades-c24.test.ts et apps/web/e2e/planche-facades-c24.mjs.
