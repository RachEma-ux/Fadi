# F23.3 · Propositions confirmées dans la Planche

Le jeton ne dessine pas. Il peut consulter `planche_catalogue`, puis envoyer
`planche_proposer` sur une Planche présente dans sa portée, avec la
version enregistrée, une portée de sélection, de groupe ou de balise,
la demande et le lot fermé `planche-actions/1`. La réponse contient un
identifiant et une durée de validité, jamais le modèle simulé. L'état peut
être relu par le même jeton. La boîte **Agents** de la personne affiche la
demande, les hypothèses et les objets créés, modifiés ou supprimés. La
surbrillance ne change pas le modèle.

- Le contrôle de portée couvre les cibles et les effets indirects **sur
  chaque opération** ; le premier refus annule la simulation entière.
- Accepter verrouille et relit la base, le jeton, le compte et la version
  avant de recalculer le résultat. Rien n'est écrit si le dessin ou les
  droits ont changé. Refuser ne sauvegarde rien.
- Pour une session de dessin, seul son hôte, qui possède la Planche
  correspondante, peut confirmer la proposition. Le circuit ordinaire
  F19 garde les réservations, l'ordre des opérations et l'identité humaine
  pour l'annulation. Le libellé d'auteur **Agent** vient de la provenance
  enregistrée dans la même transaction, pas d'un nom du client. Il n'y a
  pas de report automatique sur une version collaborative différente. Si
  la base collaborative diffère de la Planche lue par le jeton, refuser
  et demander une nouvelle proposition sur une base synchronisée.
- Le journal privé contient la demande, le lot et son empreinte SHA-256.
  « Préparer une nouvelle proposition » repart de l'état versionné courant
  et des droits courants, puis demande encore une confirmation.
- La file d'attente est bornée et volatile ; un redémarrage ou un passage
  sur une autre réplique peut la rendre indisponible, pas l'appliquer.
  Le journal des lots effectivement appliqués reste en base. Les documents
  ne contiennent ni données sensibles ni fichiers de projet.

## Assistant de présentation (AP-1, AP-2)

- `planche_presentation_lire` rend le plan de vol accepté, l'ambiance et les
  chiffres citables. Les stations sont relatives à la visée du premier plan :
  ni l'emplacement, ni les coordonnées du dessin, ni une altitude ne sortent.
- `planche_presentation_proposer` dépose des changements de plans et
  d'ambiance. Un nombre écrit dans un texte doit se lire dans la Planche.
  Trois essais au plus par version avant une décision, comptés par le
  serveur ; un essai remplace le précédent du même jeton.
- La personne lit la proposition dans la section « Assistant » du plan de
  vol. Elle prévisualise, décoche un changement, accepte en un seul pas
  d'annulation ou refuse. Fadi n'envoie rien : elle copie sa demande et la
  donne à son assistant.
- Le texte de l'assistant est affiché tel quel. Un jeton révoqué ou expiré
  retire ses propositions. En session partagée, rien ne s'accepte ici.
- L'ambiance n'est pas rendue dans la prévisualisation. La réponse directe
  d'un service d'assistant (AP-3) n'est pas faite.
- Recette : `node apps/web/e2e/planche-assistant-presentation.mjs`.

## Intégration

Migration API `apps/api/src/db/migrations/0037_sandbox_agents_propositions.sql`
(numérotée à l’intégration, 6.12.2026) ; elle est idempotente. Ne pas
déployer ce lot avant cette migration. Les tests DB-3 passent par les routes
existantes et n'exigent pas un numéro de migration précis.

- DB-3 : `apps/api/src/routes/sandbox-agents.test.ts` et
  `apps/api/src/routes/sessions-dessin.test.ts`.
- Chromium : `node apps/web/e2e/planche-agents-propositions.mjs` dans la
  tranche planche après la recette de lecture et dans E2E_DEFAUT.
