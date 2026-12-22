/**
 * Page publique d'un lien de consultation de la Planche (cas 4 du catalogue des extensions, étape 7d : D11-F18-018 ;
 * maquette `analyses/catalogue-extensions/cas-4/maquettes/etape-7-hote.png`, quart 7d, téléphone) : `/consultation/:jeton`,
 * sans compte. Copie figée, lecture seule : nom et date de la version toujours visibles, scènes, vue 3D, barre Orbiter /
 * Mesurer / Cadrer. La mesure (si le lien la permet) prend deux points accrochés ; « ≈ » quand la valeur affichée est
 * arrondie. Rien n'est écrit : aucune commande d'édition, aucun appel autre que la lecture du lien.
 */
import { lireModelePlanche, type Modele } from "@parcours/sandbox-planche-model";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "react-router-dom";
import { t } from "../messages";
import { DossierPublic } from "../planche/planche-c3-consultation";
import { versionFigee } from "../planche/panneau-consultations";
import { adressesTexturesConsultation, lireConsultation, lireTextureConsultation } from "../planche/consultations-client";
import { creerResolveurTextures } from "../planche/textures-servies";
import { VueConsultation } from "./VueConsultation";
import "../sandbox.css";
import "./page-consultation.css";

type Etat = { genre: "chargement" } | { genre: "indisponible" } | { genre: "pret"; nom: string; creeLe: string; mesure: boolean; modele: Modele };

export function PageConsultation() {
  const { jeton = "" } = useParams();
  const [etat, setEtat] = useState<Etat>({ genre: "chargement" });

  useEffect(() => {
    let annule = false;
    lireConsultation(jeton)
      .then((c) => {
        const modele = lireModelePlanche(c.modele);
        if (annule) return;
        setEtat(modele ? { genre: "pret", nom: c.nom, creeLe: c.creeLe, mesure: c.mesure, modele } : { genre: "indisponible" });
      })
      .catch(() => { if (!annule) setEtat({ genre: "indisponible" }); });
    return () => { annule = true; };
  }, [jeton]);

  // (F12, lot 5c) Textures trop grandes pour voyager dans le dessin : servies par le lien, sans compte.
  const textures = useMemo(() => creerResolveurTextures({ lire: (e) => lireTextureConsultation(jeton, e), maintenant: () => Date.now(), adresses: adressesTexturesConsultation(jeton) }), [jeton]);

  if (etat.genre === "chargement") return <main className="consultation consultation-attente" data-consultation="chargement"><p>{t("consultation.chargement")}</p></main>;
  if (etat.genre === "indisponible")
    return (
      <main className="consultation consultation-attente" data-consultation="indisponible">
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
      dossier={<DossierPublic key={jeton} modele={etat.modele} creeLe={etat.creeLe} />}
    />
  );
}
