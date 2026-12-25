/**
 * Page publique d'un lien de consultation de la Planche (cas 4 du catalogue des extensions, étape 7d : D11-F18-018 ;
 * maquette `analyses/catalogue-extensions/cas-4/maquettes/etape-7-hote.png`, quart 7d, téléphone) : `/consultation/:jeton`,
 * sans compte. Copie figée, lecture seule : nom et date de la version toujours visibles, scènes, vue 3D, barre Orbiter /
 * Mesurer / Cadrer. La mesure (si le lien la permet) prend deux points accrochés ; « ≈ » quand la valeur affichée est
 * arrondie. Rien n'est écrit : aucune commande d'édition, aucun appel autre que la lecture du lien.
 */
import { useMemo } from "react";
import { useParams } from "react-router-dom";
import { t } from "../messages";
import { useLectureC5 } from "../planche/planche-c3-c5-lecture";
import { DossierPublic } from "../planche/planche-c3-consultation";
import { versionFigee } from "../planche/panneau-consultations";
import { adressesTexturesConsultation, lireTextureConsultation } from "../planche/consultations-client";
import { creerResolveurTextures } from "../planche/textures-servies";
import { VueConsultation } from "./VueConsultation";
import "../sandbox.css";
import "./page-consultation.css";

export function PageConsultation() {
  const { jeton = "" } = useParams();
  return <Lecture key={jeton} jeton={jeton} />;
}

function Lecture({ jeton }: { jeton: string }) {
  const { etat, panneau, purge } = useLectureC5(jeton);

  // (F12, lot 5c) Textures trop grandes pour voyager dans le dessin : servies par le lien, sans compte.
  const textures = useMemo(() => creerResolveurTextures({ lire: (e) => lireTextureConsultation(jeton, e), maintenant: () => Date.now(), adresses: adressesTexturesConsultation(jeton) }), [jeton]);

  if (etat.genre === "chargement") return <main className="consultation consultation-attente" data-consultation="chargement"><p>{t("consultation.chargement")}</p></main>;
  if (etat.genre === "indisponible")
    return (
      <main className="consultation consultation-attente" data-consultation="indisponible" data-purge-c5={purge}>
        {purge === "double-echec" && <p role="alert">La copie et son marqueur local n’ont pas pu être supprimés. La lecture est bloquée.</p>}
        {purge === "echec" && <p role="alert">La copie locale est bloquée. Sa suppression a échoué.</p>}
        <h1>{t("consultation.indisponible")}</h1>
        <p>{t("consultation.indisponible.aide")}</p>
      </main>
    );
  return (
    <VueConsultation
      nom={etat.nom}
      mention={t("consultation.version", { date: versionFigee(etat.creeLe) })}
      mesure={etat.mesure}
      modele={etat.modele}
      textures={textures}
      dossier={(reperer) => (
        <>
          {panneau}
          <DossierPublic reperer={reperer} modele={etat.modele} creeLe={etat.creeLe} />
        </>
      )}
    />
  );
}
