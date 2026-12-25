/**
 * Page d'une présentation 3D publiée (cas 4, lot C2, volet P, étape 5 ; maquette `C2-Presentation/maquettes/p5/
 * c2-p5b-lien-telephone.png`, point 61) : `/presentation/:jeton`. Le lien ne s'ouvre que pour un compte connecté,
 * propriétaire ou membre actif d'une organisation du propriétaire. Sans session : « Présentation réservée » et
 * connexion, sans rien montrer du projet ; refusée, révoquée, échue ou inconnue : « Présentation indisponible », sans dire
 * laquelle. Ouverte : le lecteur de l'étape 3 sur la copie figée. Rien n'est écrit.
 */
import { LARGEUR_TELEPHONE, versionLecteur, type PublicationPresentation } from "@parcours/sandbox-planche-model";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { t } from "../messages";
import { ambianceDePublication, LecteurPresentation } from "../planche/lecteur-presentation";
import { depuisBase64, ErreurPresentation, lirePresentation } from "../planche/presentations-client";
import "../sandbox.css";
import "./page-presentation.css";

type Etat = { genre: "chargement" } | { genre: "connexion" } | { genre: "indisponible" } | { genre: "non_montrable" } | { genre: "erreur" } | { genre: "pret"; publication: PublicationPresentation };

function Message({ etat, titre, texte, pied, action }: { etat: string; titre: string; texte: string; pied?: string; action?: { libelle: string; vers: string } }) {
  return (
    <main className="presentation-page" data-presentation-page={etat}>
      <div className="presentation-page-marque">Fadi</div>
      <h1>{titre}</h1>
      <p>{texte}</p>
      {action && (
        <Link className="presentation-page-bouton" to={action.vers}>
          {action.libelle}
        </Link>
      )}
      {pied && <p className="presentation-page-pied">{pied}</p>}
    </main>
  );
}

export function PagePresentation() {
  const { jeton = "" } = useParams();
  const navigate = useNavigate();
  const [etat, setEtat] = useState<Etat>({ genre: "chargement" });

  useEffect(() => {
    let annule = false;
    lirePresentation(jeton)
      .then((l) => { if (!annule) setEtat({ genre: "pret", publication: l.publication }); })
      .catch((e: unknown) => {
        if (annule) return;
        const code = e instanceof ErreurPresentation ? e.code : "";
        setEtat({ genre: code === "connexion" ? "connexion" : code === "indisponible" || code === "non_montrable" ? code : "erreur" });
      });
    return () => { annule = true; };
  }, [jeton]);

  if (etat.genre === "chargement") return <Message etat="chargement" titre={t("planche.publication.page.chargement")} texte="" />;
  if (etat.genre === "connexion")
    return (
      <Message
        etat="connexion"
        titre={t("planche.publication.page.reservee.titre")}
        texte={t("planche.publication.page.reservee.texte")}
        pied={t("planche.publication.page.reservee.pied")}
        action={{ libelle: t("planche.publication.page.connecter"), vers: `/connexion?returnTo=${encodeURIComponent(`/presentation/${jeton}`)}` }}
      />
    );
  if (etat.genre === "indisponible")
    return <Message etat="indisponible" titre={t("planche.publication.page.indisponible.titre")} texte={t("planche.publication.page.indisponible.texte")} pied={t("planche.publication.page.indisponible.pied")} action={{ libelle: t("planche.publication.page.accueil"), vers: "/accueil" }} />;
  if (etat.genre === "non_montrable") return <Message etat="non_montrable" titre={t("planche.publication.page.indisponible.titre")} texte={t("planche.publication.page.non-montrable")} action={{ libelle: t("planche.publication.page.accueil"), vers: "/accueil" }} />;
  if (etat.genre === "erreur") return <Message etat="erreur" titre={t("planche.publication.page.indisponible.titre")} texte={t("planche.publication.page.erreur")} />;
  const p = etat.publication;
  const tactile = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  return (
    <div className="sandbox-planche presentation-page-lecteur" data-presentation-page="pret">
      <LecteurPresentation
        charger={(v) => Promise.resolve(depuisBase64(p.scenes[v]))}
        versionInitiale={versionLecteur({ largeur: window.innerWidth, tactile })}
        telephone={window.innerWidth < LARGEUR_TELEPHONE}
        ambiance={ambianceDePublication(p)}
        onQuitter={() => navigate("/accueil")}
      />
    </div>
  );
}
