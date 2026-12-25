/**
 * Partager une carte GeoData, un jeu de contexte ou une collection avec des membres choisis d'un de ses projets, en lecture
 * (GEO-604, GEO-480, GEO-619). Le volet « Partager » de GeoData et la ligne du contenu dans « Contenus du projet » montrent la même liste.
 *
 * Seules des personnes qui ont déjà accès au projet sont proposées : ni adresse à saisir, ni invitation, ni lien public.
 * Le destinataire ouvre le contenu depuis le projet ; il n'en reçoit que les couches publiques, sans cadrage ni centre. Une
 * collection n'ouvre aucune de ses cartes : chacune garde son propre partage.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Icon } from "../../components/Icon";
import { apiRequest, ApiError, type Project } from "../../lib/api";
import { LOCALE } from "../../lib/i18n";
import { lirePartage, partager, retirerPartage, type APartager, type GenrePartage, type MembreDuPartage } from "./client";
import { etendue, ICONES } from "./textes";
import "./projet-contenus.css";

const messageDe = (e: unknown) => (e instanceof ApiError && e.serverMessage ? e.serverMessage : "L’opération n’a pas abouti. Vérifiez la connexion, puis réessayez.");
const jour = (iso: string) => new Date(iso).toLocaleDateString(LOCALE, { timeZone: "Europe/Zurich", day: "numeric", month: "short", year: "numeric" });
const ROLES: Readonly<Record<string, string>> = { proprietaire: "Propriétaire du projet", editeur: "Éditeur du projet", lecteur: "Lecteur du projet" };
const peutPartager = (p: Pick<Project, "role">) => p.role === "proprietaire" || p.role === "editeur";

interface Textes { fait: string; ferme(nom: string): string; sansProjet: string; visible: string; cache: string; ensuite: string }
const TEXTES: Record<GenrePartage, Textes> = {
  carte: {
    fait: "Carte partagée. Cette personne la trouve dans « Contenus du projet ».", ferme: (nom) => `Accès fermé : ${nom} ne peut plus ouvrir la carte.`,
    sansProjet: "Vous n’avez aucun projet où partager cette carte. Elle ne se partage qu’avec les membres d’un projet.",
    visible: "La personne voit le nom et les couches publiques de la dernière version enregistrée, en lecture seule.",
    cache: "Jamais montrés : le cadrage enregistré, vos sites privés, vos zones d’étude et vos couches privées.",
    ensuite: "Un accès retiré ferme la carte à la prochaine ouverture. Une carte déjà ouverte garde ses couches publiques à l’écran jusqu’à ce que la personne la quitte.",
  },
  jeu: {
    fait: "Jeu de contexte partagé. Cette personne le trouve dans « Contenus du projet ».", ferme: (nom) => `Accès fermé : ${nom} ne peut plus ouvrir le jeu de contexte.`,
    sansProjet: "Vous n’avez aucun projet où partager ce jeu de contexte. Il ne se partage qu’avec les membres d’un projet.",
    visible: "La personne voit le nom tel que vous l’avez écrit, même s’il cite un lieu, la taille du carré (une zone dessinée n’est pas montrée), les couches publiques, leurs plafonds et leurs filtres, en lecture seule.",
    cache: "Jamais montrés : le centre du jeu, le site, les objets lus et vos couches privées.",
    ensuite: "Un accès retiré ferme le jeu de contexte à la prochaine lecture.",
  },
  collection: {
    fait: "Collection partagée. Cette personne la trouve dans « Contenus du projet ».", ferme: (nom) => `Accès fermé : ${nom} ne peut plus ouvrir la collection.`,
    sansProjet: "Vous n’avez aucun projet où partager cette collection. Elle ne se partage qu’avec les membres d’un projet.",
    visible: "La personne voit le titre tel que vous l’avez écrit, même s’il cite un lieu, et les cartes que vous lui avez déjà partagées dans ce projet, en lecture seule.",
    cache: "La description n’est pas transmise. Partager la collection ne partage aucune carte : les autres sont seulement comptées, sans leur nom.",
    ensuite: "Un accès retiré ferme la collection à la prochaine lecture. Les cartes partagées une à une le restent.",
  },
};

export function Partager({ genre, id, nom }: APartager & { nom: string }) {
  const contenu: APartager = { genre, id };
  const q = useQuery({ queryKey: ["projet-contenus", "projets"], queryFn: () => apiRequest<Project[]>("/projects"), staleTime: 0, gcTime: 0 });
  const [choisi, setChoisi] = useState<string | null>(null);
  const projets = q.data ?? [];
  // Un projet où le compte ne peut plus écrire reste atteint par « Aussi partagée » : retirer un accès y est encore possible.
  const partageables = projets.filter((p) => peutPartager(p) || p.id === choisi);
  const projet = projets.find((p) => p.id === choisi) ?? partageables[0];
  return (
    <div className="pc pc-volet" data-partage-carte={id} data-partage-genre={genre}>
      <p className="pc-partage-nom"><Icon name={ICONES[genre]} size={18} /><strong translate="no">{nom}</strong></p>
      {q.isPending && <p role="status">Chargement…</p>}
      {q.isError && <p className="pc-erreur" role="alert">{messageDe(q.error)}</p>}
      {q.data && !projet && <p role="status">{TEXTES[genre].sansProjet}</p>}
      {projet && (
        <>
          <label className="pc-champ"><span>Projet</span>
            <select value={projet.id} onChange={(e) => setChoisi(e.target.value)} translate="no" data-partage-projet>
              {partageables.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <PartageDansProjet key={projet.id} projet={projet.id} contenu={contenu} peutEcrire={peutPartager(projet)} projets={projets} onProjet={setChoisi} />
        </>
      )}
    </div>
  );
}

/** Accès en cours, puis membres à qui partager, pour un contenu et un projet. */
export function PartageDansProjet({ projet, contenu, peutEcrire, projets = [], onProjet }: {
  projet: string; contenu: APartager; peutEcrire: boolean; projets?: readonly Pick<Project, "id" | "name">[]; onProjet?(id: string): void;
}) {
  const client = useQueryClient();
  const cle = ["projet-contenus", projet, "partage", contenu.genre, contenu.id];
  const t = TEXTES[contenu.genre];
  const q = useQuery({ queryKey: cle, queryFn: () => lirePartage(projet, contenu), staleTime: 0, gcTime: 0 });
  const [occupe, setOccupe] = useState<string | null>(null);
  const [annonce, setAnnonce] = useState<{ erreur: boolean; texte: string } | null>(null);

  async function agir(m: MembreDuPartage, f: () => Promise<void>, fait: string) {
    if (occupe) return;
    setOccupe(m.compte);
    setAnnonce(null);
    try {
      await f();
      setAnnonce({ erreur: false, texte: fait });
    } catch (e) {
      setAnnonce({ erreur: true, texte: messageDe(e) });
    } finally {
      await client.invalidateQueries({ queryKey: ["projet-contenus", projet] });
      setOccupe(null);
    }
  }

  if (q.isError) return <div><p className="pc-erreur" role="alert">{messageDe(q.error)}</p><button type="button" className="pc-bouton" onClick={() => void q.refetch()}>Réessayer</button></div>;
  if (!q.data) return <p role="status">Chargement…</p>;
  const { membres, tous, ailleurs, empechement, situees, cartes = [] } = q.data;
  const avec = membres.filter((m) => m.accordeLe), sans = membres.filter((m) => !m.accordeLe);
  const nomme = (id: string) => projets.find((p) => p.id === id)?.name;
  const autres = onProjet ? ailleurs.flatMap((a) => { const n = nomme(a.projet); return n ? [{ ...a, nom: n }] : []; }) : [];
  return (
    <div className="pc-partage" data-partage-pret>
      {annonce && <p className={annonce.erreur ? "pc-erreur" : "pc-fait"} role={annonce.erreur ? "alert" : "status"} data-partage-annonce><Icon name={annonce.erreur ? "close" : "check"} size={16} /><span>{annonce.texte}</span></p>}
      <h3>Accès en cours</h3>
      {tous && <p className="pc-partage-tous" data-partage-tous><Icon name="members" size={16} /><span>Tous les membres du projet la voient déjà. Pour la limiter, choisissez « Ne plus montrer » dans les contenus du projet.</span></p>}
      {avec.length ? (
        <ul>
          {avec.map((m) => (
            <li key={m.compte} data-partage-acces={m.compte}>
              <span><span translate="no">{m.nom}</span><small><span>Lecture seule</span> · <span>{`depuis le ${jour(m.accordeLe!)}`}</span></small></span>
              <button type="button" className="pc-bouton" disabled={occupe !== null} onClick={() => void agir(m, () => retirerPartage(projet, contenu, m.compte), t.ferme(m.nom))} aria-label={`Retirer l’accès de ${m.nom}`} data-partage-retirer><Icon name="close" size={16} />Retirer</button>
            </li>
          ))}
        </ul>
      ) : !tous && <p data-partage-vide>{contenu.genre === "jeu" ? "Privé : visible de vous uniquement." : "Privée : visible de vous uniquement."}</p>}
      {cartes.length > 0 && (
        <div className="pc-partage-cartes" data-partage-cartes>
          <h3>Cartes de la collection dans ce projet</h3>
          <ul>{cartes.map((k, i) => <li key={i}><span><span translate="no">{k.nom}</span><small>{k.tous ? "Montrée à tous les membres" : k.partages ? `Partagée avec ${k.partages} personne${k.partages > 1 ? "s" : ""}` : "Non partagée : ouvrez-la, puis « Partager »"}</small></span></li>)}</ul>
        </div>
      )}
      {autres.length > 0 && (
        <div className="pc-partage-ailleurs">
          <h3>{contenu.genre === "jeu" ? "Aussi partagé dans" : "Aussi partagée dans"}</h3>
          {autres.map((a) => <button key={a.projet} type="button" className="pc-bouton" onClick={() => onProjet!(a.projet)} data-partage-ailleurs={a.projet}><span translate="no">{a.nom}</span> <span>{a.personnes === null ? "(tous les membres)" : `(${a.personnes} personne${a.personnes > 1 ? "s" : ""})`}</span></button>)}
        </div>
      )}
      {peutEcrire && (
        <>
          <h3>Partager avec un membre du projet</h3>
          {empechement && <p className="pc-erreur" role="alert" data-partage-empechement>{empechement.message}</p>}
          {!empechement && situees.length > 0 && (
            <div className="pc-alerte" role="status">
              <strong>Ces couches publiques se limitent aux abords d’un lieu : elles révèlent la position du site.</strong>
              <ul>{situees.map((s) => <li key={s.titre}><span><span translate="no">{s.titre}</span> <span>{`(${etendue(s.km)})`}</span></span></li>)}</ul>
            </div>
          )}
          {sans.length ? (
            <ul>
              {sans.map((m) => (
                <li key={m.compte} data-partage-membre={m.compte}>
                  <span><span translate="no">{m.nom}</span><small>{ROLES[m.role] ?? "Membre du projet"}</small></span>
                  <button type="button" className="pc-bouton" disabled={occupe !== null || empechement !== null} onClick={() => void agir(m, () => partager(projet, contenu, m.compte), t.fait)} aria-label={`Partager avec ${m.nom}`} data-partage-donner><Icon name="plus" size={16} />Partager</button>
                </li>
              ))}
            </ul>
          ) : <p role="status">{membres.length ? "Tous les membres ont déjà un accès." : "Ce projet n’a aucun autre membre."}</p>}
        </>
      )}
      <ul className="pc-partage-regles">
        <li className="pc-oui"><Icon name="check" size={16} /><span>{t.visible}</span></li>
        <li className="pc-non"><Icon name="close" size={16} /><span>{t.cache}</span></li>
        <li className="pc-non"><Icon name="lock" size={16} /><span>Le partage hors des membres d’un projet n’est pas ouvert : ni invitation, ni lien public.</span></li>
      </ul>
      <p className="pc-genre">{t.ensuite}</p>
    </div>
  );
}
