/**
 * « Contenus du projet » (page d'un projet ; maquette `analyses/projet-contenus/`) : ouvrir la Planche, la carte, le site,
 * la présentation et l'étude rattachés, sans les chercher dans chaque module.
 *
 * Un contenu rattaché reste privé : celui d'un autre n'est que compté. Détacher ne supprime rien.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { ApiError } from "../../lib/api";
import { LOCALE } from "../../lib/i18n";
import { detacher, GENRES, lireCandidats, lireContenus, rattacher, type Contenu, type GenreRattachable } from "./client";
import { adresse, DETACHES, detail, etatDe, ICONES, LIBELLES, resume, textePrive, VIDES } from "./textes";
import "./projet-contenus.css";

const jour = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(LOCALE, { day: "numeric", month: "short", year: "numeric" }) : null);
const messageDe = (e: unknown) => (e instanceof ApiError && e.serverMessage ? e.serverMessage : "L’opération n’a pas abouti. Réessayez lorsque le serveur sera joignable.");
const RATTACHABLES: readonly { genre: GenreRattachable; libelle: string }[] = [{ genre: "planche", libelle: "Planche" }, { genre: "carte", libelle: "Carte" }, { genre: "site", libelle: "Site" }, { genre: "presentation", libelle: "Présentation" }];

export function ContenusDuProjet({ projectId, peutEcrire }: { projectId: string; peutEcrire: boolean }) {
  const client = useQueryClient();
  const cle = ["projet-contenus", projectId];
  const q = useQuery({ queryKey: cle, queryFn: () => lireContenus(projectId), refetchOnMount: "always" });
  const [choix, setChoix] = useState(false);
  const [detache, setDetache] = useState<Contenu | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  async function agir(f: () => Promise<void>, ensuite?: () => void) {
    if (occupe) return;
    setOccupe(true);
    setErreur(null);
    try {
      await f();
      ensuite?.();
    } catch (e) {
      setErreur(messageDe(e));
    } finally {
      await client.invalidateQueries({ queryKey: cle });
      setOccupe(false);
    }
  }

  const c = q.data;
  if (!c) {
    if (q.isPending && q.fetchStatus === "fetching") return null;
    return (
      <section className="panel pc pc-indisponible" data-projet-contenus="indisponible">
        <h2>Contenus du projet</h2>
        <p role="status">La liste des contenus n’a pas pu être lue.</p>
        <button type="button" className="pc-bouton" onClick={() => void q.refetch()}>Réessayer</button>
      </section>
    );
  }
  const auteur = peutEcrire || c.contenus.some((x) => x.mien);
  const lignes = GENRES.flatMap((g): ReactNode[] => {
    const liste = c.contenus.filter((x) => x.genre === g);
    const prives = c.prives[g];
    return [
      ...liste.map((x) => (
        <Ligne key={x.id} projectId={projectId} contenu={x} occupe={occupe}
          onDetacher={() => void agir(() => detacher(projectId, x.id), () => setDetache(x))} />
      )),
      ...(prives ? [
        <li key={`prive-${g}`} className="pc-ligne" data-contenu-prive={g}>
          <Icon name={ICONES[g]} size={22} />
          <div className="pc-texte"><span className="pc-genre">{LIBELLES[g]}</span><strong>{textePrive(g, prives)}</strong><span className="pc-etat"><Icon name="lock" size={15} /><span>Non montré par son auteur : ni nom, ni contenu, ni position.</span></span></div>
        </li>,
      ] : []),
      ...(auteur && !liste.length && !prives ? [
        <li key={`vide-${g}`} className="pc-ligne pc-vide"><Icon name={ICONES[g]} size={22} /><div className="pc-texte"><span className="pc-genre">{LIBELLES[g]}</span><span>{VIDES[g]}</span></div></li>,
      ] : []),
    ];
  });
  const nbPrives = Object.values(c.prives).reduce((a, b) => a + b, 0);
  return (
    <details className="panel pc" data-projet-contenus="pret">
      <summary>
        <Icon name="attach" size={22} />
        <h2>Contenus du projet</h2>
        <small data-projet-contenus-resume>{resume(c).map((x, i) => <span key={i}>{x}</span>)}</small>
        <Icon name="chevron-down" size={20} />
      </summary>
      {detache && (
        <div className="pc-note" role="status">
          <Icon name="detach" size={16} /><span>{DETACHES[detache.genre]}</span>
          {peutEcrire && detache.present && detache.cible !== null && <button type="button" className="pc-bouton" disabled={occupe} onClick={() => void agir(() => rattacher(projectId, detache.genre, detache.cible!), () => setDetache(null))} data-contenu-rattacher-de-nouveau>Rattacher de nouveau</button>}
        </div>
      )}
      {erreur && <p className="pc-erreur" role="alert">{erreur}</p>}
      {lignes.length ? <ul>{lignes}</ul> : <p className="pc-pied">Aucun contenu rattaché à ce projet.</p>}
      {choix && peutEcrire && <Rattachement projectId={projectId} occupe={occupe} onRattacher={(genre, cible) => void agir(() => rattacher(projectId, genre, cible), () => { setDetache(null); setChoix(false); })} />}
      {peutEcrire ? (
        <div className="pc-pied">
          <button type="button" className="pc-bouton" aria-expanded={choix} onClick={() => setChoix((v) => !v)} data-contenu-rattacher><Icon name="attach" size={16} />Rattacher un contenu</button>
          <span><span>{`${c.membres} membre${c.membres > 1 ? "s" : ""}`}</span>{c.role === "proprietaire" && <> · <Link to={`/projets/${projectId}?module=collaboration`}>Inviter un membre</Link></>}</span>
        </div>
      ) : nbPrives > 0 && <div className="pc-pied"><span>Pour en voir plus, demandez au propriétaire de montrer le contenu.</span></div>}
    </details>
  );
}

function Ligne({ projectId, contenu: x, occupe, onDetacher }: {
  projectId: string; contenu: Contenu; occupe: boolean; onDetacher(): void;
}) {
  const texte = x.mien ? detail(x, jour(x.date)) : "";
  return (
    <li className="pc-ligne" data-contenu={x.genre} data-contenu-id={x.id}>
      <Icon name={ICONES[x.genre]} size={22} />
      <div className="pc-texte">
        <span className="pc-genre">{LIBELLES[x.genre]}</span>
        {x.nom && <strong translate="no">{x.nom}</strong>}
        {texte && <span className="pc-genre">{texte}</span>}
        <span className="pc-etat" data-contenu-etat><Icon name="lock" size={15} /><span>{etatDe(x)}</span></span>
      </div>
      <div className="pc-actions">
        {x.present && <Link className="pc-bouton pc-principal" to={adresse(projectId, x)} data-contenu-ouvrir>Ouvrir <Icon name="arrow-right" size={16} /></Link>}
        {x.mien && x.genre !== "etude" && <button type="button" className="pc-bouton" disabled={occupe} onClick={onDetacher} data-contenu-detacher><Icon name="detach" size={16} />Détacher</button>}
      </div>
    </li>
  );
}

const AIDES: Record<GenreRattachable, { seulement: string; aucun: string }> = {
  planche: { seulement: "Vos Planches seulement.", aucun: "Aucune autre Planche à rattacher." },
  carte: { seulement: "Vos cartes seulement.", aucun: "Aucune autre carte à rattacher." },
  site: { seulement: "Vos sites de projet seulement.", aucun: "Aucun autre site à rattacher." },
  presentation: { seulement: "Vos présentations publiées seulement.", aucun: "Aucune autre présentation à rattacher." },
};

function Rattachement({ projectId, occupe, onRattacher }: { projectId: string; occupe: boolean; onRattacher(genre: GenreRattachable, cible: string): void }) {
  const [genre, setGenre] = useState<GenreRattachable>("planche");
  const q = useQuery({ queryKey: ["projet-contenus", projectId, "candidats", genre], queryFn: () => lireCandidats(projectId, genre), staleTime: 0 });
  return (
    <div className="pc-choix" data-contenu-choix>
      <h3>Rattacher un contenu</h3>
      <div className="pc-actions" role="group" aria-label="Genre de contenu">
        {RATTACHABLES.map((r) => <button key={r.genre} type="button" aria-pressed={genre === r.genre} className={`pc-bouton${genre === r.genre ? " pc-principal" : ""}`} onClick={() => setGenre(r.genre)} data-contenu-genre={r.genre}><Icon name={ICONES[r.genre]} size={16} />{r.libelle}</button>)}
      </div>
      {q.data && q.data.length > 0 && (
        <ul>
          {q.data.map((x) => (
            <li key={x.cible}>
              <span><span translate="no">{x.nom}</span>{genre !== "site" && <small>{detail({ genre, nombre: x.nombre }, jour(x.date))}</small>}</span>
              <button type="button" className="pc-bouton" disabled={occupe} onClick={() => onRattacher(genre, x.cible)} data-contenu-candidat={x.cible}><Icon name="attach" size={16} />Rattacher</button>
            </li>
          ))}
        </ul>
      )}
      {q.data?.length === 0 && <p role="status">{AIDES[genre].aucun}</p>}
      {q.isPending && <p role="status">Chargement…</p>}
      {q.isError && <p className="pc-erreur" role="alert">{messageDe(q.error)}</p>}
      <p><span>{AIDES[genre].seulement}</span> <span>Un contenu rattaché reste privé tant que vous ne le montrez pas.</span> <span>Une étude économique se rattache dans Studio 06.</span></p>
    </div>
  );
}
