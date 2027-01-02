/**
 * « Contenus du projet » (page d'un projet ; maquette `analyses/projet-contenus/`) : ouvrir la Planche, la carte, le site,
 * la présentation et l'étude rattachés, sans les chercher dans chaque module.
 *
 * Rattacher et montrer sont deux gestes : un contenu rattaché reste privé tant que son auteur ne le montre pas aux
 * membres, et le panneau dit avant l'accord ce qui sera visible. Détacher ne supprime rien. Le contenu privé d'un autre
 * n'est que compté.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon } from "../../components/Icon";
import { ApiError } from "../../lib/api";
import { LOCALE } from "../../lib/i18n";
import { detacher, GENRES, lireApercu, lireCandidats, lireContenus, montrer, rattacher, type ACorriger, type Contenu, type Genre, type GenreRattachable } from "./client";
import { PartageDansProjet } from "./PartagerCarte";
import { adresse, DETACHES, detail, etatDe, etendue, facesNonMontrees, ICONES, LIBELLES, OBJETS, genreDe, CORRIGER, REFUSES, resume, textePrive, parPartage, VIDES } from "./textes";
import "./projet-contenus.css";

const jour = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString(LOCALE, { timeZone: "Europe/Zurich", day: "numeric", month: "short", year: "numeric" }) : null);
const messageDe = (e: unknown) => (e instanceof ApiError && e.serverMessage ? e.serverMessage : "L’opération n’a pas abouti. Réessayez lorsque le serveur sera joignable.");
const RATTACHABLES: readonly { genre: GenreRattachable; libelle: string }[] = [{ genre: "planche", libelle: "Planche" }, { genre: "carte", libelle: "Carte" }, { genre: "site", libelle: "Site" }, { genre: "presentation", libelle: "Présentation" }];

export function ContenusDuProjet({ projectId, peutEcrire }: { projectId: string; peutEcrire: boolean }) {
  const client = useQueryClient();
  const cle = ["projet-contenus", projectId];
  const q = useQuery({ queryKey: cle, queryFn: () => lireContenus(projectId), refetchOnMount: "always",
    // Un contenu pas encore vérifié est redemandé jusqu'à son verdict.
    refetchInterval: (r) => (r.state.data?.contenus.some((x) => x.refus?.motif === "en-cours") ? 4_000 : false) });
  const [ouvert, setOuvert] = useState<string | null>(null);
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
  const proprietaire = c.role === "proprietaire";
  const lignes = GENRES.flatMap((g): ReactNode[] => {
    const liste = c.contenus.filter((x) => x.genre === g);
    const prives = c.prives[g];
    return [
      ...liste.map((x) => (
        <Ligne key={x.id} projectId={projectId} proprietaire={proprietaire} contenu={x} peutEcrire={peutEcrire} occupe={occupe} panneau={ouvert === x.id}
          onMontrer={() => { setErreur(null); setOuvert(x.id); }}
          onAnnuler={() => setOuvert(null)}
          onConfirmer={() => void agir(() => montrer(projectId, x.id, true), () => setOuvert(null))}
          onCacher={() => void agir(() => montrer(projectId, x.id, false))}
          onDetacher={() => void agir(() => detacher(projectId, x.id), () => { setOuvert(null); setDetache(x); })} />
      )),
      ...(prives ? [
        <li key={`prive-${g}`} className="pc-ligne" data-contenu-prive={g}>
          <Icon name={ICONES[g]} size={22} />
          <div className="pc-texte"><span className="pc-genre">{LIBELLES[g]}</span><strong>{textePrive(g, prives)}</strong><span className="pc-etat"><Icon name="lock" size={15} /><span>Non montré par son auteur : ni nom, ni contenu, ni position.</span></span></div>
        </li>,
      ] : []),
      ...(auteur && !liste.length && !prives && !parPartage(g) ? [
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
          <Icon name="detach" size={16} /><span>{detache.mien ? (detache.detacheLe ? "Retiré de la liste." : DETACHES[detache.genre]) : "Contenu détaché du projet. Il reste chez son auteur, qui en verra la date."}</span>
          {peutEcrire && !parPartage(detache.genre) && detache.present && detache.cible !== null && <button type="button" className="pc-bouton" disabled={occupe} onClick={() => void agir(() => rattacher(projectId, detache.genre, detache.cible!), () => setDetache(null))} data-contenu-rattacher-de-nouveau>Rattacher de nouveau</button>}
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

function Ligne({ projectId, contenu: x, proprietaire, peutEcrire, occupe, panneau, onMontrer, onAnnuler, onConfirmer, onCacher, onDetacher }: {
  projectId: string; contenu: Contenu; proprietaire: boolean; peutEcrire: boolean; occupe: boolean; panneau: boolean;
  onMontrer(): void; onAnnuler(): void; onConfirmer(): void; onCacher(): void; onDetacher(): void;
}) {
  const montrable = x.genre !== "site" && x.genre !== "etude" && !parPartage(x.genre);
  const partageable = x.genre === "carte" || x.genre === "jeu" || x.genre === "collection" ? x.genre : null;
  const [partage, setPartage] = useState(false);
  const texte = x.mien ? detail(x, jour(x.date)) : "";
  return (
    <li className="pc-ligne" data-contenu={x.genre} data-contenu-id={x.id}>
      <Icon name={ICONES[x.genre]} size={22} />
      <div className="pc-texte">
        <span className="pc-genre" data-contenu-genre-de>{genreDe(x)}</span>
        {x.nom && <strong translate="no">{x.nom}</strong>}
        {texte && <span className="pc-genre">{texte}</span>}
        {(x.mien || !x.refus) && <span className={`pc-etat${x.montre || x.partages ? " pc-montre" : ""}`} data-contenu-etat><Icon name={x.montre || x.partages ? "members" : "lock"} size={15} /><span>{etatDe(x, jour(x.detacheLe))}</span></span>}
        {x.refus && <span className="pc-refus" role="status" data-contenu-refus><span>{x.mien ? "Les membres ne peuvent pas l’ouvrir." : REFUSES[x.genre]}</span> <span>{x.refus.message}</span><ObjetsACorriger genre={x.genre} de={x.refus} /></span>}
      </div>
      <div className="pc-actions">
        {x.present && (x.mien || !x.refus) && <Link className="pc-bouton pc-principal" to={adresse(projectId, x)} data-contenu-ouvrir>Ouvrir <Icon name="arrow-right" size={16} /></Link>}
        {x.mien && montrable && x.montre && <button type="button" className="pc-bouton" disabled={occupe} onClick={onCacher} data-contenu-cacher><Icon name="lock" size={16} />Ne plus montrer</button>}
        {x.mien && montrable && !x.detacheLe && !x.montre && x.present && peutEcrire && !panneau && <button type="button" className="pc-bouton" disabled={occupe} onClick={onMontrer} data-contenu-montrer><Icon name="members" size={16} />Montrer aux membres</button>}
        {x.mien && partageable && x.cible !== null && !x.detacheLe && !panneau && <button type="button" className="pc-bouton" aria-expanded={partage} onClick={() => setPartage((v) => !v)} data-contenu-partager><Icon name="people" size={16} />Partager</button>}
        {(x.mien || proprietaire) && x.genre !== "etude" && <button type="button" className="pc-bouton" disabled={occupe} onClick={onDetacher} data-contenu-detacher><Icon name={x.detacheLe ? "close" : "detach"} size={16} />{x.detacheLe ? "Retirer de la liste" : "Détacher"}</button>}
      </div>
      {partage && partageable && x.cible !== null && !panneau && <div className="pc-accord"><PartageDansProjet projet={projectId} contenu={{ genre: partageable, id: x.cible }} peutEcrire={peutEcrire} /></div>}
      {panneau && !x.montre && montrable && <Accord projectId={projectId} contenu={x} occupe={occupe} onConfirmer={onConfirmer} onAnnuler={onAnnuler} />}
    </li>
  );
}

const ACCORDS: Record<Exclude<Genre, "site" | "etude" | "jeu" | "collection">, { titre: string; visibles: string[]; caches: string[] }> = {
  planche: {
    titre: "Montrer cette Planche aux membres ?",
    visibles: ["Le nom, le dessin, les cotes et les textes, en lecture seule, dans sa dernière version enregistrée."],
    caches: ["Jamais montrés : l’Emplacement (latitude, longitude, altitude, lieu), les photos situées et le site de projet.", "Aucune modification possible par un membre."],
  },
  carte: {
    titre: "Montrer cette carte aux membres ?",
    visibles: ["Le nom et les couches publiques, avec leurs versions."],
    caches: ["Jamais montrés : le cadrage enregistré, vos sites privés, vos zones d’étude et vos couches privées. La carte s’ouvre sur le Maroc entier."],
  },
  presentation: {
    titre: "Montrer cette présentation aux membres ?",
    visibles: ["Le nom, les scènes et les sons de la présentation, sans aucune métadonnée."],
    caches: ["Jamais montrés : le terrain, la parcelle, les objets du site et la direction du soleil.", "Aucune modification possible par un membre."],
  },
};

/** Où corriger, pour l'auteur : l'objet et son texte, sans les nombres. */
function ObjetsACorriger({ genre, de }: { genre: Genre; de: ACorriger }) {
  if (!de.objets?.length) return null;
  return (
    <span className="pc-objets" data-contenu-objets>
      <span>{CORRIGER[genre]}</span>
      {de.objets.map((o, i) => <span key={i}><span>{OBJETS[o.genre]}</span> <q translate="no">{o.texte}</q></span>)}
      {!!de.autres && <span>{`et ${de.autres} autre${de.autres > 1 ? "s" : ""}`}</span>}
    </span>
  );
}

/** Ce que les membres verront, avant l'accord ; un empêchement ou une couche qui révèle le lieu y est dit. */
function Accord({ projectId, contenu, occupe, onConfirmer, onAnnuler }: { projectId: string; contenu: Contenu; occupe: boolean; onConfirmer(): void; onAnnuler(): void }) {
  const q = useQuery({ queryKey: ["projet-contenus", projectId, "apercu", contenu.id], queryFn: () => lireApercu(projectId, contenu.id), gcTime: 0, staleTime: 0 });
  const a = ACCORDS[contenu.genre as keyof typeof ACCORDS];
  const refus = q.data?.empechement ?? null;
  return (
    <div className="pc-accord" data-contenu-accord={contenu.genre}>
      <h3>{a.titre}</h3>
      <ul>
        {a.visibles.map((x) => <li key={x} className="pc-oui"><Icon name="check" size={16} /><span>{x}</span></li>)}
        {a.caches.map((x) => <li key={x} className="pc-non"><Icon name="close" size={16} /><span>{x}</span></li>)}
      </ul>
      {contenu.genre === "planche" && <p>Relisez les textes du dessin : une adresse écrite à la main reste visible. Valable pour les membres actuels et futurs.</p>}
      {contenu.genre === "carte" && <p data-contenu-carte-ouverte>« Ne plus montrer » ne ferme pas une carte déjà ouverte chez un membre : il garde ces couches publiques à l’écran jusqu’à ce qu’il quitte la carte.</p>}
      {q.data && q.data.situees.length > 0 && (
        <div className="pc-alerte" role="status" data-contenu-situees>
          <strong>Ces couches publiques se limitent aux abords d’un lieu : elles révèlent la position du site.</strong>
          <ul>{q.data.situees.map((s) => <li key={s.titre}><span translate="no">{s.titre}</span> <span>{`(${etendue(s.km)})`}</span></li>)}</ul>
        </div>
      )}
      {q.data && q.data.sonsRetires.length > 0 && (
        <div className="pc-alerte" role="status" data-contenu-sons-retires>
          <strong>Ces sons ne seront pas montrés : leur format ne permet pas d’en retirer sûrement les métadonnées.</strong>
          <ul>{q.data.sonsRetires.map((s) => <li key={s} translate="no">{s}</li>)}</ul>
        </div>
      )}
      {q.data && q.data.facesRetirees > 0 && <p className="pc-alerte" role="status" data-contenu-faces-retirees={q.data.facesRetirees}>{facesNonMontrees(q.data.facesRetirees)}</p>}
      {refus && <p className="pc-erreur" role="alert" data-contenu-empechement><span>{refus.message}</span><ObjetsACorriger genre={contenu.genre} de={refus} /></p>}
      {q.isError && <p className="pc-erreur" role="alert">{messageDe(q.error)}</p>}
      <div className="pc-actions">
        <button type="button" className="pc-bouton pc-principal" disabled={occupe || !q.data || refus !== null} onClick={onConfirmer} data-contenu-accorder><Icon name="members" size={16} />Montrer aux membres</button>
        <button type="button" className="pc-bouton" onClick={onAnnuler}>Annuler</button>
      </div>
    </div>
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
