import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { CLES_SCENARIOS, evaluerSynthese, lireSynthese, LIMITES_SYNTHESE, NOMS_RUBRIQUES, sommePoids, syntheseVide, type CleScenario, type Contrainte, type Critere, type ScenarioDemande,
  type Synthese, type SyntheseEvaluee, type ValeurCatalogue, type ValeurCritere } from "@parcours/geodata-model";
import { enregistrerSynthese, ErreurGeoData, lireSyntheses, type SynthesesRecues } from "../../client";
import { IconeTabler } from "../IconeTabler";
import { SectionPliable, useSections } from "./SectionPliable";
import { Valeur, valeurExacte } from "./Valeur";
import "./multicritere.css";

/** Saisie non enregistrée, gardée hors de l'écran ; absente quand tout est enregistré. */
export interface BrouillonSynthese { readonly zoneId: string; readonly contenu: Synthese; readonly base: number | null }

const enAnglais = () => document.documentElement.lang === "en";
/** Noms de départ des scénarios, dans la langue de la personne : une saisie comme une autre, qu'elle change. */
const depart = () => syntheseVide(enAnglais() ? { a: "Cautious", b: "Central", c: "Favourable" } : { a: "Prudent", b: "Central", c: "Favorable" });
const instant = (iso: string) => new Date(iso).toLocaleString(enAnglais() ? "en-GB" : "fr-CH",
  { timeZone: "Europe/Zurich", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
const SAISIE_VIDE: ValeurCritere = { mode: "saisie", valeur: null, unite: "", origine: "" };
const pareil = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const ecrit = (n: number | null) => n === null ? "" : valeurExacte(n);
/** `null` pour un champ vide, `undefined` pour un texte qui n'est pas un nombre admis. */
export function lireNombre(s: string, min = -1e12, max = 1e12): number | null | undefined {
  const t = s.replace(/[\s\u00a0\u202f]/g, "").replace(",", ".");
  if (!t) return null;
  const n = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
  return n >= min && n <= max ? n : undefined;
}

type Refus = (cle: string, refuse: boolean) => void;
/** Un nombre refusé reste écrit, signalé, et empêche d'enregistrer : il n'est jamais remplacé en silence. */
function Nombre({ libelle, valeur, changer, min, max, refus, nom }: { libelle: ReactNode; valeur: number | null; changer: (n: number | null) => void;
  min?: number; max?: number; refus: Refus; nom?: string }) {
  const cle = useId();
  const [ecriture, ecrire] = useState(() => ecrit(valeur));
  const lu = lireNombre(ecriture, min, max);
  useEffect(() => () => refus(cle, false), [cle, refus]);
  return <label><span>{libelle}</span><input inputMode="decimal" autoComplete="off" value={ecriture} aria-invalid={lu === undefined || undefined} data-gd-champ={nom}
    onChange={e => { ecrire(e.target.value); const n = lireNombre(e.target.value, min, max); refus(cle, n === undefined); changer(n ?? null); }} />
    {lu === undefined && <small role="alert">{min === 0 && max === 100 ? "Un nombre de 0 à 100." : "Un nombre attendu."}</small>}</label>;
}
const Texte = ({ libelle, valeur, changer, max, nom }: { libelle: ReactNode; valeur: string; changer: (s: string) => void; max: number; nom?: string }) =>
  <label><span>{libelle}</span><input value={valeur} maxLength={max} autoComplete="off" data-gd-champ={nom} onChange={e => changer(e.target.value)} /></label>;

const cleValeur = (v: { analyse: string; rubrique: string }) => v.analyse + "/" + v.rubrique;
/** Saisie d'une valeur, ou reprise d'une rubrique du catalogue : dans ce cas aucune valeur n'est copiée. */
function ChampsValeur({ valeur, changer, catalogue, refus }: { valeur: ValeurCritere; changer: (v: ValeurCritere) => void; catalogue: readonly ValeurCatalogue[]; refus: Refus }) {
  const absente = valeur.mode === "catalogue" && !catalogue.some(c => cleValeur(c) === cleValeur(valeur));
  return <>
    <label><span>Valeur</span><select data-gd-champ="mode" value={valeur.mode === "saisie" ? "" : cleValeur(valeur)} onChange={e => {
      const c = catalogue.find(x => cleValeur(x) === e.target.value);
      changer(c ? { mode: "catalogue", analyse: c.analyse, rubrique: c.rubrique, lecture: c.lecture } : SAISIE_VIDE);
    }}>
      <option value="">Saisie par vous</option>
      {valeur.mode === "catalogue" && absente && <option value={cleValeur(valeur)}>{NOMS_RUBRIQUES[valeur.rubrique] ?? "Valeur du catalogue"}{" · "}{valeur.analyse}</option>}
      {catalogue.map(c => <option key={cleValeur(c)} value={cleValeur(c)}>{NOMS_RUBRIQUES[c.rubrique]}{" · "}{c.analyse}</option>)}
    </select></label>
    {valeur.mode === "saisie" && <>
      <Nombre libelle="Votre valeur" nom="valeur" valeur={valeur.valeur} refus={refus} changer={n => changer({ ...valeur, valeur: n })} />
      <Texte libelle="Unité" valeur={valeur.unite} max={20} changer={unite => changer({ ...valeur, unite })} />
      <Texte libelle="D’où vient cette valeur" nom="origine" valeur={valeur.origine} max={300} changer={origine => changer({ ...valeur, origine })} />
    </>}
  </>;
}
/** Source remplacée : la nouvelle valeur est montrée, et reprise seulement sur demande. */
function Relire({ valeur, changer, catalogue }: { valeur: ValeurCritere; changer: (v: ValeurCritere) => void; catalogue: readonly ValeurCatalogue[] }) {
  const c = valeur.mode === "catalogue" ? catalogue.find(x => cleValeur(x) === cleValeur(valeur)) : undefined;
  if (!c || valeur.mode !== "catalogue" || pareil(c.lecture, valeur.lecture)) return null;
  return <button type="button" data-gd-relire onClick={() => changer({ ...valeur, lecture: c.lecture })}>
    <IconeTabler nom="rotate-clockwise" /><span>Reprendre la valeur actuelle</span> <Valeur v={c.valeur} unite={c.unite || null} /></button>;
}

const NonEvalue = ({ motif }: { motif: string }) => <span className="gd-multicritere-absent"><span>Non évalué</span><br /><small>{motif}</small></span>;
const Nomme = ({ nom, defaut }: { nom: string; defaut: string }) => nom.trim() ? <span translate="no">{nom}</span> : <span>{defaut}</span>;
/** Compte suivi de son nom, chacun dans son fragment pour la traduction. */
const Compte = ({ n, un, des }: { n: number; un: string; des: string }) => <><span translate="no">{n}</span> <span>{n > 1 ? des : un}</span></>;

const LIGNES: readonly ({ readonly champ: Exclude<keyof ScenarioDemande, "nom">; readonly nom: string; readonly part?: true } | { readonly resultat: "besoin" | "solvable" | "captee"; readonly nom: string })[] = [
  { champ: "variationMenages", nom: "Variation du nombre de ménages" },
  { champ: "aRemplacer", nom: "Logements à remplacer" },
  { champ: "disponibles", nom: "Logements déjà disponibles" },
  { resultat: "besoin", nom: "Besoin de logements" },
  { champ: "partSegment", nom: "Part du segment étudié (%)", part: true },
  { champ: "partSolvable", nom: "Part solvable (%)", part: true },
  { resultat: "solvable", nom: "Demande solvable du segment" },
  { champ: "partCaptee", nom: "Part captée par l’opération (%)", part: true },
  { resultat: "captee", nom: "Demande captée" },
];

function Resultat({ s, r, changer, refus, sections }: { s: Synthese; r: SyntheseEvaluee; changer: (n: number | null) => void; refus: Refus; sections: ReturnType<typeof useSections> }) {
  const t = r.total, evalues = r.criteres.filter(c => c.note.etat === "évalué").length;
  const total = t.etat === "aucun" ? <p data-gd-total="aucun">{t.motif}</p> : <>
    <p className="gd-multicritere-points" data-gd-total={t.etat}><strong><Valeur v={t.points} unite={null} /></strong> <span>points acquis sur</span> <Valeur v={t.poidsEvalue} unite={null} /></p>
    <div className="gd-multicritere-jauge" aria-hidden="true"><i style={{ width: t.points + "%" }} /><b style={{ width: t.poidsEvalue - t.points + "%" }} /><u style={{ width: 100 - t.poidsEvalue + "%" }} /></div>
    {t.etat === "partiel" && <p><small>Hachuré : critères non évalués, jamais comptés comme zéro.</small></p>}
  </>;
  return <aside className="gd-multicritere-resultat" aria-live="polite">
    <h3>Résultat</h3>
    <div className="gd-multicritere-pastilles">
      {r.verdict === "écartée" && <strong className="gd-multicritere-pastille" data-gd-verdict="ecartee">Écartée par vos contraintes</strong>}
      {r.verdict === "à vérifier" && <strong className="gd-multicritere-pastille" data-gd-verdict="a-verifier">Contraintes à vérifier</strong>}
      {t.etat === "partiel" && <strong className="gd-multicritere-pastille" data-gd-verdict="partiel">Total partiel</strong>}
    </div>
    {r.verdict === "écartée" ? <div className="gd-multicritere-second"><p>Le total ci-dessous ne compense pas une contrainte non respectée.</p>{total}</div> : total}
    <dl>
      {t.etat === "partiel" && <><dt>Total possible sur 100</dt><dd><Valeur v={t.minimum} unite={null} /> – <Valeur v={t.maximum} unite={null} /></dd></>}
      <dt>Critères évalués</dt><dd><span translate="no">{evalues} / {r.criteres.length}</span></dd>
      <dt>Contraintes respectées</dt><dd><span translate="no">{r.contraintes.filter(c => c.etat === "respectée").length} / {r.contraintes.length}</span></dd>
    </dl>
    <SectionPliable nom="stabilite" sections={sections} titre="Stabilité aux poids" resume="Sur les critères évalués seulement">
      <div className="gd-multicritere-champs"><Nombre libelle="Déplacement des poids à essayer (points)" nom="deplacement" min={0} max={100} valeur={s.deplacement} refus={refus} changer={changer} /></div>
      {r.stabilite.etat === "non évalué" ? <NonEvalue motif={r.stabilite.motif} /> : <dl data-gd-stabilite>
        <dt>Points les plus bas</dt><dd><Valeur v={r.stabilite.bas} unite={null} /></dd>
        <dt>Points les plus hauts</dt><dd><Valeur v={r.stabilite.haut} unite={null} /></dd>
        <dt>Critère le plus sensible</dt><dd><Nomme nom={s.criteres.find(c => r.stabilite.etat === "évalué" && c.id === r.stabilite.sensible)?.nom ?? ""} defaut="Critère sans nom" /></dd>
      </dl>}
      <p><small>Les autres critères évalués absorbent l’écart au prorata. Un critère non évalué n’entre pas dans ce calcul.</small></p>
    </SectionPliable>
  </aside>;
}

/** Synthèse de la zone (PLA-504, PLA-507, PLA-508). Critères, poids, seuils et hypothèses viennent de la personne seule. */
export function Multicritere({ zoneId, revision, brouillon, fermer }: { zoneId: string; revision: number;
  brouillon?: RefObject<BrouillonSynthese | undefined> | undefined; fermer: () => void }) {
  const garde = brouillon?.current?.zoneId === zoneId ? brouillon.current : undefined;
  const [lu, recevoir] = useState<SynthesesRecues>();
  const [s, saisir] = useState<Synthese | undefined>(garde?.contenu);
  const [base, fixer] = useState<number | null>(garde?.base ?? null);
  const [enregistre, noter] = useState<Synthese | undefined>();
  const [ouverte, designer] = useState<number | null>(null);
  const [message, dire] = useState<{ texte: string; alerte?: true }>();
  const [occupe, attendre] = useState(false);
  // Dernière version écrite ailleurs pendant la saisie : la personne choisit d'enregistrer après elle, ou d'abandonner.
  const [conflit, opposer] = useState<number | null>(null);
  const choix = useRef<HTMLDivElement>(null);
  useEffect(() => { if (conflit !== null) choix.current?.focus(); }, [conflit]);
  const [refuses, compterRefus] = useState<ReadonlySet<string>>(() => new Set());
  // Une version rouverte recrée les champs : leur écriture repart de son contenu.
  const [edition, renouveler] = useState(0);
  const sections = useSections();
  const titre = useRef<HTMLHeadingElement>(null);
  const cle = useRef<{ envoi: string; cle: string }>(undefined);
  const refus = useCallback<Refus>((k, refuse) => compterRefus(avant => {
    if (avant.has(k) === refuse) return avant;
    const suite = new Set(avant);
    if (refuse) suite.add(k); else suite.delete(k);
    return suite;
  }), []);
  const poser = (contenu: Synthese) => { saisir(contenu); noter(contenu); renouveler(n => n + 1); };
  const lire = async (version?: number, garder = false) => {
    attendre(true);
    dire(undefined);
    try {
      const r = await lireSyntheses(zoneId, revision, version);
      const contenu = r.courante ? lireSynthese(r.courante.contenu) : depart();
      if (!contenu) { dire({ texte: "Cette version n’a pas pu être relue.", alerte: true }); return; }
      recevoir(r);
      if (!garder) opposer(null);
      // Une version ancienne se rouvre comme point de départ : l'enregistrer en ajoute une nouvelle au bout de la liste.
      if (!garder) { poser(contenu); designer(r.courante?.version ?? null); fixer(r.versions[0]?.version ?? null); }
    } catch (e) {
      dire({ texte: e instanceof ErreurGeoData && e.statut === 404 ? "La zone a changé : fermez puis rouvrez le diagramme." : "La synthèse n’a pas pu être lue.", alerte: true });
    } finally { attendre(false); }
  };
  useEffect(() => { void lire(undefined, !!garde); titre.current?.focus(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const ancienne = ouverte !== base && enregistre !== undefined;
  // La zone a été enregistrée depuis cette version : la fiche attend une version relue, même sans autre changement.
  const aRelire = enregistre !== undefined && lu?.versions.some(v => v.version === ouverte && v.revisionZone !== revision) === true;
  const modifie = !!s && !pareil(s, enregistre) && !(enregistre === undefined && !garde);
  useLayoutEffect(() => {
    if (brouillon) brouillon.current = s && modifie ? { zoneId, contenu: s, base } : undefined;
  }, [brouillon, s, modifie, base, zoneId]);

  const enTete = <div className="gd-multicritere-tete">
    <button type="button" onClick={fermer} disabled={occupe} data-gd-retour-catalogue><IconeTabler nom="arrow-left" /><span>Catalogue</span></button>
    <h2 ref={titre} tabIndex={-1}>Synthèse de la zone</h2>
    {s && lu && <button type="button" className="gd-multicritere-principal" disabled={occupe || conflit !== null || (!modifie && !ancienne && !aRelire) || refuses.size > 0} onClick={() => void enregistrer()} data-gd-enregistrer-synthese>
      <IconeTabler nom="device-floppy" /><span>Enregistrer une version</span></button>}
  </div>;
  const avis = message && <p role={message.alerte ? "alert" : "status"}>{message.texte}</p>;
  if (!s || !lu) return <section className="gd-thematique gd-multicritere" aria-label="Synthèse de la zone">{enTete}{avis ?? <p role="status">Lecture de la synthèse…</p>}</section>;

  async function enregistrer(sur = base) {
    const contenu = s && lireSynthese(s);
    if (!contenu) { dire({ texte: "Une saisie n’est pas admise : corrigez-la avant d’enregistrer.", alerte: true }); return; }
    // La même saisie renvoyée après une réponse perdue garde sa clé : le serveur rend la version déjà écrite.
    const envoi = JSON.stringify([zoneId, revision, sur, contenu]);
    if (cle.current?.envoi !== envoi) cle.current = { envoi, cle: crypto.randomUUID() };
    attendre(true);
    dire(undefined);
    try {
      const v = await enregistrerSynthese({ zoneId, revision, base: sur, contenu }, cle.current.cle);
      noter(contenu);
      fixer(v.version);
      designer(v.version);
      recevoir(avant => avant && { ...avant, versions: [v, ...avant.versions.filter(x => x.version !== v.version)] });
      opposer(null);
      dire({ texte: "Version enregistrée." });
    } catch (e) {
      if (e instanceof ErreurGeoData && e.code === "conflit") {
        try {
          const r = await lireSyntheses(zoneId, revision);
          recevoir(r);
          opposer(r.versions[0]?.version ?? null);
        } catch { dire({ texte: "Une autre version a été enregistrée, mais elle n’a pas pu être lue. Votre saisie est gardée : réessayez.", alerte: true }); }
        return;
      }
      dire({ texte: e instanceof ErreurGeoData ? e.message : "La version n’a pas pu être enregistrée.", alerte: true });
    } finally { attendre(false); }
  }

  const catalogue = lu.catalogue, r = evaluerSynthese(s, catalogue), somme = sommePoids(s.criteres);
  const critere = (id: string, plus: Partial<Critere>) => saisir({ ...s, criteres: s.criteres.map(c => c.id === id ? { ...c, ...plus } : c) });
  const contrainte = (id: string, plus: Partial<Contrainte>) => saisir({ ...s, contraintes: s.contraintes.map(c => c.id === id ? { ...c, ...plus } : c) });
  const demande = (plus: Partial<Synthese["demande"]>) => saisir({ ...s, demande: { ...s.demande, ...plus } });
  const scenario = (k: CleScenario, plus: Partial<ScenarioDemande>) => demande({ scenarios: { ...s.demande.scenarios, [k]: { ...s.demande.scenarios[k], ...plus } } });
  const ecartees = lu.plusieursSources.length > 0 && <p data-gd-plusieurs-sources><span>Non proposées, car chacune vient de plusieurs sources à la fois :</span>{" "}
    {lu.plusieursSources.map((x, i) => <span key={cleValeur(x)}>{i > 0 && ", "}<span>{NOMS_RUBRIQUES[x.rubrique] ?? "Valeur du catalogue"}</span>{" ("}<span>{x.analyse}</span>{")"}</span>)}</p>;
  const nouveau = (nom: string) => { const id = crypto.randomUUID(); sections.basculer(nom + id, true); return id; };
  const absents = r.criteres.filter(c => c.note.etat === "non évalué").length;
  const atteintes = r.opportunites.filter(o => o.atteinte).length;
  const { besoin, solvable } = { besoin: r.demande.ecartBesoin, solvable: r.demande.ecartSolvable };

  return <section className="gd-thematique gd-multicritere" aria-label="Synthèse de la zone">
    {enTete}
    <p>Les critères, les poids et les seuils sont les vôtres. Fadi n’en propose aucun et ne recommande rien.</p>
    {avis}
    {conflit !== null && <div ref={choix} tabIndex={-1} role="alert" data-gd-conflit={conflit}>
      <p><span>Une autre version a été enregistrée pendant votre saisie :</span> <span translate="no">{conflit}</span>. <span>Votre saisie est gardée, rien n’est écrasé.</span></p>
      <div className="gd-multicritere-tete">
        <button type="button" disabled={occupe || refuses.size > 0} data-gd-enregistrer-apres onClick={() => void enregistrer(conflit)}><IconeTabler nom="device-floppy" /><span>Enregistrer ma saisie après elle</span></button>
        <button type="button" disabled={occupe} data-gd-abandonner onClick={() => void lire()}><IconeTabler nom="trash" /><span>Abandonner ma saisie et ouvrir la dernière version</span></button>
      </div>
    </div>}
    {modifie && <p role="status" data-gd-non-enregistre>Modifications non enregistrées.</p>}
    {aRelire && !ancienne && !modifie && <p role="status" data-gd-a-relire>La zone a été modifiée depuis cette version : vérifiez la synthèse, puis enregistrez-la.</p>}
    {ancienne && !modifie && <p role="status"><span>Version rouverte :</span> <span translate="no">{ouverte}</span>. <span>Enregistrez-la pour la reprendre dans une nouvelle version.</span></p>}
    <div className="gd-multicritere-grille" key={edition}>
      <Resultat s={s} r={r} refus={refus} sections={sections} changer={deplacement => saisir({ ...s, deplacement })} />
      <div>
        <SectionPliable nom="criteres" sections={sections} titre={<><IconeTabler nom="adjustments-horizontal" /><span>Critères et poids</span></>}
          resume={<><Compte n={s.criteres.length} un="critère" des="critères" /> · <span>poids</span> <Valeur v={somme} unite="%" />{absents > 0 && <> · <Compte n={absents} un="non évalué" des="non évalués" /></>}</>}>
          {s.criteres.length > 0 && Math.abs(somme - 100) > 1e-6 && <p role="alert" data-gd-somme><span>Les poids font</span> <Valeur v={somme} unite="%" />. <span>Aucun total n’est donné tant qu’ils ne font pas 100 %.</span></p>}
          {ecartees}
          {r.criteres.map(({ critere: c, valeur, note }) => <SectionPliable key={c.id} nom={"critere" + c.id} sections={sections}
            titre={<Nomme nom={c.nom} defaut="Critère sans nom" />}
            resume={<>{valeur.etat === "évalué" ? <Valeur v={valeur.valeur} unite={valeur.unite || null} /> : <span>Non évalué</span>} · {c.poids === null ? <span>Poids non saisi</span> : <><span>poids</span> <Valeur v={c.poids} unite="%" /></>}</>}>
            <div className="gd-multicritere-champs" data-gd-critere>
              <Texte libelle="Nom" nom="nom" valeur={c.nom} max={120} changer={nom => critere(c.id, { nom })} />
              <ChampsValeur valeur={c.valeur} catalogue={catalogue} refus={refus} changer={v => critere(c.id, { valeur: v })} />
              <Nombre libelle="Valeur qui vaut 0" nom="zero" valeur={c.valeurZero} refus={refus} changer={valeurZero => critere(c.id, { valeurZero })} />
              <Nombre libelle="Valeur qui vaut 100" nom="cent" valeur={c.valeurCent} refus={refus} changer={valeurCent => critere(c.id, { valeurCent })} />
              <Nombre libelle="Poids (%)" nom="poids" min={0} max={100} valeur={c.poids} refus={refus} changer={poids => critere(c.id, { poids })} />
              <Nombre libelle="Opportunité à partir de la note (facultatif)" nom="seuil" min={0} max={100} valeur={c.seuilOpportunite} refus={refus} changer={seuilOpportunite => critere(c.id, { seuilOpportunite })} />
            </div>
            <Relire valeur={c.valeur} catalogue={catalogue} changer={v => critere(c.id, { valeur: v })} />
            {note.etat === "évalué" ? <p data-gd-note><span>Note sur 100 :</span> <Valeur v={note.note} unite={null} /></p> : <p><NonEvalue motif={note.motif} /></p>}
            <button type="button" onClick={() => saisir({ ...s, criteres: s.criteres.filter(x => x.id !== c.id) })}><IconeTabler nom="trash" /><span>Retirer ce critère</span></button>
          </SectionPliable>)}
          <button type="button" data-gd-ajouter="critere" disabled={s.criteres.length >= LIMITES_SYNTHESE.criteres} onClick={() => saisir({ ...s, criteres: [...s.criteres,
            { id: nouveau("critere"), nom: "", valeur: SAISIE_VIDE, valeurZero: null, valeurCent: null, poids: null, seuilOpportunite: null }] })}>
            <IconeTabler nom="plus" /><span>Ajouter un critère</span></button>
        </SectionPliable>

        <SectionPliable nom="contraintes" sections={sections} titre={<><IconeTabler nom="alert-triangle" /><span>Contraintes éliminatoires</span></>}
          resume={<Compte n={s.contraintes.length} un="contrainte" des="contraintes" />}>
          {ecartees}
          {r.contraintes.map(({ contrainte: c, valeur, etat, motif }) => <SectionPliable key={c.id} nom={"contrainte" + c.id} sections={sections}
            titre={<Nomme nom={c.nom} defaut="Contrainte sans nom" />} resume={<span data-gd-contrainte-etat={etat}>{{ "respectée": "Respectée", "non respectée": "Non respectée", "non évaluée": "Non évaluée" }[etat]}</span>}>
            <div className="gd-multicritere-champs" data-gd-contrainte>
              <Texte libelle="Nom" nom="nom" valeur={c.nom} max={120} changer={nom => contrainte(c.id, { nom })} />
              <ChampsValeur valeur={c.valeur} catalogue={catalogue} refus={refus} changer={v => contrainte(c.id, { valeur: v })} />
              <label><span>Sens</span><select value={c.sens} data-gd-champ="sens" onChange={e => contrainte(c.id, { sens: e.target.value === "minimum" ? "minimum" : "maximum" })}>
                <option value="minimum">Au moins</option><option value="maximum">Au plus</option></select></label>
              <Nombre libelle="Seuil" nom="seuil" valeur={c.seuil} refus={refus} changer={seuil => contrainte(c.id, { seuil })} />
            </div>
            <Relire valeur={c.valeur} catalogue={catalogue} changer={v => contrainte(c.id, { valeur: v })} />
            {valeur.etat === "évalué" && <p><span>Valeur lue :</span> <Valeur v={valeur.valeur} unite={valeur.unite || null} /></p>}
            {motif && <p>{motif}</p>}
            <button type="button" onClick={() => saisir({ ...s, contraintes: s.contraintes.filter(x => x.id !== c.id) })}><IconeTabler nom="trash" /><span>Retirer cette contrainte</span></button>
          </SectionPliable>)}
          <button type="button" data-gd-ajouter="contrainte" disabled={s.contraintes.length >= LIMITES_SYNTHESE.contraintes} onClick={() => saisir({ ...s, contraintes: [...s.contraintes,
            { id: nouveau("contrainte"), nom: "", valeur: SAISIE_VIDE, sens: "minimum", seuil: null }] })}>
            <IconeTabler nom="plus" /><span>Ajouter une contrainte</span></button>
        </SectionPliable>

        <SectionPliable nom="opportunites" sections={sections} titre={<><IconeTabler nom="focus-2" /><span>Opportunités</span></>}
          resume={<><Compte n={s.opportunites.length} un="saisie par vous" des="saisies par vous" /> · <Compte n={atteintes} un="calculée" des="calculées" /></>}>
          <h4>Saisies par vous, sans calcul</h4>
          {s.opportunites.map(o => { const maj = (plus: Partial<typeof o>) => saisir({ ...s, opportunites: s.opportunites.map(x => x.id === o.id ? { ...x, ...plus } : x) });
            return <div key={o.id} className="gd-multicritere-champs" data-gd-opportunite>
              <Texte libelle="Nom" nom="nom" valeur={o.nom} max={120} changer={nom => maj({ nom })} />
              <Texte libelle="Observation" valeur={o.texte} max={1000} changer={texte => maj({ texte })} />
              <button type="button" onClick={() => saisir({ ...s, opportunites: s.opportunites.filter(x => x.id !== o.id) })}><IconeTabler nom="trash" /><span>Retirer cette opportunité</span></button>
            </div>; })}
          <button type="button" data-gd-ajouter="opportunite" disabled={s.opportunites.length >= LIMITES_SYNTHESE.opportunites}
            onClick={() => saisir({ ...s, opportunites: [...s.opportunites, { id: crypto.randomUUID(), nom: "", texte: "" }] })}>
            <IconeTabler nom="plus" /><span>Ajouter une opportunité</span></button>
          <h4>Calculées d’après vos seuils</h4>
          {!r.opportunites.length && <p>Aucun critère n’a de seuil d’opportunité.</p>}
          <dl data-gd-opportunites-calculees>{r.opportunites.map(({ critere: c, note, atteinte }) => <div key={c.id}>
            <dt><Nomme nom={c.nom} defaut="Critère sans nom" /><br /><small>{note.etat === "évalué" && <><span>Note sur 100 :</span> <Valeur v={note.note} unite={null} /> · </>}<span>seuil</span> <Valeur v={c.seuilOpportunite!} unite={null} /></small></dt>
            <dd>{atteinte === null ? <NonEvalue motif={note.motif ?? ""} /> : <span>{atteinte ? "Seuil atteint" : "Seuil non atteint"}</span>}</dd></div>)}</dl>
        </SectionPliable>

        <SectionPliable nom="demande" sections={sections} titre={<><IconeTabler nom="building" /><span>Demande immobilière</span></>} resume="Trois scénarios, d’après vos hypothèses">
          <p>Le besoin n’est pas une demande solvable. Sans part solvable, seul le besoin est donné.</p>
          <div className="gd-multicritere-champs">
            <Texte libelle="D’où viennent ces hypothèses" nom="origine-demande" valeur={s.demande.origine} max={300} changer={origine => demande({ origine })} />
            <Texte libelle="Période étudiée" valeur={s.demande.periode} max={60} changer={periode => demande({ periode })} />
            <Texte libelle="Segment étudié" valeur={s.demande.segment} max={120} changer={segment => demande({ segment })} />
          </div>
          <div className="gd-multicritere-scenarios" role="group" aria-label="Scénarios de demande">
            <div className="gd-multicritere-ligne"><span>Nom du scénario</span>{CLES_SCENARIOS.map(k => <Texte key={k} libelle="Nom du scénario" nom={"scenario-" + k} valeur={s.demande.scenarios[k].nom} max={40} changer={nom => scenario(k, { nom })} />)}</div>
            {LIGNES.map(l => <div key={l.nom} className="gd-multicritere-ligne" data-gd-ligne={"champ" in l ? l.champ : l.resultat} data-resultat={"resultat" in l || undefined}>
              <span>{l.nom}</span>
              {CLES_SCENARIOS.map(k => {
                if ("champ" in l) return <Nombre key={k} libelle={<>{l.nom} · <span translate="no">{s.demande.scenarios[k].nom}</span></>} refus={refus} valeur={s.demande.scenarios[k][l.champ]}
                  {...(l.part ? { min: 0, max: 100 } : { min: l.champ === "variationMenages" ? -1e9 : 0, max: 1e9 })} changer={n => scenario(k, { [l.champ]: n })} />;
                const v = r.demande.scenarios[k][l.resultat];
                return <span key={k}>{v.etat === "évalué" ? <Valeur v={v.valeur} unite={null} /> : <NonEvalue motif={v.motif} />}
                  {"excedent" in v && v.excedent > 0 && <><br /><small><span>excédent :</span> <Valeur v={v.excedent} unite={null} /></small></>}</span>;
              })}
            </div>)}
          </div>
          {([["Écart du besoin entre vos scénarios évalués :", besoin], ["Écart de la demande solvable entre vos scénarios évalués :", solvable]] as const).map(([nom, e]) => e &&
            <p key={nom}><span>{nom}</span> <Valeur v={e.minimum} unite={null} /> – <Valeur v={e.maximum} unite={null} /> <span>logements</span> (<span translate="no">{e.scenarios} / 3</span>)</p>)}
          {besoin && <p><small>Un écart entre hypothèses n’est pas un intervalle de confiance.</small></p>}
        </SectionPliable>

        <SectionPliable nom="versions" sections={sections} titre={<><IconeTabler nom="bookmarks" /><span>Versions</span></>}
          resume={lu.versions[0] ? <><span>Dernière version :</span> <span translate="no">{lu.versions[0].version}</span></> : "Aucune version enregistrée"}>
          {modifie && lu.versions.length > 0 && <p>Enregistrez vos modifications avant de rouvrir une autre version.</p>}
          {lu.versions.map(v => <button type="button" key={v.version} data-gd-version={v.version} disabled={occupe || modifie} onClick={() => void lire(v.version)}>
            <IconeTabler nom="arrow-back-up" /><span>Rouvrir la version</span> <span translate="no">{v.version}</span> · <span translate="no">{instant(v.creeLe)}</span>
            {v.revisionZone !== revision && <> · <span>zone modifiée depuis</span></>}</button>)}
        </SectionPliable>
      </div>
    </div>
  </section>;
}
