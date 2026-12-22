# Écarts Fadi — dessiner à plusieurs (cas 4 du catalogue des extensions, lot C1, étape 6)

Référence de la commande « Session de dessin », du bandeau de présence et du dessin partagé de la Planche (fiche
D1-F19-034 du catalogue des extensions, lot C1 du cas 4 « Noyau ou hôte » ; maquettes `c1-etape-6a-a-plusieurs.png` et
`c1-etape-6b-session.png`, accordées par le maître d'ouvrage le 29 novembre 2026 à 12 h 44 ; option **11a** : seuls les
membres du projet rattaché rejoignent, chacun n'annule que ses propres opérations). L'outil de référence n'a pas de dessin
à plusieurs : la commande est **déclarée** au catalogue avec le statut `fadi`.

## § 1 — Commande, panneau, bandeau

- **Session de dessin** : Ctrl+Maj+Espace, Maj+B, M (famille Bâtiment du menu par familles ; icône et entrée dans Outils,
  panneau du même nom). Rejouer la commande ferme le panneau.
- **Hors session** : choisir le projet (ceux dont on modifie le dessin), « Ouvrir une session sur cette Planche » ; liste
  des sessions où l'on est invité, « Rejoindre ». Les listes sont pliées, leur nombre reste visible.
- **Session sans hôte** (22.12.2026) : le compte de l'hôte est supprimé, ou il n'a plus accès au projet ; un compte ou une
  participation suspendus gardent la session. Le propriétaire du projet, invité ou non, la clôt après confirmation ; aucun
  autre membre ne le peut. Les opérations restent, au nom de chacun. Les participants lisent qui a clos et quand (heure
  suisse), sur le moment ou à la prochaine ouverture du panneau (les dix dernières). `close_par` (migration 0137) reste vide
  pour les sessions closes avant.
- **En session** (maquette 6b) : participants (pastille colorée, droit « dessine » ou « lecture », état « connecté » ou
  « invité, absent ») ; l'hôte invite un membre du projet, donne ou retire le droit de dessiner, retire, arrête la session ;
  un invité quitte la session.
- **Bandeau de présence** dans la vue (maquette 6a) : participants connectés à leur couleur, état de la connexion,
  « lecture seule » s'il y a lieu ; un clic ouvre le panneau.
- **Curseurs des autres** : flèche et nom à leur couleur, inférence visée (dans la langue de celui qui regarde), saisie de
  Mesures en cours ; tracé en cours en tirets à leur couleur, face en cours en transparence.

## § 2 — Écarts déclarés

1. **Drapeau du temps réel.** Le dessin à plusieurs passe par le même socle que le temps réel du Studio, actif seulement
   avec `FADI_TEMPS_REEL=1` (posé en CI ; absent en préproduction et en production, où le panneau dit « Le dessin à
   plusieurs n'est pas activé sur ce serveur »). L'activer est une décision du maître d'ouvrage. La recette
   `planche-a-plusieurs.mjs` tourne donc en CI et n'est pas dans la liste du déployeur de préproduction.
2. **Rattachement au projet.** Il est enregistré avec la session (projet, identifiant de la Planche de l'hôte), non dans la
   fiche de la Planche sur le serveur : une Planche peut servir à plusieurs sessions successives, sur des projets différents.
3. **Planche des invités.** Rejoindre ouvre le dessin de la session dans une Planche nouvelle de ce navigateur, nommée
   « <nom> (session de dessin) » : la Planche ouverte avant n'est jamais remplacée. Ouvrir une autre Planche quitte la
   session ; la Planche de la session reste au navigateur. Le dessin de l'hôte suit la session sur sa propre Planche.
4. **Ordre d'arrivée et report.** Une opération terminée part au serveur ; celle faite pendant qu'une autre est en route
   part ensuite. Le serveur la reporte après celles arrivées entre-temps (identifiants créés renumérotés) ; si elle touche
   une entrée qu'un autre a changée entre-temps, elle est refusée : le message le dit et le dessin revient à celui de la
   session. Rien n'est fusionné en silence.
5. **Annuler / Rétablir** (Ctrl+Z, Ctrl+Y) : en session, ils ne visent que ses propres opérations enregistrées ; Annuler
   enregistre l'opération inverse (reportée comme une autre, refusée si un autre a changé la même chose depuis) ; Rétablir
   annule cette annulation. Une opération nouvelle efface ce qu'on pouvait rétablir. Pendant qu'une opération est en route,
   Annuler attend.
6. **Hors connexion** : la Planche passe en lecture seule (bandeau « reconnexion… ») jusqu'au retour du canal ; les
   opérations manquées sont alors relues. Une opération restée en route est renvoyée au retour du réseau.
7. **Lecteur du projet** : il suit la session en lecture ; l'hôte ne peut pas lui donner le droit de dessiner. L'hôte n'obtient
   aucun droit sur le projet par la session.
8. **Bornes** : 20 participants, 5 000 opérations par session, 8 Mo par opération ; curseur et tracé envoyés dix fois par
   seconde au plus, 200 points par tracé ; rien d'éphémère n'est enregistré.
9. **Historique au nom de chacun** : une opération d'un autre devient un pas « <nom> : <opération> » et une ligne du
   journal de la Planche à son nom.
