/**
 * Contenu montré par un autre membre du projet : `/projets/:projectId/contenus/:contenuId/:genre`, en lecture seule. Le
 * serveur a déjà retiré la position ; la page n'a rien à cacher elle-même.
 *
 * La Planche, la présentation, le jeu de contexte et la collection restent à l'écran : la page redemande régulièrement, et au retour dans l'onglet, si le
 * contenu est toujours montré. « Ne plus montrer », « Détacher » ou la perte de l'accès au projet ferment ainsi un onglet
 * déjà ouvert à la lecture suivante. Serveur injoignable : on ne sait pas, l'affichage reste. Rien n'est conservé dans le
 * navigateur. Une carte s'ouvre dans GeoData, qui n'a que des couches publiques à y montrer.
 */
import { LARGEUR_TELEPHONE, lireModelePlanche, versionLecteur } from "@parcours/sandbox-planche-model";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { ApiError } from "../../lib/api";
import { LOCALE } from "../../lib/i18n";
import { VueConsultation } from "../sandbox/consultation/VueConsultation";
import { ambianceDePublication, LecteurPresentation } from "../sandbox/planche/lecteur-presentation";
import { depuisBase64 } from "../sandbox/planche/presentations-client";
import { lireCarteMontree, lireCollectionPartagee, lireJeuPartage, lireEtat, lirePlancheMontree, lirePresentationMontree } from "./client";
import "../sandbox/sandbox.css";
import "../sandbox/presentation/page-presentation.css";
import "./projet-contenus.css";

/** Délai entre deux vérifications d'un contenu ouvert. */
const VERIFICATION_MS = 20_000;
/** Refus du serveur (et non une panne) : le contenu n'est pas, ou plus, à montrer. */
const refuse = (e: unknown): e is ApiError => e instanceof ApiError && [401, 403, 404, 409].includes(e.status);
/** Lecture d'un contenu : jamais reprise d'un cache, jamais rejouée après un refus. */
const LECTURE = { gcTime: 0, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false, retry: (n: number, e: Error) => !refuse(e) && n < 2 } as const;

function Message({ projectId, erreur }: { projectId: string; erreur: unknown }) {
  const indisponible = refuse(erreur);
  return (
    <main className="consultation consultation-attente" data-contenu-page={indisponible ? "indisponible" : "erreur"}>
      <h1>{indisponible ? "Contenu indisponible" : "Lecture impossible"}</h1>
      <p role="alert">{indisponible && erreur.serverMessage ? erreur.serverMessage : indisponible ? "Ce contenu n’est plus montré aux membres du projet." : "Le serveur est injoignable. Réessayez plus tard."}</p>
      <p><Link to={`/projets/${projectId}`}>Retour au projet</Link></p>
    </main>
  );
}
const Chargement = () => <main className="consultation consultation-attente" data-contenu-page="chargement"><p role="status">Chargement…</p></main>;

export function PageContenu() {
  const { projectId = "", contenuId = "", genre = "" } = useParams();
  const cle = ["contenu-montre", projectId, contenuId];
  const etat = useQuery({
    queryKey: [...cle, "etat"], queryFn: () => lireEtat(projectId, contenuId), enabled: genre !== "carte",
    gcTime: 0, staleTime: 0, refetchInterval: (q) => (refuse(q.state.error) ? false : VERIFICATION_MS), refetchOnWindowFocus: "always", retry: LECTURE.retry,
  });
  if (refuse(etat.error)) return <Message projectId={projectId} erreur={etat.error} />;
  if (genre === "planche") return <PlancheMontree projectId={projectId} contenuId={contenuId} />;
  if (genre === "carte") return <CarteMontree projectId={projectId} contenuId={contenuId} />;
  if (genre === "presentation") return <PresentationMontree projectId={projectId} contenuId={contenuId} />;
  if (genre === "jeu") return <JeuPartage projectId={projectId} contenuId={contenuId} />;
  if (genre === "collection") return <CollectionPartagee projectId={projectId} contenuId={contenuId} />;
  return <Navigate to={`/projets/${projectId}`} replace />;
}

type Ids = { projectId: string; contenuId: string };

function PlancheMontree({ projectId, contenuId }: Ids) {
  const q = useQuery({ queryKey: ["contenu-montre", projectId, contenuId, "planche"], queryFn: () => lirePlancheMontree(projectId, contenuId), ...LECTURE });
  const modele = useMemo(() => (q.data ? lireModelePlanche(q.data.modele) : null), [q.data]);
  if (q.isError) return <Message projectId={projectId} erreur={q.error} />;
  if (!q.data) return <Chargement />;
  if (!modele) return <Message projectId={projectId} erreur={new ApiError(409, "illisible", "Le dessin rangé de cette Planche est illisible.")} />;
  const date = new Date(q.data.modifieLe).toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" });
  return <VueConsultation nom={q.data.nom} mention={`Lecture seule, version enregistrée le ${date}`} mesure modele={modele} retour={<Link className="pc-retour" to={`/projets/${projectId}`} data-contenu-retour>Retour au projet</Link>} />;
}

function CarteMontree({ projectId, contenuId }: Ids) {
  const q = useQuery({ queryKey: ["contenu-montre", projectId, contenuId, "carte"], queryFn: () => lireCarteMontree(projectId, contenuId), ...LECTURE });
  if (q.isError) return <Message projectId={projectId} erreur={q.error} />;
  return q.data ? <Navigate to={{ pathname: "/geodata", hash: q.data.fragment }} replace /> : <Chargement />;
}

function PresentationMontree({ projectId, contenuId }: Ids) {
  const navigate = useNavigate();
  const q = useQuery({ queryKey: ["contenu-montre", projectId, contenuId, "presentation"], queryFn: () => lirePresentationMontree(projectId, contenuId), ...LECTURE });
  if (q.isError) return <Message projectId={projectId} erreur={q.error} />;
  if (!q.data) return <Chargement />;
  const p = q.data.publication;
  const tactile = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
  return (
    <div className="sandbox-planche presentation-page-lecteur" data-contenu-page="presentation">
      <LecteurPresentation
        charger={(v) => Promise.resolve(depuisBase64(p.scenes[v]))}
        versionInitiale={versionLecteur({ largeur: window.innerWidth, tactile })}
        telephone={window.innerWidth < LARGEUR_TELEPHONE}
        ambiance={ambianceDePublication(p)}
        onQuitter={() => navigate(`/projets/${projectId}`)}
      />
    </div>
  );
}

const nombre = (n: number) => n.toLocaleString("fr-FR", { maximumFractionDigits: 0 });

function JeuPartage({ projectId, contenuId }: Ids) {
  const q = useQuery({ queryKey: ["contenu-montre", projectId, contenuId, "jeu"], queryFn: () => lireJeuPartage(projectId, contenuId), ...LECTURE });
  if (q.isError) return <Message projectId={projectId} erreur={q.error} />;
  if (!q.data) return <Chargement />;
  const { nom, coteM, couches, privees, fragment } = q.data;
  return (
    <main className="panel pc pc-lecture" data-contenu-page="jeu">
      <p className="pc-genre">Jeu de contexte, lecture seule</p>
      <h1 translate="no">{nom}</h1>
      <p data-contenu-jeu-bornage>{coteM === null ? "Zone dessinée, non montrée." : `Carré de ${nombre(coteM)} m de côté, autour d’un lieu qui n’est pas montré.`}</p>
      <h2>Couches</h2>
      <ul>
        {couches.map((c, i) => (
          <li key={i} data-contenu-jeu-couche>
            <strong translate="no">{c.titre}</strong>
            <small>{`Plafond : ${nombre(c.plafond)} objets`}</small>
            {c.filtre && <small><span>Filtre :</span> <span translate="no">{c.filtre.propriete}</span> {c.filtre.valeurs.length ? <span translate="no">{`(${c.filtre.valeurs.join(", ")})`}</span> : <span>{`(${c.filtre.nombre} valeur${c.filtre.nombre > 1 ? "s" : ""}, non montrée${c.filtre.nombre > 1 ? "s" : ""})`}</span>}</small>}
          </li>
        ))}
      </ul>
      {privees > 0 && <p className="pc-genre">{`${privees} couche${privees > 1 ? "s" : ""} non publique${privees > 1 ? "s" : ""}, non montrée${privees > 1 ? "s" : ""}`}</p>}
      <div className="pc-actions">
        {fragment && <Link className="pc-bouton pc-principal" to={{ pathname: "/geodata", hash: fragment }} data-contenu-jeu-geodata>Voir les couches dans GeoData</Link>}
        <Link className="pc-bouton" to={`/projets/${projectId}`} data-contenu-retour>Retour au projet</Link>
      </div>
    </main>
  );
}

function CollectionPartagee({ projectId, contenuId }: Ids) {
  // Relue au retour dans l'onglet : une carte retirée entre-temps ne reste pas nommée.
  const q = useQuery({ queryKey: ["contenu-montre", projectId, contenuId, "collection"], queryFn: () => lireCollectionPartagee(projectId, contenuId), ...LECTURE, staleTime: 0, refetchInterval: VERIFICATION_MS, refetchOnWindowFocus: "always" });
  if (refuse(q.error) || (q.isError && !q.data)) return <Message projectId={projectId} erreur={q.error} />;
  if (!q.data) return <Chargement />;
  const { nom, cartes, autres } = q.data;
  return (
    <main className="panel pc pc-lecture" data-contenu-page="collection">
      <p className="pc-genre">Collection de cartes, lecture seule</p>
      <h1 translate="no">{nom}</h1>
      <h2>Cartes</h2>
      {cartes.length ? (
        <ol>
          {cartes.map((k) => (
            <li key={k.id} data-contenu-collection-carte={k.id}>
              <strong translate="no">{k.nom}</strong>
              <Link className="pc-bouton" to={`/projets/${encodeURIComponent(projectId)}/contenus/${encodeURIComponent(k.id)}/carte`}>Ouvrir</Link>
            </li>
          ))}
        </ol>
      ) : <p role="status">Aucune carte de cette collection n’est partagée dans ce projet.</p>}
      {autres > 0 && <p className="pc-genre" data-contenu-collection-autres>{`${autres} carte${autres > 1 ? "s" : ""} non partagée${autres > 1 ? "s" : ""} par son auteur`}</p>}
      <div className="pc-actions"><Link className="pc-bouton" to={`/projets/${projectId}`} data-contenu-retour>Retour au projet</Link></div>
    </main>
  );
}
