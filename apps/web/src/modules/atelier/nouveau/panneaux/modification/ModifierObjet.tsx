/**
 * Fiche de modification d'un objet métier posé (O62, maquette visée le 22.12.2026) : sections pliées à l'ouverture, saisie
 * qui attend « Appliquer », une seule entrée d'annulation. La saisie est une saisie gardée : changer d'objet, fermer la
 * fiche ou une modification venue d'ailleurs ne l'effacent pas et n'écrasent rien.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CLASSES, type Commande, type ModeleAtelier, type OccurrenceQuelconque } from "@parcours/atelier-model";
import { Icon } from "../../../../../components/Icon";
import { memeContenu, saisiePour } from "../../../../../lib/saisie-gardee";
import { useSaisieGardee } from "../../../../../lib/use-saisie-gardee";
import { etatUi } from "../../etat-ui";
import { signalerAttente, useAttentes } from "./attentes";
import { champsChanges, Ecriture, essayer, libelleLot, lirePointsColles, nomObjet, superposer, type Avertissement, type Brouillon, type Champ, type ChampSimple, type Erreurs, type Ligne, type Modification, type Morceau, type Option, type Resultat, type Section, type Valeur, lignesPerdues } from "./modele";
import { cleSaisie } from "./reprise";
import "./modification.css";

/** Ce que devient un lot : appliqué ici, refusé (l'erreur est affichée), ou parti dans la copie de travail d'un exemple protégé. */
export type IssueCommandes = "applique" | "refuse" | "copie";
/** `lus` : objets à ne modifier que s'ils n'ont pas changé depuis leur lecture (contrôlé jusqu'au serveur). */
export type Envoyer = (commandes: Commande[], label: string, lus?: readonly string[]) => void | Promise<IssueCommandes>;
/** Modèle relu sur le serveur (inchangé sans réseau) : ce qu'un autre membre a écrit est connu avant d'envoyer. */
export type RelireModele = () => Promise<ModeleAtelier>;

export const Texte = ({ m }: { m: Morceau }) => (typeof m === "string" ? <span>{m}</span> : <span translate="no">{m.donnee}</span>);
const Suite = ({ morceaux }: { morceaux: readonly Morceau[] }) => <>{morceaux.map((m, i) => <span key={i}>{i > 0 && <span> · </span>}<Texte m={m} /></span>)}</>;
function oublierSaisie(projet: string, objetId: string): void {
  const saisie = saisiePour<Brouillon>(cleSaisie(projet, objetId), {}, memeContenu);
  saisie.reprendre(saisie.etat().base);
  signalerAttente(projet, objetId, null);
}
const NON_EVALUE = "Non évalué";
const AIDE_GARDEE = "Saisie gardée, pas encore appliquée : retrouvez-la dans l'inspecteur.";

export function SectionModifiable({ id, titre, icone, resume, modifiee = false, enErreur = false, children }: { id: string; titre: string; icone: Section["icone"]; resume: readonly Morceau[]; modifiee?: boolean; enErreur?: boolean; children: ReactNode }) {
  return (
    <details className={`modif-section${modifiee ? " est-modifiee" : ""}${enErreur ? " est-refusee" : ""}`} data-section={id}>
      <summary>
        <Icon name="chevron-right" size={16} />
        <Icon name={icone} size={18} />
        <span className="modif-titre">{titre}</span>
        <span className="modif-resume"><Suite morceaux={resume} /></span>
      </summary>
      <div className="modif-corps">{children}</div>
    </details>
  );
}

export function Alerte({ titre, children, attribut, urgent = false }: { titre: string; children?: ReactNode; attribut: string; urgent?: boolean }) {
  return <div className="modif-alerte" role={urgent ? "alert" : "status"} data-alerte={attribut}><p className="modif-alerte-titre"><Icon name="alerte" size={18} /><span>{titre}</span></p>{children}</div>;
}

const Refus = ({ id, motif }: { id: string; motif: string }) => <p className="modif-refus" id={id}><Icon name="alerte" size={15} /><span>{motif}</span></p>;

/** Une liste se garde ou se prend entière : dire combien, et ce que l'autre membre y perdrait. */
function ListeEnConflit({ c, mienne, base, projet }: { c: Extract<Champ, { genre: "liste" | "objets" }>; mienne: Valeur | undefined; base: Valeur | undefined; projet: Valeur | undefined }) {
  const mot = c.genre === "liste" && c.points ? "point" : c.genre === "liste" ? "ligne" : "objet";
  const compte = (n: number) => `${n} ${mot}${n > 1 ? "s" : ""}`;
  const nb = (v: Valeur | undefined) => (v as readonly unknown[] | undefined)?.length ?? 0, n = lignesPerdues(mienne, base, projet);
  return <> : <span>votre saisie</span> <span>{compte(nb(mienne))}</span>, <span>projet</span> <span>{compte(nb(projet))}</span>. <span data-liste-remplacee={n}>{n === 0 ? "«\u00a0Garder ma saisie\u00a0» remplace toute la liste." : n === 1 ? `«\u00a0Garder ma saisie\u00a0» remplace toute la liste : 1 ${mot} ajouté ou changé par l'autre membre sera perdu.` : `«\u00a0Garder ma saisie\u00a0» remplace toute la liste : ${n} ${mot}s ajoutés ou changés par l'autre membre seront perdus.`}</span></>;
}

/** Valeur d'un champ telle qu'on la rappelle dans « Avant : ». */
function valeurLisible(c: Champ, v: Valeur | undefined): Morceau {
  if (c.genre === "case") return v ? "oui" : "non";
  if (c.genre === "objets" || c.genre === "liste") return String((v as readonly unknown[] | undefined)?.length ?? 0);
  const t = String(v ?? "");
  if (c.genre === "choix") { const o = c.options.find((x) => x.valeur === t); return !o ? "autre" : o.donnee ? { donnee: o.libelle } : o.libelle; }
  if (!t) return "vide";
  return c.genre === "nombre" ? `${t}${c.unite ? (c.unite === "°" ? "°" : ` ${c.unite}`) : ""}` : { donnee: t };
}
const Avant = ({ c, v }: { c: Champ; v: Valeur | undefined }) => <p className="modif-avant"><span>Avant :</span> <Texte m={valeurLisible(c, v)} /></p>;

const Options = ({ options }: { options: readonly Option[] }) => <>{options.map((o) => <option key={o.valeur} value={o.valeur} {...(o.donnee ? { translate: "no" as const } : {})}>{o.libelle}</option>)}</>;

/** Un champ simple ; `nom` identifie la case (clé, ou liste, ligne et colonne). */
function ChampSaisi({ c, nom, valeur, avant, erreur, desactive, onChange }: { c: ChampSimple; nom: string; valeur: string; avant: string | null; erreur: string | undefined; desactive: boolean; onChange: (v: string) => void }) {
  const id = `modif-${nom}`, change = avant !== null && avant !== valeur;
  const lie = { "aria-invalid": !!erreur || undefined, "aria-describedby": erreur ? `${id}-refus` : undefined };
  return (
    <div className={`modif-champ${change ? " est-change" : ""}${erreur ? " est-refuse" : ""}`} data-champ={nom}>
      <label htmlFor={id}>{c.libelle}</label>
      <span className="modif-case">
        {c.genre === "choix"
          ? <select id={id} value={valeur} disabled={desactive} {...lie} onChange={(e) => onChange(e.target.value)}><Options options={c.options} /></select>
          : <input id={id} type="text" value={valeur} disabled={desactive} autoComplete="off" {...(c.genre === "nombre" ? { inputMode: "decimal" as const } : { maxLength: c.max })} {...lie} onChange={(e) => onChange(e.target.value)} />}
        {c.genre === "nombre" && c.unite && <span className="modif-unite">{c.unite}</span>}
      </span>
      {c.aide && <p className="modif-aide">{c.aide}</p>}
      {erreur ? <Refus id={`${id}-refus`} motif={erreur} /> : change && <Avant c={c} v={avant} />}
    </div>
  );
}

interface PropsChamp { c: Champ; valeur: Valeur | undefined; avant: Valeur | undefined; erreurs: Erreurs; desactive: boolean; onChange: (v: Valeur) => void }

function ListeObjets({ c, valeur, avant, erreurs, desactive, onChange }: PropsChamp & { c: Extract<Champ, { genre: "objets" }> }) {
  const choisis = (valeur ?? []) as readonly string[];
  const nom = (id: string) => c.options.find((o) => o.valeur === id);
  const restants = c.options.filter((o) => !choisis.includes(o.valeur));
  const change = !memeContenu(valeur, avant);
  return (
    <div className={`modif-champ${change ? " est-change" : ""}`} data-champ={c.cle}>
      <ul className="modif-liste" aria-label={c.libelle}>
        {choisis.map((id) => (
          <li key={id}>
            <span {...(nom(id)?.donnee ? { translate: "no" as const } : {})}>{nom(id)?.libelle ?? "Objet disparu"}</span>
            <button type="button" disabled={desactive} data-retirer-objet onClick={() => onChange(choisis.filter((x) => x !== id))}><Icon name="studio-delete" size={16} />Retirer</button>
          </li>
        ))}
      </ul>
      {choisis.length < c.max && (
        <span className="modif-case">
          <select aria-label={c.ajouter} value="" disabled={desactive || !restants.length} onChange={(e) => e.target.value && onChange([...choisis, e.target.value])}>
            <option value="">{restants.length ? c.ajouter : "Aucun autre objet possible"}</option>
            <Options options={restants} />
          </select>
        </span>
      )}
      {erreurs[c.cle] ? <Refus id={`modif-${c.cle}-refus`} motif={erreurs[c.cle]!} /> : change && <Avant c={c} v={avant} />}
    </div>
  );
}

const POINTS_PAR_PAGE = 50;
/** Points « x ; y ; z » : tableau par pages (un relevé en compte des milliers), collage de plusieurs lignes à la fois. */
function ListePoints({ c, valeur, avant, erreurs, desactive, onChange }: PropsChamp & { c: Extract<Champ, { genre: "liste" }> }) {
  const lignes = (valeur ?? []) as readonly Ligne[], anciennes = (avant ?? []) as readonly Ligne[];
  const [page, setPage] = useState(0), [collage, setCollage] = useState<string | null>(null), [refus, setRefus] = useState<number | "trop" | null>(null);
  const pages = Math.max(1, Math.ceil(lignes.length / POINTS_PAR_PAGE)), p = Math.min(page, pages - 1), debut = p * POINTS_PAR_PAGE;
  const premierRefus = lignes.findIndex((l) => c.colonnes.some((k) => erreurs[`${c.cle}.${l["_id"]}.${k.cle}`]));
  const ajouter = (nouvelles: readonly Ligne[]) => {
    const n = lignes.reduce((m, l) => (l["_id"]!.startsWith("n") ? Math.max(m, Number(l["_id"]!.slice(1))) : m), 0);
    onChange([...lignes, ...nouvelles.map((l, i) => ({ ...l, _id: `n${n + i + 1}` }))]);
    setPage(Math.ceil((lignes.length + nouvelles.length) / POINTS_PAR_PAGE) - 1);
  };
  const coller = () => {
    const lu = lirePointsColles(collage ?? "");
    if ("ligne" in lu) return setRefus(lu.ligne);
    if (lignes.length + lu.points.length > c.max) return setRefus("trop");
    if (lu.points.length) ajouter(lu.points);
    setCollage(null); setRefus(null);
  };
  return (
    <div className="modif-lignes" data-champ={c.cle}>
      <table className="modif-points">
        <thead><tr><th scope="col">{c.ligne}</th>{c.colonnes.map((k) => <th key={k.cle} scope="col">{`${k.libelle} (m)`}</th>)}<td /></tr></thead>
        <tbody>
          {lignes.slice(debut, debut + POINTS_PAR_PAGE).map((l, j) => {
            const i = debut + j, ancienne = anciennes[Number(l["_id"])]?.["_id"] === l["_id"] ? anciennes[Number(l["_id"])]! : null;
            const motif = c.colonnes.map((k) => erreurs[`${c.cle}.${l["_id"]}.${k.cle}`]).find(Boolean);
            const change = !!ancienne && !memeContenu(l, ancienne);
            return [
              <tr key={l["_id"]} data-point={l["_id"]}>
                <th scope="row">{i + 1}</th>
                {c.colonnes.map((k) => {
                  const nom = `${c.cle}.${l["_id"]}.${k.cle}`, v = l[k.cle] ?? "";
                  return <td key={k.cle} data-champ={nom} className={erreurs[nom] ? "est-refuse" : !ancienne || (ancienne[k.cle] ?? "") !== v ? "est-change" : undefined}><input type="text" inputMode="decimal" autoComplete="off" aria-label={`${c.ligne} ${i + 1} : ${k.libelle}`} aria-invalid={!!erreurs[nom] || undefined} value={v} disabled={desactive} onChange={(e) => onChange(lignes.map((x) => (x === l ? { ...x, [k.cle]: e.target.value } : x)))} /></td>;
                })}
                <td><button type="button" disabled={desactive || lignes.length <= c.min} aria-label={`Retirer : ${c.ligne} ${i + 1}`} onClick={() => onChange(lignes.filter((x) => x !== l))}><Icon name="studio-delete" size={16} /></button></td>
              </tr>,
              (motif || change) && <tr key={`${l["_id"]}-suite`}><td colSpan={5}>{motif ? <p className="modif-refus"><Icon name="alerte" size={15} /><span>{motif}</span></p> : <p className="modif-avant"><span>Avant :</span> <span translate="no">{c.colonnes.map((k) => ancienne![k.cle]).join(" ; ")}</span></p>}</td></tr>,
            ];
          })}
        </tbody>
      </table>
      {pages > 1 && (
        <div className="modif-boutons modif-pages">
          <button type="button" disabled={p === 0} aria-label="Points précédents" onClick={() => setPage(p - 1)}><Icon name="arrow-right" size={16} className="est-retourne" /></button>
          <span>{`${debut + 1} à ${Math.min(lignes.length, debut + POINTS_PAR_PAGE)} sur ${lignes.length}`}</span>
          <button type="button" disabled={p === pages - 1} aria-label="Points suivants" onClick={() => setPage(p + 1)}><Icon name="arrow-right" size={16} /></button>
          {premierRefus >= 0 && Math.floor(premierRefus / POINTS_PAR_PAGE) !== p && <button type="button" onClick={() => setPage(Math.floor(premierRefus / POINTS_PAR_PAGE))}>Voir la valeur à corriger</button>}
        </div>
      )}
      {erreurs[c.cle] ? <Refus id={`modif-${c.cle}-refus`} motif={erreurs[c.cle]!} /> : lignes.length !== anciennes.length && <Avant c={c} v={avant} />}
      <button type="button" className="modif-large" disabled={desactive || lignes.length >= c.max} data-ajouter={c.cle} onClick={() => ajouter([c.nouvelle(lignes)])}><Icon name="plus" size={16} />{c.ajouter}</button>
      {collage === null
        ? <button type="button" className="modif-large" disabled={desactive || lignes.length >= c.max} data-coller={c.cle} onClick={() => setCollage("")}><Icon name="studio-exchanges" size={16} />Coller plusieurs points</button>
        : (
          <div className="modif-champ">
            <label htmlFor={`modif-${c.cle}-collage`}>Un point par ligne : x ; y ; z, en mètres</label>
            <span className="modif-case"><textarea id={`modif-${c.cle}-collage`} rows={4} value={collage} data-collage={c.cle} onChange={(e) => { setCollage(e.target.value); setRefus(null); }} /></span>
            {refus !== null && <Refus id={`modif-${c.cle}-collage-refus`} motif={refus === "trop" ? `Trop de points : ${c.max} au plus. Rien n'a été ajouté.` : `Ligne ${refus} : trois nombres sont attendus. Rien n'a été ajouté.`} />}
            <div className="modif-boutons">
              <button type="button" onClick={() => { setCollage(null); setRefus(null); }}>Fermer</button>
              <button type="button" className="est-principal" disabled={!collage.trim()} data-ajouter-collage={c.cle} onClick={coller}><Icon name="plus" size={16} />Ajouter ces points</button>
            </div>
          </div>
        )}
    </div>
  );
}

function ListeLignes({ c, valeur, avant, erreurs, desactive, onChange }: PropsChamp & { c: Extract<Champ, { genre: "liste" }> }) {
  const lignes = (valeur ?? []) as readonly Ligne[], anciennes = (avant ?? []) as readonly Ligne[];
  const suivant = () => `n${lignes.reduce((n, l) => Math.max(n, l["_id"]!.startsWith("n") ? Number(l["_id"]!.slice(1)) : 0), 0) + 1}`;
  return (
    <div className="modif-lignes" data-champ={c.cle}>
      {lignes.map((l, i) => {
        const ancienne = anciennes.find((x) => x["_id"] === l["_id"]);
        return (
          <fieldset key={l["_id"]} className={`modif-ligne${ancienne ? "" : " est-nouvelle"}`}>
            <legend>{`${c.ligne} ${i + 1}`}</legend>
            <button type="button" className="modif-retirer" disabled={desactive || lignes.length <= c.min} aria-label={`Retirer : ${c.ligne} ${i + 1}`} onClick={() => onChange(lignes.filter((x) => x !== l))}><Icon name="studio-delete" size={16} /><span aria-hidden="true">Retirer</span></button>
            <div className={`modif-colonnes modif-colonnes-${Math.min(3, c.colonnes.filter((k) => k.genre === "nombre").length)}`}>
              {c.colonnes.filter((k) => !k.si || k.si(l)).map((k) => <ChampSaisi key={k.cle} c={k} nom={`${c.cle}.${l["_id"]}.${k.cle}`} valeur={l[k.cle] ?? ""} avant={ancienne ? (ancienne[k.cle] ?? "") : null} erreur={erreurs[`${c.cle}.${l["_id"]}.${k.cle}`]} desactive={desactive} onChange={(v) => onChange(lignes.map((x) => (x === l ? { ...x, [k.cle]: v } : x)))} />)}
            </div>
          </fieldset>
        );
      })}
      {erreurs[c.cle] ? <Refus id={`modif-${c.cle}-refus`} motif={erreurs[c.cle]!} /> : lignes.length !== anciennes.length && <Avant c={c} v={avant} />}
      <button type="button" className="modif-large" disabled={desactive || lignes.length >= c.max} data-ajouter={c.cle} onClick={() => onChange([...lignes, { ...c.nouvelle(lignes), _id: suivant() }])}><Icon name="plus" size={16} />{c.ajouter}</button>
    </div>
  );
}

function ChampDeSection(p: PropsChamp) {
  const { c, valeur, avant, erreurs, desactive, onChange } = p;
  if (c.genre === "objets") return <ListeObjets {...p} c={c} />;
  if (c.genre === "liste") return c.points ? <ListePoints {...p} c={c} /> : <ListeLignes {...p} c={c} />;
  if (c.genre === "case") {
    const change = valeur !== avant;
    return (
      <div className={`modif-champ${change ? " est-change" : ""}`} data-champ={c.cle}>
        <label className="modif-coche"><input type="checkbox" checked={valeur === true} disabled={desactive} onChange={(e) => onChange(e.target.checked)} /><span>{c.libelle}</span></label>
        {change && <Avant c={c} v={avant} />}
      </div>
    );
  }
  return <ChampSaisi c={c} nom={c.cle} valeur={String(valeur ?? "")} avant={String(avant ?? "")} erreur={erreurs[c.cle]} desactive={desactive} onChange={onChange} />;
}

/** Champs concernés par une clé refusée ou changée (« plis.0.angle » appartient à « plis »). */
const contient = (s: Section, cle: string) => s.champs.some((c) => cle === c.cle || cle.startsWith(`${c.cle}.`));
const nommer = (sections: readonly Section[], cles: readonly string[]): string[] => [...new Set(cles.map((k) => {
  const s = sections.find((x) => contient(x, k)), c = s?.champs.find((x) => k === x.cle || k.startsWith(`${x.cle}.`));
  return c?.libelle ?? s?.titre ?? "Autre valeur";
}))];

function Avertir({ a, etat, onAller }: { a: Avertissement; etat: ModeleAtelier; onAller?: (id: string) => void }) {
  return (
    <Alerte titre={a.titre} attribut="liens">
      <p>{a.texte}</p>
      {a.liens.length > 0 && (
        <ul className="modif-liste">
          {a.liens.map((l) => {
            const o = etat.objets[l.objetId];
            return o && (
              <li key={l.objetId}>
                <Icon name={l.icone} size={18} />
                <span><span>{CLASSES[o.classe].libelle}</span>{typeof nomObjet(o) !== "string" && <> <Texte m={nomObjet(o)} /></>}</span>
                {onAller && <button type="button" data-voir={l.objetId} onClick={() => onAller(l.objetId)}><Icon name="search" size={16} />Voir</button>}
              </li>
            );
          })}
        </ul>
      )}
    </Alerte>
  );
}

function Resultats({ avant, apres, erreurs }: { avant: readonly Resultat[]; apres: readonly Resultat[] | null; erreurs: Erreurs }) {
  const refuses = Object.keys(erreurs);
  return (
    <dl className="modif-resultats">
      {(apres ?? avant).map((r) => {
        const bloque = refuses.some((k) => r.selon.some((d) => k === d || k.startsWith(`${d}.`)));
        const ancienne = avant.find((x) => x.libelle === r.libelle)?.valeur;
        return (
          <div key={r.libelle}>
            <dt>{r.libelle}</dt>
            <dd {...(r.attribut ? { [r.attribut]: "" } : {})}>
              {bloque ? <span>{NON_EVALUE}</span> : <span {...(r.donnee ? { translate: "no" as const } : {})}>{r.valeur}</span>}
              {!bloque && ancienne !== undefined && ancienne !== r.valeur && <span className="modif-ancienne"> (<span>avant</span> <span {...(r.donnee ? { translate: "no" as const } : {})}>{ancienne}</span>)</span>}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

export function ModifierObjet({ o, etat, modification, desactive, projet, onCommandes, onRelireModele, onAller }: { o: OccurrenceQuelconque; etat: ModeleAtelier; modification: Modification; desactive: boolean; projet: string; onCommandes: Envoyer; onRelireModele?: RelireModele; onAller?: (id: string) => void }) {
  const modele = useMemo(() => modification.lire(o, etat), [modification, o, etat]);
  const { etat: saisie, controle } = useSaisieGardee<Brouillon>(modele, { cle: cleSaisie(projet, o.id), egal: memeContenu });
  const [envoi, setEnvoi] = useState(false);
  const { affiche, ailleurs, conflits } = superposer(saisie.saisie, saisie.base, modele);
  const changes = champsChanges(affiche, modele);
  const enAttente = changes.length > 0;

  // Rien de saisi, ou rien qui diffère encore du modèle : la fiche suit le modèle sans rien signaler.
  useEffect(() => { if (saisie.autre && !saisie.envois.length && !enAttente) controle.reprendre(modele); }, [saisie, enAttente, controle, modele]);
  const nom = nomObjet(o);
  useEffect(() => { signalerAttente(projet, o.id, enAttente ? nom : null); }, [projet, o.id, enAttente, nom]);
  const attend = useRef(false);
  attend.current = enAttente && !envoi;
  useEffect(() => {
    // Saisie retrouvée : le rappel en bas de l'écran n'a plus lieu d'être.
    if (attend.current && etatUi.get().aide === AIDE_GARDEE) etatUi.set({ aide: "" });
    return () => { if (attend.current) etatUi.set({ aide: AIDE_GARDEE }); };
  }, [o.id]);

  const { ecriture, commandes } = useMemo(() => {
    const e = new Ecriture(affiche, modele);
    modification.ecrire(e, o, etat);
    const c: Commande[] = [...(Object.keys(e.params).length ? [{ type: modification.commande, params: { id: o.id, params: e.params } }] : []), ...e.autres];
    return { ecriture: e, commandes: c };
    // `affiche` est recomposé à chaque rendu : ses deux sources suffisent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saisie, modele, modification, o, etat]);
  const essai = useMemo(() => (commandes.length ? essayer(etat, o.id, commandes) : null), [commandes, etat, o.id]);
  const sections = modification.sections(affiche, essai?.objet ?? o, etat);
  const refuses = Object.keys(ecriture.erreurs);
  const avertissements = enAttente ? modification.avertissements?.((...d) => ecriture.change(...d), o, etat, affiche) ?? [] : [];
  const pret = enAttente && commandes.length > 0 && !refuses.length && !!essai?.objet && !conflits.length && !desactive && !envoi;

  const changer = (cle: string, v: Valeur) => {
    const suite: Record<string, Valeur> = { ...saisie.saisie, [cle]: v };
    // Une désignation n'a de sens que dans son catalogue.
    if (cle.endsWith(".origine")) { const d = cle.replace(/origine$/, "designation"); if (d in suite) suite[d] = v === saisie.base[cle] ? saisie.base[d]! : ""; }
    controle.taper(suite);
  };
  const garder = () => { const mienne = affiche; controle.reprendre(modele); controle.taper(mienne); };
  const appliquer = async () => {
    if (!pret || !essai?.objet) return;
    const attendu = modification.lire(essai.objet, essai.etat);
    setEnvoi(true);
    try {
      if (onRelireModele) {
        // Le modèle n'est relu que toutes les minutes : sans cette relecture, l'envoi écraserait une modification plus récente.
        const relu = await onRelireModele();
        const actuel = relu.objets[o.id];
        if (!actuel || !memeContenu(modification.lire(actuel, relu), modele)) return;
      }
      controle.taper(affiche);
      await controle.soumettre(attendu, async () => {
        const issue = await onCommandes(commandes, libelleLot(o, sections.filter((s) => changes.some((k) => contient(s, k))).map((s) => s.titre)), [o.id]);
        if (issue === "refuse") throw new Error("lot refusé");
        // Exemple protégé : la saisie est partie dans la copie de travail, l'original reste tel quel.
        return issue === "copie" ? modele : attendu;
      });
    } finally { setEnvoi(false); }
  };

  return (
    <form className="modifier-objet" {...{ [modification.attribut]: "" }} data-modifier={o.classe} noValidate onSubmit={(e) => { e.preventDefault(); void appliquer(); }} onKeyDown={(e) => e.stopPropagation()}>
      {saisie.autre && ailleurs.length > 0 && enAttente && (
        <Alerte titre="Cet objet a changé pendant votre saisie" attribut="ailleurs" urgent>
          <p>{conflits.length ? "Rien n'est écrasé. Ces champs ont été modifiés des deux côtés :" : "Rien n'est écrasé. Ces champs, que vous n'avez pas touchés, montrent la nouvelle valeur :"}</p>
          <ul className="modif-noms">{conflits.length
            ? conflits.map((k) => {
              const c = sections.flatMap((s) => s.champs).find((x) => x.cle === k);
              return <li key={k}><span>{nommer(sections, [k])[0]}</span>{c && (c.genre === "liste" || c.genre === "objets" ? <ListeEnConflit c={c} mienne={affiche[k]} base={saisie.base[k]} projet={modele[k]} /> : <> : <span>votre saisie</span> <Texte m={valeurLisible(c, affiche[k])} />, <span>projet</span> <Texte m={valeurLisible(c, modele[k])} /></>)}</li>;
            })
            : nommer(sections, ailleurs).map((x) => <li key={x}>{x}</li>)}</ul>
          <div className="modif-boutons">
            <button type="button" data-prendre-modele onClick={() => controle.reprendre(modele)}>Prendre les valeurs du projet</button>
            <button type="button" data-garder-saisie onClick={garder}>Garder ma saisie</button>
          </div>
        </Alerte>
      )}
      {sections.map((s) => (
        <SectionModifiable key={s.id} id={s.id} titre={s.titre} icone={s.icone} resume={s.resume} modifiee={changes.some((k) => contient(s, k))} enErreur={refuses.some((k) => contient(s, k))}>
          <div className="modif-champs">{s.champs.map((c) => <ChampDeSection key={c.cle} c={c} valeur={affiche[c.cle]} avant={modele[c.cle]} erreurs={ecriture.erreurs} desactive={desactive || envoi} onChange={(v) => changer(c.cle, v)} />)}</div>
        </SectionModifiable>
      ))}
      {avertissements.map((a) => <Avertir key={a.titre} a={a} etat={etat} onAller={onAller} />)}
      <Resultats avant={modification.resultats?.(o, etat) ?? []} apres={essai?.objet ? modification.resultats?.(essai.objet, essai.etat) ?? [] : null} erreurs={ecriture.erreurs} />
      {enAttente && (
        <div className="modif-pied" data-saisie-en-attente>
          <div aria-live="polite">
            {refuses.length ? <p><span>À saisir ou corriger avant d'appliquer :</span> <span>{nommer(sections, refuses).join(", ")}</span></p>
              : conflits.length ? <p>Choisissez d'abord quelles valeurs garder.</p>
              : essai?.refus ? <p className="modif-refus" data-refus-modele><Icon name="alerte" size={15} /><span>{essai.refus}</span></p>
              : <p>{changes.length === 1 ? "1 champ modifié" : `${changes.length} champs modifiés`}</p>}
            {saisie.echec && <p className="modif-refus"><Icon name="alerte" size={15} /><span>Modification non enregistrée. Votre saisie est gardée.</span></p>}
          </div>
          <div className="modif-boutons">
            <button type="button" disabled={envoi} data-abandonner onClick={() => controle.reprendre(modele)}><Icon name="close" size={16} />Abandonner</button>
            <button type="submit" className="est-principal" disabled={!pret} data-appliquer><Icon name="check" size={16} />Appliquer</button>
          </div>
        </div>
      )}
    </form>
  );
}

/** Objets dont la saisie attend, hors de celui affiché : jamais perdue en silence, même quand l'objet n'existe plus. */
export function SaisiesEnAttente({ projet, affiche, etat, onAller }: { projet: string; affiche: string | null; etat: ModeleAtelier; onAller: (id: string) => void }) {
  const duProjet = useAttentes().filter((a) => a.projet === projet);
  const attentes = duProjet.filter((a) => a.objetId !== affiche && etat.objets[a.objetId]);
  const supprimes = duProjet.filter((a) => !etat.objets[a.objetId]);
  if (!attentes.length && !supprimes.length) return null;
  return (
    <div className="modifier-objet">
      {supprimes.length > 0 && (
        <Alerte titre="Objet supprimé : votre saisie ne peut plus être appliquée" attribut="supprimes" urgent>
          <ul className="modif-liste">{supprimes.map((a) => <li key={a.objetId}><Texte m={a.nom} /><button type="button" data-oublier={a.objetId} onClick={() => oublierSaisie(projet, a.objetId)}><Icon name="close" size={16} />Abandonner la saisie</button></li>)}</ul>
        </Alerte>
      )}
      {attentes.length > 0 && (
        <Alerte titre={attentes.length === 1 ? "1 saisie attend d'être appliquée" : `${attentes.length} saisies attendent d'être appliquées`} attribut="attentes">
          <ul className="modif-liste">{attentes.map((a) => <li key={a.objetId}><Texte m={a.nom} /><button type="button" data-reprendre={a.objetId} onClick={() => onAller(a.objetId)}><Icon name="chevron-right" size={16} />Reprendre la saisie</button></li>)}</ul>
        </Alerte>
      )}
    </div>
  );
}
