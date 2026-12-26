/**
 * (DC-3) Section « Comportements » d'un composant dynamique : répéter un objet, le montrer ou le cacher, réagir au clic,
 * sans écrire de formule. Une fiche écrit des règles ordinaires et les relit (`comportements-dynamiques` du modèle) ; une
 * formule écrite à la main s'affiche telle quelle, sans crayon. Les champs partent vides, et la phrase sous la fiche est
 * l'effet que le moteur obtient sur une copie du dessin.
 */
import {
  type Comportement, type ComposantDynamique, type Definition, type EffetComportement, type FormuleManuelle, type Id, type Modele, type Occurrence, type ParametreDynamique, type ValeurDynamique,
  DIRECTIONS_REPETITION, type DirectionRepetition, contexteFormule, ecrireComportement, effetComportement, estComposantDynamique, estParametreLongueur, evaluerParametres, evaluerSaisie, formaterLongueurUnite, formulesComportement, lireComportements, nomDynamique, retirerComportement,
} from "@parcours/sandbox-planche-model";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { NOMBRES } from "../../../lib/i18n";
import { type CleMessage, t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import { phraseDynamique } from "./note-dynamique";
import { lireLongueurUnite } from "./panneau-accrochage";
import type { AffichageLongueur } from "./panneau-dynamique";
import { useSectionInfo } from "./section-info";
import { SectionPliable } from "./section-pliable";

type Genre = Comportement["type"];
const T = (cle: string, args?: Record<string, string>): string => t(`planche.dynamique.comportement.${cle}` as CleMessage, args);
const ICONES = { repeter: "comportementRepeter", montrer: "comportementMontrer", clic: "comportementClic" } as const;
const pareil = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
const majuscule = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** Saisies d'une fiche. Une longueur relue garde sa valeur exacte tant que son texte n'est pas changé. */
export interface SaisieComportement {
  readonly genre: Genre;
  readonly objet: Id;
  readonly direction: DirectionRepetition | "";
  readonly parametre: string;
  readonly ecart: string;
  readonly debut: string;
  readonly fin: string;
  /** Valeurs en JSON : un texte et un nombre ne se confondent pas. Vide : pas encore donnée. */
  readonly valeurs: readonly [string, string];
}

export interface ContexteFiche {
  readonly dyn: ComposantDynamique;
  readonly affichage: AffichageLongueur;
  readonly nomObjet: (id: Id) => string;
}

const parametreDe = (dyn: ComposantDynamique, nom: string): ParametreDynamique | undefined => dyn.parametres.find((p) => p.nom === nom);
const nomParametre = (dyn: ComposantDynamique, nom: string): string => parametreDe(dyn, nom)?.option?.libelle || nom;
const enLongueur = (v: number, a: AffichageLongueur): string => formaterLongueurUnite(v, a.unite, a.separateur).replace(/ /g, "\u00a0");
const choixDe = (p: ParametreDynamique | undefined) => (p?.option?.choix ?? []).filter((c) => !c.valeur.trim().startsWith("=")).map((c) => ({ libelle: c.libelle, valeur: evaluerSaisie(c.valeur, { valeur: () => undefined }) }));

/** Valeur telle que le panneau l'écrit : libellé du choix, longueur dans l'unité du projet, nombre ou texte. */
export function direValeur(p: ParametreDynamique | undefined, v: ValeurDynamique, a: AffichageLongueur): string {
  const choix = choixDe(p).find((c) => c.valeur === v);
  if (choix) return choix.libelle;
  if (typeof v !== "number") return v;
  return p && estParametreLongueur(p) ? enLongueur(v, a) : v.toLocaleString(NOMBRES, { maximumFractionDigits: 6 });
}

export function saisieDe(c: Comportement | null, genre: Genre, a: AffichageLongueur): SaisieComportement {
  const vide: SaisieComportement = { genre, objet: "", direction: "", parametre: "", ecart: "", debut: "", fin: "", valeurs: ["", ""] };
  if (!c) return vide;
  if (c.type === "repeter") {
    const texte = (v: number | null) => (v === null ? "" : enLongueur(v, a));
    return { ...vide, objet: c.objet, direction: c.direction, parametre: c.longueur, ecart: texte(c.ecart), debut: texte(c.debut), fin: texte(c.fin) };
  }
  if (c.type === "montrer") return { ...vide, objet: c.objet, parametre: c.parametre, valeurs: [JSON.stringify(c.valeur), ""] };
  return { ...vide, parametre: c.parametre, valeurs: [JSON.stringify(c.valeurs[0]), JSON.stringify(c.valeurs[1])] };
}

/** « 0,4 » quitté devient « 0,4 m » : l'unité du projet s'ajoute au nombre tel qu'il est tapé, sans l'arrondir. */
export const avecUnite = (saisie: string, a: AffichageLongueur): string => {
  const unite = a.unite ?? "m";
  return unite !== "pieds-pouces" && /^\d+(?:[.,]\d+)?$/.test(saisie.trim()) ? `${saisie.trim()} ${unite}` : saisie;
};

/** Le comportement que la fiche décrit, ou ce qui l'empêche : les champs vides sont nommés, une saisie fausse aussi. */
export function lireFiche(s: SaisieComportement, ancien: Comportement | null, a: AffichageLongueur): { readonly c: Comportement } | { readonly motif: string } {
  const champs: [string, boolean][] = s.genre === "repeter" ? [["objet", !s.objet], ["direction", !s.direction], ["longueur", !s.parametre], ["ecart", !s.ecart.trim()]]
    : s.genre === "montrer" ? [["objet", !s.objet], ["selon", !s.parametre], ["valeur", !s.valeurs[0]]]
    : [["option", !s.parametre], ["premiere", !s.valeurs[0]], ["seconde", !s.valeurs[1]]];
  const vides = champs.filter(([, vide]) => vide).map(([cle]) => T(`champ.${cle}`));
  if (vides.length) return { motif: T("manque", { champs: vides.join(", ") }) };
  const valeurs = s.valeurs.map((v) => (v ? (JSON.parse(v) as ValeurDynamique) : ""));
  if (s.genre === "montrer") return { c: { type: "montrer", objet: s.objet, parametre: s.parametre, valeur: valeurs[0]! } };
  if (s.genre === "clic") return valeurs[0] === valeurs[1] ? { motif: T("valeurs-egales") } : { c: { type: "clic", parametre: s.parametre, valeurs: [valeurs[0]!, valeurs[1]!] } };
  const avant = ancien?.type === "repeter" ? ancien : null, relue = saisieDe(ancien, "repeter", a);
  const lire = (cle: "ecart" | "debut" | "fin"): number | null | undefined => {
    if (avant && s[cle] === relue[cle]) return avant[cle];
    if (!s[cle].trim()) return null;
    const v = lireLongueurUnite(s[cle].trim(), a.unite, a.separateur) ?? lireLongueurUnite(s[cle].trim(), a.unite, a.separateur === "." ? "," : ".");
    return v === null ? undefined : Number(v.toFixed(6));
  };
  const lus = { ecart: lire("ecart"), debut: lire("debut"), fin: lire("fin") };
  for (const cle of ["ecart", "debut", "fin"] as const) if (lus[cle] === undefined) return { motif: T("illisible", { champ: T(`champ.${cle}`) }) };
  if (!lus.ecart || lus.ecart <= 0) return { motif: T("ecart-nul") };
  for (const cle of ["debut", "fin"] as const) if ((lus[cle] ?? 0) < 0) return { motif: T("retrait-negatif", { champ: T(`champ.${cle}`) }) };
  // Un retrait nul n'est pas un retrait : la formule ne l'écrit pas.
  return { c: { type: "repeter", objet: s.objet, direction: s.direction as DirectionRepetition, longueur: s.parametre, ecart: lus.ecart, debut: lus.debut || null, fin: lus.fin || null } };
}

/** Effet du moteur, en une phrase ; `null` : il est refusé (les erreurs sont dites à part). */
export function phraseEffet(c: Comportement, e: EffetComportement, { dyn, affichage: a }: Pick<ContexteFiche, "dyn" | "affichage">): string | null {
  if (e.erreurs.length) return null;
  if (e.type === "repeter") return e.pas === null ? T("repeter.effet.1") : T("repeter.effet.n", { n: String(e.exemplaires), pas: enLongueur(e.pas, a) });
  if (e.type === "montrer") return e.visible === null ? null : T(e.visible ? "montrer.visible" : "montrer.cache");
  if (!e.valeurs || c.type !== "clic") return null;
  const p = parametreDe(dyn, c.parametre);
  return T("clic.effet", { parametre: nomParametre(dyn, c.parametre), a: direValeur(p, e.valeurs[0], a), b: direValeur(p, e.valeurs[1], a) });
}

const phraseEnsuite = (e: EffetComportement, a: AffichageLongueur): string => (e.type === "repeter" && e.ensuite ? T("repeter.ensuite", { longueur: enLongueur(e.ensuite.longueur, a), n: String(e.ensuite.exemplaires) }) : "");

/** Phrase d'une carte : la règle, et pour une répétition ce que le moteur en fait. */
export function phraseCarte(c: Comportement, e: EffetComportement, contexte: Pick<ContexteFiche, "dyn" | "affichage">): string {
  const { dyn, affichage: a } = contexte;
  if (c.type === "repeter") return T("repeter.regle", { longueur: nomParametre(dyn, c.longueur), ecart: enLongueur(c.ecart, a), effet: phraseEffet(c, e, contexte) ?? phraseDynamique(e.erreurs[0]!) });
  const p = parametreDe(dyn, c.parametre), parametre = nomParametre(dyn, c.parametre);
  if (c.type === "montrer") return T("montrer.regle", { parametre, valeur: direValeur(p, c.valeur, a) });
  return T("clic.regle", { parametre, a: direValeur(p, c.valeurs[0], a), b: direValeur(p, c.valeurs[1], a) });
}

/** « Se répète · se montre selon Porte · réagit au clic ». */
export function resumeComportements(lus: readonly (Comportement | FormuleManuelle)[], dyn: ComposantDynamique): string {
  const de = (g: Genre) => lus.filter((c) => (c.type === "formule" ? c.genre : c.type) === g);
  const noms = [...new Set(de("montrer").flatMap((c) => (c.type === "montrer" ? [nomParametre(dyn, c.parametre)] : [])))];
  const morceaux = [
    ...(de("repeter").length ? [T("resume.repeter")] : []),
    ...(noms.length ? [T("resume.montrer", { noms: noms.join(", ") })] : de("montrer").length ? [T("resume.montrer-formule")] : []),
    ...(de("clic").length ? [T("resume.clic")] : []),
  ];
  return morceaux.length ? majuscule(morceaux.join(" · ")) : T("aucun");
}

function Champ({ libelle, children }: { libelle: string; children: ReactNode }) {
  return <label className="planche-debit-champ"><span>{libelle}</span>{children}</label>;
}

/** Valeur d'un paramètre : son choix quand il a une liste, sinon une saisie lue à la sortie ou par Entrée. */
function ChampValeur({ cle, parametre: p, valeur, lecture, affichage: a, changer }: { cle: string; parametre: ParametreDynamique | undefined; valeur: string; lecture: boolean; affichage: AffichageLongueur; changer: (v: string) => void }) {
  const choix = choixDe(p), courante = valeur ? (JSON.parse(valeur) as ValeurDynamique) : null;
  const libelle = T(`champ.${cle}`);
  if (!p || choix.length) {
    return (
      <Champ libelle={libelle}>
        <select value={valeur} disabled={lecture || !p} translate="no" onChange={(e) => changer(e.target.value)} data-planche-comportement-champ={cle}>
          <option value="">{T("choisir")}</option>
          {courante !== null && !choix.some((c) => c.valeur === courante) && <option value={valeur}>{direValeur(p, courante, a)}</option>}
          {choix.map((c, i) => <option key={i} value={JSON.stringify(c.valeur)}>{c.libelle}</option>)}
        </select>
      </Champ>
    );
  }
  const lire = (saisie: string): string => {
    const s = saisie.trim();
    if (!s) return "";
    const m = estParametreLongueur(p) ? lireLongueurUnite(s, a.unite, a.separateur) ?? lireLongueurUnite(s, a.unite, a.separateur === "." ? "," : ".") : null;
    // Neuf décimales, comme le moteur lit la valeur du paramètre.
    return JSON.stringify(m === null ? evaluerSaisie(s.replace(/^=+/, ""), { valeur: () => undefined }) : Number(m.toFixed(9)));
  };
  const texte = courante === null ? "" : direValeur(p, courante, a);
  return (
    <Champ libelle={libelle}>
      <input key={valeur} defaultValue={texte} disabled={lecture} maxLength={200} translate="no" onBlur={(e) => { if (e.target.value !== texte) changer(lire(e.target.value)); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); changer(e.currentTarget.value === texte ? valeur : lire(e.currentTarget.value)); } }} data-planche-comportement-champ={cle} />
    </Champ>
  );
}

function Fiche({ modele, def, contexte, objets, genre, ancien, lecture, valider, supprimer, annuler }: {
  modele: Modele; def: Definition; contexte: ContexteFiche; objets: readonly Occurrence[]; genre: Genre; ancien: Comportement | null; lecture: boolean;
  valider: (dyn: ComposantDynamique) => void; supprimer: () => void; annuler: () => void;
}) {
  const { dyn, affichage: a, nomObjet } = contexte;
  const [s, setS] = useState(() => saisieDe(ancien, genre, a));
  const poser = (x: Partial<SaisieComportement>) => setS((avant) => ({ ...avant, ...x }));
  const cadre = useRef<HTMLDivElement>(null);
  useEffect(() => { cadre.current?.querySelector<HTMLElement>("select:not(:disabled), input:not(:disabled)")?.focus(); }, []);
  const resultat = useMemo(() => {
    const lue = lireFiche(s, ancien, a);
    if ("motif" in lue) return { motif: lue.motif };
    const { c } = lue, r = ecrireComportement(dyn, c, ancien);
    if (!r.ok) return { motif: c.type === "clic" ? T("clic.deja") : T("occupe", { nom: nomObjet(c.objet), attributs: r.occupes.map((x) => t(`planche.dynamique.attribut.${x}` as CleMessage)).join(", ") }) };
    if (!estComposantDynamique(r.dyn)) return { motif: t("planche.dynamique.erreur.limites") };
    return { c, dyn: r.dyn, effet: effetComportement(modele, def.id, r.dyn, c) };
  }, [s, ancien, dyn, a.unite, a.separateur, modele, def.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const effet = resultat.c ? resultat.effet : null;
  const pret = effet !== null && effet.erreurs.length === 0;
  const longueurs = useMemo(() => dyn.parametres.flatMap((p) => { const v = valeurNumerique(modele, def.id, dyn, p); return v === null ? [] : [{ p, v }]; }), [dyn, modele, def.id]);
  const manque = genre !== "clic" && objets.length === 0 ? "sans-objet" : genre === "repeter" ? (longueurs.length ? null : "sans-longueur") : dyn.parametres.length ? null : "sans-parametre";
  const p = parametreDe(dyn, s.parametre);
  const liste = (cle: string, valeur: string, options: readonly (readonly [string, string])[], changer: (v: string) => void, saisi: boolean) => (
    <Champ libelle={T(`champ.${cle}`)}>
      <select value={valeur} disabled={lecture} translate={saisi ? "no" : undefined} onChange={(e) => changer(e.target.value)} data-planche-comportement-champ={cle}>
        <option value="">{T("choisir")}</option>
        {options.map(([v, texte]) => <option key={v} value={v}>{texte}</option>)}
      </select>
    </Champ>
  );
  const longueur = (cle: "ecart" | "debut" | "fin") => (
    <Champ libelle={T(`champ.${cle}`)}>
      <input value={s[cle]} disabled={lecture} maxLength={40} inputMode="decimal" translate="no" placeholder={cle === "ecart" ? undefined : T("sans-retrait")} onChange={(e) => poser({ [cle]: e.target.value })} onBlur={() => poser({ [cle]: avecUnite(s[cle], a) })} data-planche-comportement-champ={cle} />
    </Champ>
  );
  const valeur = (cle: string, k: 0 | 1) => <ChampValeur key={`${cle}:${s.parametre}`} cle={cle} parametre={p} valeur={s.valeurs[k]} lecture={lecture} affichage={a} changer={(v) => setS((x) => ({ ...x, valeurs: k === 0 ? [v, x.valeurs[1]] : [x.valeurs[0], v] }))} />;
  const objet = () => liste("objet", s.objet, objets.map((o) => [o.id, nomObjet(o.id)] as const), (v) => poser({ objet: v }), true);
  const parametres = dyn.parametres.map((x) => [x.nom, x.option?.libelle || x.nom] as const);
  const choisirParametre = (nom: string) => poser({ parametre: nom, valeurs: ["", ""] });
  const ecrites = resultat.c ? formulesComportement(resultat.c) : null;
  return (
    <div ref={cadre} className="planche-comportement-fiche" role="group" aria-label={T(`titre.${genre}`)} data-planche-comportement-fiche={genre}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Escape") { e.preventDefault(); annuler(); } }}>
      <strong><IconeSandbox nom={ICONES[genre]} /> {T(`titre.${genre}`)}</strong>
      {manque ? <p className="inspecteur-aide" role="status" data-planche-comportement-manque>{T(manque)}</p> : <>
        {genre === "repeter" && <>
          {objet()}
          {liste("direction", s.direction, DIRECTIONS_REPETITION.map((d) => [d, T(`direction.${d}`)] as const), (v) => poser({ direction: v as DirectionRepetition | "" }), false)}
          {liste("longueur", s.parametre, longueurs.map(({ p: x, v }) => [x.nom, `${x.option?.libelle || x.nom} · ${enLongueur(v, a)}`] as const), (v) => poser({ parametre: v }), true)}
          {longueur("ecart")}{longueur("debut")}{longueur("fin")}
        </>}
        {genre === "montrer" && <>{objet()}{liste("selon", s.parametre, parametres, choisirParametre, true)}{valeur("valeur", 0)}</>}
        {genre === "clic" && <>{liste("option", s.parametre, parametres, choisirParametre, true)}{valeur("premiere", 0)}{valeur("seconde", 1)}</>}
        <p className="planche-comportement-effet" role="status" translate="no" data-planche-comportement-effet={pret ? "pret" : "incomplet"}>
          {resultat.c ? (pret ? [phraseEffet(resultat.c, effet!, { dyn: resultat.dyn, affichage: a }), phraseEnsuite(effet!, a)].filter(Boolean).join(" ") : [...new Set(effet!.erreurs.map((e) => phraseDynamique(e)))].join(" ")) : resultat.motif}
        </p>
        {ecrites && <details className="planche-comportement-formules" data-planche-comportement-formules>
          <summary>{T("formules")}</summary>
          {ecrites.regles.map((r) => <p key={r.attribut}><span>{t(`planche.dynamique.attribut.${r.attribut}` as CleMessage)}</span> <code translate="no">{r.formule}</code></p>)}
          {ecrites.surClic && <p><span>{T("carte.clic")}</span> <code translate="no">{ecrites.surClic}</code></p>}
        </details>}
      </>}
      <div className="planche-comportement-pied">
        {ancien && <button type="button" disabled={lecture} onClick={supprimer} data-planche-comportement-supprimer><IconeSandbox nom="menuSupprimer" /> {T("supprimer")}</button>}
        <button type="button" onClick={annuler} data-planche-comportement-annuler>{T("annuler")}</button>
        <button type="button" disabled={lecture || !pret} onClick={() => { if (resultat.c) valider(resultat.dyn); }} data-planche-comportement-valider><IconeSandbox nom="coche" /> {T("valider")}</button>
      </div>
    </div>
  );
}

/** Valeur numérique d'un paramètre aujourd'hui ; `null` : texte, ou en erreur. */
function valeurNumerique(m: Modele, definition: Id, dyn: ComposantDynamique, p: ParametreDynamique): number | null {
  const v = evaluerParametres(dyn, contexteFormule(m, definition)).valeurs[p.nom];
  return typeof v === "number" ? v : null;
}

type Ouverte = { readonly genre: Genre; readonly ancien: Comportement | null; readonly cle: string };

export function Comportements({ modele, def, dyn, affichage, lecture, objets, onDefinir }: {
  modele: Modele; def: Definition; dyn: ComposantDynamique; affichage: AffichageLongueur; lecture: boolean; objets: readonly Occurrence[];
  onDefinir: (dyn: ComposantDynamique) => void;
}) {
  const etat = useSectionInfo("dynamique-comportements"), { ouverte } = etat;
  const [fiche, setFiche] = useState<Ouverte | null>(null);
  const corps = useRef<HTMLDivElement>(null), retour = useRef<string | null>(null);
  const noms = new Map(objets.map((o) => { const d = modele.definitions[o.definition]; return [o.id, o.nom ?? (d ? nomDynamique(d) : o.id)] as const; }));
  const nomObjet = (id: Id): string => { const nom = noms.get(id); return nom === undefined ? id : [...noms.values()].filter((x) => x === nom).length > 1 ? `${nom} (${id})` : nom; };
  const contexte: ContexteFiche = { dyn, affichage, nomObjet };
  const lus = useMemo(() => lireComportements(dyn), [dyn]);
  // Un comportement retiré ou changé ailleurs (Annuler, « Formules ») ferme sa fiche : elle ne remplace rien d'autre.
  const active = fiche && (fiche.ancien === null || lus.some((c) => pareil(c, fiche.ancien))) ? fiche : null;
  const effets = useMemo(() => new Map(ouverte ? lus.flatMap((c) => (c.type === "repeter" ? [[c, effetComportement(modele, def.id, dyn, c)] as const] : [])) : []), [ouverte, lus, modele, def.id, dyn]);
  // Fermée, la fiche rend le curseur au bouton qui l'a ouverte, ou au premier de la section s'il n'est plus là.
  useEffect(() => {
    if (active || retour.current === null) return;
    const boutons = [...(corps.current?.querySelectorAll<HTMLButtonElement>("button[data-planche-comportement-ouvrir]") ?? [])];
    (boutons.find((b) => b.dataset.plancheComportementOuvrir === retour.current && !b.disabled) ?? boutons.find((b) => !b.disabled))?.focus();
    retour.current = null;
  }, [active]);
  const ouvrir = (x: Ouverte) => { retour.current = x.cle; setFiche(x); };
  const cleDe = (c: Comportement | FormuleManuelle): string => `${c.type === "formule" ? c.genre : c.type}:${c.type === "clic" ? "" : c.objet ?? ""}`;
  const neutre: EffetComportement = { type: "montrer", visible: null, erreurs: [] };
  const clicTenu = !!dyn.surClic?.trim();
  return (
    <SectionPliable nom="dynamique-comportements" titre={t("planche.dynamique.comportement")} etat={etat}
      resume={<span className="est-abregeable" translate="no" data-planche-comportement-resume>{resumeComportements(lus, dyn)}</span>}>
      <div ref={corps} className="planche-comportements" data-planche-comportements={lus.length}>
        {active ? (
          <Fiche key={active.cle} modele={modele} def={def} contexte={contexte} objets={objets} genre={active.genre} ancien={active.ancien} lecture={lecture}
            valider={(d) => { onDefinir(d); setFiche(null); }} supprimer={() => { if (active.ancien) onDefinir(retirerComportement(dyn, active.ancien)); setFiche(null); }} annuler={() => setFiche(null)} />
        ) : <>
          {lus.map((c) => {
            const genre = c.type === "formule" ? c.genre : c.type, cle = cleDe(c);
            const titre = genre === "clic" ? T("carte.clic") : T(`carte.${genre}`, { nom: nomObjet((c as { objet: Id }).objet) });
            return (
              <div key={cle} className="planche-comportement-carte" data-planche-comportement={cle}>
                <IconeSandbox nom={ICONES[genre]} />
                <div>
                  <strong translate="no">{titre}</strong>
                  {c.type === "formule" ? <small data-planche-comportement-manuel>{T("carte.formule")} <code translate="no">{c.formule}</code></small>
                    : <small translate="no">{c.type !== "repeter" ? phraseCarte(c, neutre, contexte) : effets.has(c) ? phraseCarte(c, effets.get(c)!, contexte) : null}</small>}
                </div>
                {c.type !== "formule" && <button type="button" disabled={lecture} onClick={() => ouvrir({ genre: c.type, ancien: c, cle })} aria-label={T("modifier", { titre })} title={T("modifier", { titre })} translate="no" data-planche-comportement-ouvrir={cle}><IconeSandbox nom="menuRenommer" /></button>}
              </div>
            );
          })}
          <div className="planche-comportement-ajouts">
            {(["repeter", "montrer", "clic"] as const).map((g) => (
              <button key={g} type="button" disabled={lecture || (g === "clic" && clicTenu)} title={g === "clic" && clicTenu ? T("clic.deja") : undefined} onClick={() => ouvrir({ genre: g, ancien: null, cle: `+${g}` })} data-planche-comportement-ouvrir={`+${g}`}>
                <IconeSandbox nom={ICONES[g]} /> <span>{T(`ajouter.${g}`)}</span>
              </button>
            ))}
          </div>
        </>}
      </div>
    </SectionPliable>
  );
}
