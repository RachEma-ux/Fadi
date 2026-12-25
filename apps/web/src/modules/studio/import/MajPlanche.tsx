/**
 * « Mettre à jour depuis la Planche » (lot IP-2) : trois sections pliées — ce qui suivra la Planche, ce qui restera comme
 * dans Studio, ce qui est à trancher. Studio est gardé tant que l'utilisateur ne choisit pas la Planche ; chaque choix
 * relance la comparaison au serveur. Sans désaccord, « À trancher » n'est pas montré.
 */
import { Fragment, useRef, useState, type ReactNode } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { StudioChangementMaj, StudioDesaccordMaj, StudioObjetMaj } from "@parcours/atelier-model";
import { Icon, type IconName } from "../../../components/Icon";
import { LANGUE, LOCALE, NOMBRES } from "../../../lib/i18n";
import { Dialogue } from "../planche2d/CatalogueOutils";
import {
  accorder, appliquerMaj, dateEtHeure, etatDe, libelleNonCopies, lireApercuMaj, messageRefusMaj, nommer, nomVarianteMaj, nonConfirmee, varianteSansMaj, nomPropriete, resumeMaj, sansCouleursSuivies, valeurDe, type ApercuMaj, type PorteeVariante,
} from "./maj-planche-client";
import { entreGuillemets, libelleClasse } from "../ouvrages/ouvrages-ui";
import { ElementsSansClasse } from "./ElementsSansClasse";
import "./import-dxf.css";
import "./import-planche.css";
import { plancheOccupee } from "./planche-client";

/** L'anglais ne met pas d'espace avant les deux-points. */
const DEUX_POINTS = LANGUE === "en" ? ": " : " : ";

export interface MajPlancheProps {
  portee: PorteeVariante; plancheId: string; brouillonNonEnregistre: boolean;
  /** Nom de la variante comparée, base du nom proposé pour une nouvelle variante (IP-3b). */
  variante: string;
  /** Reçoit la variante qui a été écrite : celle qui est ouverte, ou la nouvelle ; `aComparer` : Planche à y comparer encore. */
  surEcrite: (variantId: string, aComparer?: string) => void | Promise<void>; surOccupe?: (o: boolean) => void;
}

export function DialogueMajPlanche({ surFermer, interrompu = false, ...p }: MajPlancheProps & { surFermer: () => void; interrompu?: boolean }) {
  const [occupe, setOccupe] = useState(false);
  return <Dialogue titre={interrompu ? "Terminer l’import de la Planche" : "Mettre à jour depuis la Planche"} id="studio-maj-planche-titre" classe="studio-import-dxf studio-import-planche" surFermer={() => { if (!occupe) surFermer(); }}><MajPlanche {...p} surOccupe={setOccupe} /></Dialogue>;
}

export function MajPlanche({ portee, plancheId, brouillonNonEnregistre, variante, surEcrite, surOccupe }: MajPlancheProps) {
  const [prendre, setPrendre] = useState<readonly string[]>([]);
  const [aVerifier, setAVerifier] = useState(false);
  const [enCours, setEnCours] = useState(false);
  const [refus, setRefus] = useState("");
  const [aPart, setAPart] = useState(false);
  const [nom, setNom] = useState<string | null>(null);
  const demande = useRef({ cle: "", id: "" });
  /** Réponse perdue : l'écriture est peut-être faite. Rien ne change jusqu'à la réponse, pour que le nouvel essai soit la même demande. */
  const [incertain, setIncertain] = useState(false);
  const lecture = useQuery({
    queryKey: ["studio-planche-maj", portee.variantId, plancheId, aVerifier, ...prendre], queryFn: ({ signal }) => lireApercuMaj(portee, plancheId, prendre, aVerifier, signal), staleTime: Infinity, gcTime: 0, retry: false, refetchOnWindowFocus: false, placeholderData: keepPreviousData,
  });
  const a = lecture.data;
  // Un import interrompu se termine où il a commencé : aucun choix de variante.
  const nouvelle = aPart && !!a && a.copieLe !== null ? (nom ?? nomVarianteMaj(variante, a.planche.enregistreeLe)).trim() : undefined;
  const pret = !!a && nouvelle !== "" && a.canWrite && !brouillonNonEnregistre && !lecture.isFetching && !lecture.isError && !enCours;
  async function appliquer() {
    if (!a || !pret) return;
    setEnCours(true); surOccupe?.(true); setRefus("");
    // Même accord, même demande : une réponse perdue se rejoue sans seconde révision.
    const cle = [a.baseRevisionId, a.empreinte, String(aVerifier), nouvelle ?? "", ...prendre].join("\u0000");
    if (demande.current.cle !== cle) demande.current = { cle, id: crypto.randomUUID() };
    try { const r = await appliquerMaj(portee, a, prendre, demande.current.id, aVerifier, nouvelle); setIncertain(false); await surEcrite(r.variant.id); }
    catch (e) {
      const creee = varianteSansMaj(e), perdue = nonConfirmee(e);
      setIncertain(perdue);
      // La Planche a changé après la création de la variante : la comparaison du jour s'ouvre dans cette variante.
      if (creee) return void await surEcrite(creee, plancheId);
      setRefus(messageRefusMaj(e));
      if (!perdue && !plancheOccupee(e)) { setPrendre([]); void lecture.refetch(); }
    }
    finally { setEnCours(false); surOccupe?.(false); }
  }
  const choisir = (d: StudioDesaccordMaj, planche: boolean) => { setRefus(""); setPrendre((l) => [...l.filter((x) => !d.ids.includes(x)), ...(planche ? d.ids : [])].sort()); };
  return (
    <div data-studio-maj-planche={plancheId} aria-busy={lecture.isFetching || enCours || undefined}>
      {lecture.isPending && <div className="studio-import-en-cours" role="status"><progress aria-label="Comparaison en cours" /><span>Comparaison de la Planche et de la variante…</span></div>}
      {lecture.isError && <p role="alert"><span>{messageRefusMaj(lecture.error)}</span> <button type="button" onClick={() => void lecture.refetch()}>Réessayer</button></p>}
      {a && <ApercuMajPlanche a={a} prendre={prendre} inactif={enCours || incertain} surChoix={choisir} aVerifier={aVerifier} surAVerifier={(oui) => { setRefus(""); setAVerifier(oui); }} aPart={nouvelle !== undefined} />}
      {a && a.copieLe !== null && a.canWrite && <fieldset className="studio-maj-cible" disabled={enCours || incertain} data-studio-maj-cible={aPart ? "nouvelle" : "variante"}>
        <legend>Enregistrer dans</legend>
        <label><input type="radio" name="studio-maj-cible" checked={!aPart} onChange={() => setAPart(false)} data-studio-maj-cible-variante /><span><span>Cette variante</span><small>Une nouvelle version ; les précédentes restent.</small></span></label>
        <label><input type="radio" name="studio-maj-cible" checked={aPart} onChange={() => setAPart(true)} data-studio-maj-cible-nouvelle /><span><span>Une nouvelle variante</span><small>La variante ouverte ne change pas.</small></span></label>
        {aPart && <label className="studio-maj-nom"><span>Nom de la nouvelle variante</span><input value={nom ?? nomVarianteMaj(variante, a.planche.enregistreeLe)} maxLength={160} onChange={(e) => setNom(e.target.value)} data-studio-maj-nom /></label>}
      </fieldset>}
      {brouillonNonEnregistre && <p role="status" className="studio-import-message" data-studio-maj-brouillon><Icon name="info" size={20} /><span>Enregistrez d’abord votre brouillon : la mise à jour part de la version enregistrée.</span></p>}
      {a && !a.canWrite && <p role="status">Lecture seule : la mise à jour est indisponible.</p>}
      {refus && <p role="alert" className="studio-import-message" data-studio-maj-refus><Icon name="info" size={20} /><span>{refus}</span></p>}
      <div className="studio-import-actions studio-maj-actions">
        <button type="button" className="studio-bouton-principal" disabled={!pret} onClick={() => void appliquer()} data-studio-maj-appliquer><Icon name="studio-planche-maj" size={18} />{enCours ? "Mise à jour en cours…" : a?.copieLe === null ? "Terminer l’import" : aPart ? "Créer la variante" : "Mettre à jour la variante"}</button>
      </div>
    </div>
  );
}

const Objet = ({ o }: { o: StudioObjetMaj }) => <>{nommer(o).map((m, i) => <span key={i} translate={m.donnee ? "no" : undefined}>{m.texte}</span>)}</>;
/** Ancien et nouveau nom, classe ou type d'un ouvrage : le nom et le type sont ceux du projet, la classe a un libellé. */
const Declaration = ({ p, v }: { p: string; v: Parameters<typeof valeurDe>[1] }) => p === "ouvrage-classe" ? <span>{libelleClasse(typeof v === "string" ? v : null)}</span>
  : typeof v === "string" ? <span translate="no">{entreGuillemets(v)}</span> : <span>non déclaré</span>;
const Valeur = ({ p, v }: { p: string; v: Parameters<typeof valeurDe>[1] }) => { const t = valeurDe(p, v); return t === null ? null : <span translate="no">{` ${t}`}</span>; };

export function ApercuMajPlanche({ a, prendre = [], inactif = false, surChoix, aVerifier = false, surAVerifier, aPart = false }: { a: ApercuMaj; prendre?: readonly string[]; inactif?: boolean; surChoix: (d: StudioDesaccordMaj, planche: boolean) => void; aVerifier?: boolean; surAVerifier?: (oui: boolean) => void; aPart?: boolean }) {
  // Copie faite par une version de Fadi qui coupait droit les bouts des murs : le dessin s’améliore, la Planche n’y est pour rien.
  const angles = a.convertisseurChange ? a.coupes ?? null : null;
  const boutsGardes = a.boutsGardes ?? [];
  const suivra = sansCouleursSuivies(angles ? a.suivra.filter((c) => !angles.cles.includes(c.cle)) : a.suivra), reste = sansCouleursSuivies(a.reste), n = a.desaccords.length;
  return <>
    <p className="studio-dialogue-aide"><span translate="no">{a.planche.nom}</span><span translate="no">{DEUX_POINTS}</span>{a.copieLe !== null && <><span>copie du</span> <span translate="no">{dateEtHeure(a.copieLe)}</span>, </>}<span>{`Planche enregistrée le ${dateEtHeure(a.planche.enregistreeLe)}`}</span>. <span>La Planche n’est jamais modifiée.</span></p>
    {a.copieLe === null && <div className="studio-import-message" role="status" data-studio-maj-interrompu><Icon name="info" size={20} /><span><b>Import interrompu.</b> <span>Une partie de cette Planche manque dans la variante. Ce qui manque s’ajoute, sans doublon ; ce que vous avez changé dans Studio reste.</span></span></div>}
    {a.copieLe !== null && !a.sourceEnDouble && !suivra.length && !angles && !boutsGardes.length && !n && <div className="studio-import-message" role="status" data-studio-maj-rien><Icon name="info" size={20} /><span>{a.memeVersion ? "Rien ne change dans cette copie : la Planche est la même. La mise à jour note seulement sa date." : "La Planche a une version plus récente, mais rien n’y change ce qui entre dans Studio. La mise à jour note seulement sa date."}</span></div>}
    {a.convertisseurChange && <div className="studio-import-message" role="status" data-studio-maj-convertisseur><Icon name="info" size={20} /><span>{a.memeVersion ? "La Planche n’a pas changé depuis cette copie : c’est Fadi qui la convertit mieux." : "Fadi convertit mieux les Planches depuis cette copie : une partie des différences vient de Fadi, pas du dessin."}</span></div>}
    {a.sourceEnDouble && <div className="studio-import-message" role="status" data-studio-maj-source-double><Icon name="info" size={20} /><span><b>L’import est à réparer.</b> <span>Cette Planche est inscrite deux fois dans les sources de la variante. La mise à jour n’en garde qu’une ; aucun objet n’est retiré pour cela.</span></span></div>}
    {a.aVerifier && <label className="studio-import-verifier" data-studio-maj-verifier={a.aVerifier.nombre}>
      <input type="checkbox" checked={aVerifier} disabled={inactif || !a.canWrite} onChange={(e) => surAVerifier?.(e.target.checked)} />
      <ElementsSansClasse v={a.aVerifier} />
    </label>}
    {!a.aVerifier && a.nonCopies.nombre > 0 && <div className="studio-import-message" role="status" data-studio-maj-non-copies={a.nonCopies.nombre}><Icon name="info" size={20} /><span>{libelleNonCopies(a.nonCopies)}</span></div>}
    {suivra.length > 0 && <Section cle="suivra" icone="studio-planche-maj" titre="Suivra la Planche" resume={<Resume l={suivra} />}><Liste l={suivra} /></Section>}
    {angles && <Section cle="angles" icone="studio-wall" titre="Angles des murs mieux dessinés" resume={<><span>{`${angles.cles.length.toLocaleString(NOMBRES)} ${angles.cles.length > 1 ? "murs" : "mur"}`}</span>, <span>{memesVolumes(angles) ? "volumes inchangés" : "volumes à comparer"}</span></>}>
      <ul><li>Les bouts des murs se rejoignent en biais, comme dans la Planche.</li>
        <li><span>Volume de ces murs aujourd’hui</span><span translate="no">{DEUX_POINTS}</span><span>{enM3(angles.volumeAvant)}</span></li><li><span>Volume après la mise à jour</span><span translate="no">{DEUX_POINTS}</span><span>{enM3(angles.volumeApres)}</span></li></ul>
    </Section>}
    {boutsGardes.length > 0 && <Section cle="bouts-gardes" icone="lock" titre="Angles gardés comme dans Studio" resume={<><span>{`${boutsGardes.length.toLocaleString(NOMBRES)} ${boutsGardes.length > 1 ? "murs" : "mur"}`}</span>, <span>la coupe de la Planche n’y tient pas</span></>}>
      <p>Une baie posée dans Studio touche l’angle, ou le mur y est devenu plus épais. Le bout du mur ne change pas.</p>
      <Murs l={boutsGardes} />
    </Section>}
    {reste.length > 0 && <Section cle="reste" icone="lock" titre="Restera comme dans Studio" resume={<Resume l={reste} studio />}><Liste l={reste} studio /></Section>}
    {n > 0 && <Section cle="trancher" icone="scale" titre="À trancher" resume={<><span>{`${n} ${n > 1 ? "désaccords" : "désaccord"}`}</span>{" : "}<span>Studio est gardé si vous ne changez rien</span></>}>
      <div className="studio-maj-choix">{a.desaccords.map((d) => <Desaccord key={d.ids[0]} d={d} prendre={d.ids.some((x) => prendre.includes(x))} inactif={inactif} surChoix={(p) => surChoix(d, p)} />)}</div>
    </Section>}
    {aPart ? <p className="studio-dialogue-aide">La nouvelle variante reprend le dessin, les scènes et les cotes. Les exigences valent pour toute l’étude ; commentaires et feuilles restent dans la variante ouverte.</p>
      : <p className="studio-dialogue-aide">{"Exigences, commentaires, scènes, cotes et feuilles de Studio sont conservés. Une nouvelle révision est créée\u00a0; «\u00a0Annuler la dernière fusion\u00a0» rend l’ancienne."}</p>}
  </>;
}

const memesVolumes = (c: NonNullable<ApercuMaj["coupes"]>): boolean => Math.abs(c.volumeAvant - c.volumeApres) < 5e-4;
const enM3 = (v: number): string => `${v.toLocaleString(NOMBRES, { minimumFractionDigits: 3, maximumFractionDigits: 3 })} m³`;
const Section = ({ cle, icone, titre, resume, children }: { cle: string; icone: IconName; titre: string; resume: ReactNode; children: ReactNode }) => <details className="studio-bilan" data-studio-maj={cle}>
  <summary><Icon name={icone} size={20} /><span>{titre}<small>{resume}</small></span><Icon name="chevron-down" size={18} /></summary>{children}
</details>;
const Resume = ({ l, studio = false }: { l: readonly StudioChangementMaj[]; studio?: boolean }) => <>{resumeMaj(l, studio).map((r, i) => <Fragment key={`${r.quantite}${r.etat}`}>{i > 0 && ", "}<span>{r.quantite}</span> <span>{r.etat}</span></Fragment>)}</>;

const LIGNES_MAX = 60;
/** Une ligne par objet ; les lignes identiques (objets sans nom) sont comptées ensemble. */
function Liste({ l, studio = false }: { l: readonly StudioChangementMaj[]; studio?: boolean }) {
  const groupes = new Map<string, { c: StudioChangementMaj; n: number }>();
  for (const c of l) { const k = JSON.stringify({ ...c, cle: "", ...(c.nom ? { cle: c.cle } : {}) }), g = groupes.get(k); if (g) g.n++; else groupes.set(k, { c, n: 1 }); }
  const lignes = [...groupes.values()], reste = lignes.length - LIGNES_MAX;
  return <ul>{lignes.slice(0, LIGNES_MAX).map(({ c, n }) => <li key={c.cle} data-studio-maj-objet={c.cle}>
    {n > 1 && <span translate="no">{`${n.toLocaleString(LOCALE)} × `}</span>}<Objet o={c} /><span translate="no">{DEUX_POINTS}</span>{c.etat !== "modifie" ? <span>{etatDe(c, studio)}</span>
      : c.proprietes.map((p, i) => <Fragment key={p.nom}>{i > 0 && ", "}<span>{nomPropriete(p.nom)}</span>{p.nom.startsWith("ouvrage-") ? <>{" "}<Declaration p={p.nom} v={p.studio} />{!studio && <> <span>devient</span> <Declaration p={p.nom} v={p.planche} /></>}</> : <Valeur p={p.nom} v={studio ? p.studio : p.planche} />}</Fragment>)}
  </li>)}{reste > 0 && <li>{`et ${reste.toLocaleString(NOMBRES)} autres`}</li>}</ul>;
}

/** Murs nommés, avec leur étage ; ceux que rien ne distingue sont comptés ensemble. */
function Murs({ l }: { l: readonly StudioObjetMaj[] }) {
  const groupes = new Map<string, { o: StudioObjetMaj; n: number }>();
  for (const o of l) { const k = JSON.stringify([o.nom, o.niveau]), g = groupes.get(k); if (g) g.n++; else groupes.set(k, { o, n: 1 }); }
  const lignes = [...groupes.values()], reste = lignes.length - LIGNES_MAX;
  return <ul>{lignes.slice(0, LIGNES_MAX).map(({ o, n }) => <li key={o.cle}>{n > 1 && <span translate="no">{`${n.toLocaleString(LOCALE)} × `}</span>}<Objet o={o} /></li>)}{reste > 0 && <li>{`et ${reste.toLocaleString(NOMBRES)} autres`}</li>}</ul>;
}

function Desaccord({ d, prendre, inactif, surChoix }: { d: StudioDesaccordMaj; prendre: boolean; inactif: boolean; surChoix: (planche: boolean) => void }) {
  const p = d.propriete, lies = d.lies.length > 0;
  const [fait, garder, planche] = d.genre === "propriete" ? [null, "Garder Studio", "Prendre la Planche"] as const
    : d.genre === "retire-planche" ? [`${accorder("retiré", d.objet.type)} de la Planche`, lies ? "Garder, avec ce qui lui est lié" : "Garder dans Studio", lies ? "Retirer, avec ce qui lui est lié" : "Retirer"] as const
    : d.genre === "supprime-studio" ? [`${accorder("supprimé", d.objet.type)} dans Studio, changé dans la Planche`, "Laisser supprimé", "Remettre depuis la Planche"] as const
    : d.genre === "vantaux-a-verifier" ? [null, "Laisser non déclarés", "Prendre la Planche, puis vérifier le côté"] as const
    : ["différent dans Studio et dans la Planche", "Garder Studio", "Prendre la Planche"] as const;
  const option = (choix: boolean, texte: string) => <label><input type="radio" name={`studio-maj-${d.ids[0]}`} checked={prendre === choix} disabled={inactif} onChange={() => surChoix(choix)} data-studio-maj-choix={choix ? "planche" : "studio"} />
    <span><span>{texte}</span>{p && valeurDe(p.nom, choix ? p.planche : p.studio) !== null && <> :<Valeur p={p.nom} v={choix ? p.planche : p.studio} /></>}</span></label>;
  return <fieldset data-studio-maj-desaccord={d.genre}>
    <legend><Objet o={d.objet} />{" : "}<span>{p ? nomPropriete(p.nom) : fait}</span>{d.genre === "retire-planche" && <>, {lies ? <><span>lié dans Studio à</span> <Resumes l={d.lies} /></> : <span>{`${accorder("modifié", d.objet.type)} dans Studio`}</span>}</>}</legend>
    {d.genre === "vantaux-a-verifier" && <p className="studio-hint">Côté à vérifier : le mur a été déplacé ou retourné dans Studio, les vantaux pourraient s’ouvrir du mauvais côté.</p>}
    {option(false, garder)}{option(true, planche)}
  </fieldset>;
}
const Resumes = ({ l }: { l: readonly StudioObjetMaj[] }) => <>{resumeMaj(l.map((o) => ({ ...o, etat: "ajoute" as const, proprietes: [] })), true).map((r, i) => <Fragment key={r.quantite}>{i > 0 && ", "}<span>{r.quantite}</span></Fragment>)}</>;
