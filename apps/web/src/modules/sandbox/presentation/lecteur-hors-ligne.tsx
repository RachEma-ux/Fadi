/**
 * Lecteur de la présentation hors ligne (cas 4, lot C2, volet P, étape 5, point 61) : point d'entrée construit à part
 * (`scripts/construire-lecteur-hors-ligne.mjs`, script unique sans import) et embarqué dans le fichier .html remis en
 * main propre. Il lit la publication figée posée dans la page (`#fadi-publication`) et ouvre le lecteur de l'étape 3 :
 * aucun réseau, aucun compte, rien n'est écrit.
 */
import { controlerPublication, versionLecteur, LARGEUR_TELEPHONE, type PublicationPresentation } from "@parcours/sandbox-planche-model";
import { createRoot } from "react-dom/client";
import { t } from "../messages";
import { ambianceDePublication, LecteurPresentation } from "../planche/lecteur-presentation";
import { depuisBase64 } from "../planche/presentations-client";

const donnees = document.getElementById("fadi-publication")?.textContent ?? "";
const racine = document.getElementById("fadi-racine");
let publication: unknown = null;
try {
  publication = JSON.parse(donnees);
} catch {
  publication = null;
}
if (racine) {
  if (controlerPublication(publication) !== null) {
    racine.setAttribute("data-planche-hors-ligne", "illisible");
    racine.textContent = t("planche.publication.page.indisponible.titre");
  } else {
    const p = publication as PublicationPresentation;
    const tactile = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
    racine.setAttribute("data-planche-hors-ligne", "pret");
    createRoot(racine).render(
      <LecteurPresentation
        charger={(v) => Promise.resolve(depuisBase64(p.scenes[v]))}
        versionInitiale={versionLecteur({ largeur: window.innerWidth, tactile })}
        telephone={window.innerWidth < LARGEUR_TELEPHONE}
        ambiance={ambianceDePublication(p)}
        onQuitter={() => window.location.reload()}
      />,
    );
  }
}
