# Deux preuves supplémentaires et rejeu commun de #682

## T02 — vrai PostGIS, zone trouée et multipolygone

À lancer avec BASE_URL et API_LOG sur API locale et base jetable :

    node --import tsx apps/web/e2e/geodata-decoupage-trous-http.mts

Le jeu synthétique crée une zone avec deux îlots, dont un a un trou ; une source incluse dans le trou ne couvre rien. Une source multipolygonale couvre la zone entière, sans créer de surface dans le trou. Le contour a deux chemins, le premier avec deux anneaux. Le cadre circulaire ne change ni géométrie ni révision ; un anneau mal formé est refusé.

## T08 — Worker Studio natif hors fil principal

Le shim de recette expose la messagerie worker_threads au véritable point d'entrée studio.worker ; la table des traitements, le protocole, la validation, HoteWorker et l'ordonnanceur sont les modules natifs. Le premier fil est arrêté intentionnellement ; une seule reprise est constatée. Le calcul hors fil est égal au direct. Une demande concurrente remplace la précédente ; seule la révision courante est fournie ; une annulation en cours ou le retrait du droit simulé n'engagent aucune valeur.

Exécution sous Node 24 en groupant les imports du banc avec esbuild déjà disponible dans le dépôt, dans un fichier jetable (pas un bundle applicatif) :

    node --input-type=module -e 'import {build} from "esbuild"; await build({entryPoints:["apps/web/e2e/geodata-worker-reel-t08.mts"],outfile:"/tmp/gde-t08-worker-banc.mjs",platform:"node",format:"esm",target:"node24",bundle:true});'
    node /tmp/gde-t08-worker-banc.mjs

Ce n'est pas un Worker Chrome, une mesure GPU, un E2E navigateur, ni un cache persistant éprouvé. La révocation dans ce banc passe par le callback du pilote, pas par le serveur.

## Assemblage

La copie locale contient D5–D8, F10, les candidats GeoData et les lots Mission Dot. L'indice d'exports de geodata-model reçoit les deux lignes distinctes du contrat CE‑01 et des cadres 8.3 : les préserver au lieu de remplacer le dernier hunk du fichier. Le candidat n'efface pas l'export Colorgram de main. Le relevé ne tient lieu ni de preuve de fusion ni de verdict CI.

La limite native d'inscriptions s'est manifestée (429) en tentant d'exécuter tous les scénarios HTTP sur la même instance. Le banc conserve la protection ; exécuter les recettes en groupes sur bases et instances de test distinctes. Le dernier groupe ne réutilise aucun compte ni base du premier.
