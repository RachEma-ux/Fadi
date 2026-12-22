# GDE-L11 — Maquette de la commande et du dialogue GLB

La commande utilise l’icône Tabler `file-3d` dans la barre d’actions du diagramme. Elle ouvre une section dans le dialogue Études, sur le modèle de L05. La barre et le menu par familles déclenchent la même commande. Les champs entre accolades désignent les valeurs de la révision, de la pose ou des sources.

## Bureau FR, 1 280 px

```text
Diagramme multicouche

Plan   Axonométrie

Exporter en GLB
Révision {révision}
Présentation {Axonométrie ou Éclaté}
Espacement de présentation (m) {espacement si éclaté}

Attributions
{calque}                    {attribution}
                            {licence}

Fermer                           Télécharger le GLB
```

## Téléphone EN, 390 px

```text
Multilayer diagram

Plan   Axonometric

Export GLB
Revision {revision}
Presentation {Axonometric or Exploded}
Presentation spacing (m) {spacing if exploded}

Attributions
{layer}
{attribution}
{licence}

Download GLB
Close
```

En largeur réduite, les attributions et les deux actions s’empilent. Les actions restent accessibles au clavier et au toucher, avec une cible de 44 px et sans défilement horizontal. L’intitulé du format demeure dans la barre même quand son bouton est désactivé.

## Menu par familles

| Interaction | FR | EN |
|---|---|---|
| Ouvrir le menu du diagramme | `Ctrl+Maj+Espace` | `Ctrl+Shift+Space` |
| Ouvrir la famille Échanges | `Maj+I` | `Shift+I` |
| Ouvrir l’export GLB | `G` | `G` |

La séquence est proposée au visa. Elle agit dans le dialogue Diagramme, hors champ de saisie. Échap ferme le menu, puis le panneau d’export quand il est ouvert. Le focus va au titre à l’ouverture et revient à la commande à la fermeture. Les panneaux L05 gardent leur parcours déjà livré.

## Retour du serveur

| Situation | FR | EN | Action du dialogue |
|---|---|---|---|
| Prélecture en cours | Vérification des droits et attributions | Checking rights and attributions | Annonce d’état. Le téléchargement attend le verdict. |
| Prélecture autorisée | Télécharger le GLB | Download GLB | Activer la remise. Les attributions et licences validées restent visibles. |
| Droit ou source indisponible | Export refusé | Export refused | Afficher les motifs serveur par calque admissible à la consultation. Fermer reste disponible. |
| Changement après prélecture | Le diagramme ou ses sources ont changé depuis le verdict. Relancez l’export. | The diagram or its sources changed after approval. Restart the export. | Retirer l’autorisation affichée et relancer la prélecture à la demande. Aucun fichier dans cette réponse. |
| Révision non enregistrée | Enregistrez le diagramme avant de l’exporter. | Save the diagram before exporting it. | Garder l’état d’enregistrement déjà fourni par la barre du diagramme. |
| Géométrie non qualifiée | La géométrie 3D qualifiée est indisponible. | Qualified 3D geometry is unavailable. | Réutiliser le motif de l’aperçu. |

Le dialogue indique l’espacement de la pose reprise. La commande de présentation L07 porte déjà sa modification. Les libellés français viennent du catalogue du diagramme et les versions anglaises d’`en.json`.
