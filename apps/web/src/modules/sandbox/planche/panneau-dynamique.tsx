/**
 * Panneau « Composant dynamique » (extension, 25 novembre 2026 ; d'après les Dynamic Components de SketchUp). Pour le
 * composant sélectionné : la **portée** d'un changement (toutes les copies, ou celle-ci seulement : DC-1), puis en sections
 * pliées ses **options** (ce que l'utilisateur choisit), ses **comportements** (DC-3), le **tableau** de ses valeurs (DC-2) et ses **formules** : ses **paramètres** (valeur ou
 * formule, montrés ou non comme option), les **règles** de ses objets contenus (X, Y, Z, LenX, LenY, LenZ, RotX, RotY,
 * RotZ, Hidden, Material, Copies ; une formule lit « Parent! » ou un autre objet, « Pied!LenZ ») et son action **au clic**
 * (SET / ALTER, déclenchée par l'outil Interagir — phase 1, lot 1). Chaque changement est une opération de la Planche
 * (Annuler). Aucun code : des formules.
 */
import { ATTRIBUTS_DYNAMIQUES, type AttributDynamique, type ComposantDynamique, type ErreurDynamique, type Id, type Modele, type ParametreDynamique, type UniteSaisie, type ValeurDynamique, choixOptionGroupe, contexteFormule, estAvisDynamique, estComposantDynamique, estParametreLongueur, evaluerParametres, formaterLongueurUnite, nomParametreValide, nomDynamique, objetsPilotables, parametresProjetLus, saisieDuProjet } from "@parcours/sandbox-planche-model";
import { positionOptionDynamique } from "@parcours/sandbox-planche-model";
import { grapheFormulesDynamiques } from "@parcours/sandbox-planche-model";
import { ChampFormuleDynamique,GrapheFormules } from "./aide-formule-dynamique";
import { CurseurDynamique, ReglagePlage } from "./curseur-dynamique";
import { type ReactNode, cloneElement, isValidElement, useMemo, useState } from "react";
import { ChoixDynamique } from "./choix-dynamique";
import { PliableInfo, SectionsInfo } from "./section-info";
import { Comportements } from "./comportements-dynamiques";
import { TableauDynamique } from "./tableau-dynamique";
import { NOMBRES } from "../../../lib/i18n";
import { type CleMessage, t } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { COMMANDES_DYNAMIQUE, type Disponibilite, type IdCommandeDynamique } from "./commandes-objets";
import { afficherRaccourci } from "./outils-planche";
import { phraseDynamique } from "./note-dynamique";
import { enGras, lireLongueurUnite } from "./panneau-accrochage";

const arreter = (e: { stopPropagation(): void }) => e.stopPropagation();
const VIDE: ComposantDynamique = { parametres: [], regles: [] };

/** (F18, lot 1) Unité et séparateur d'affichage des longueurs : ceux du projet. */
export interface AffichageLongueur {
  readonly unite: UniteSaisie | undefined;
  readonly separateur: "." | ",";
}

/** Valeur d'un paramètre telle qu'affichée : une longueur dans l'unité du projet, sinon telle quelle. */
export function afficherValeur(p: Pick<ParametreDynamique, "valeur">, v: ValeurDynamique | undefined, a: AffichageLongueur): string {
  if (v === undefined) return "—";
  if (typeof v === "number") return estParametreLongueur(p) ? formaterLongueurUnite(v, a.unite, a.separateur) : v.toLocaleString(NOMBRES, { maximumFractionDigits: 4 });
  return v;
}

/**
 * Saisie d'une option : une formule (« =… ») reste telle quelle ; pour un paramètre de longueur, un nombre nu se lit dans
 * l'unité du projet (« 120 » en cm = 1,20 m) et s'enregistre en mètres avec son unité ; sinon la saisie est gardée.
 */
export function saisieOption(p: Pick<ParametreDynamique, "valeur">, saisie: string, a: AffichageLongueur): string {
  const s = saisie.trim();
  if (s.startsWith("=") || !estParametreLongueur(p)) return saisie;
  // Virgule et point se lisent tous deux, quelle que soit la langue de l'écran.
  const m = lireLongueurUnite(s, a.unite, a.separateur) ?? lireLongueurUnite(s, a.unite, a.separateur === "." ? "," : ".");
  return m === null ? saisie : `${Number(m.toFixed(6))} m`;
}

/** Champ validé à la sortie ou par Entrée : la frappe n'atteint pas les raccourcis de la Planche. */
export function Champ({ valeur, onValider, ...attrs }: { valeur: string; onValider: (v: string) => void } & Record<string, unknown>) {
  return (
    <input
      key={valeur}
      defaultValue={valeur}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      onBlur={(e) => {
        if (e.target.value !== valeur) onValider(e.target.value);
      }}
      {...attrs}
    />
  );
}

export interface PorteeDynamique {
  readonly toutes: number;
  /** Copies que « Celle-ci seulement » change : plus d'une quand un composant répété la contient (`dans`, son nom). */
  readonly seule: number;
  readonly dans: string | null;
  readonly copieSeule: boolean;
  readonly choisir: (copieSeule: boolean) => void;
}

/** « 0 paramètre », « 1 paramètre », « 4 paramètres » : accord écrit dans le dictionnaire de chaque langue. */
const accord = (cle: "parametres" | "regles" | "choix", n: number): string => t(`planche.dynamique.compte.${cle}.${n > 1 ? "n" : n}` as CleMessage, { n: String(n) });

/** (DC-1) Ce qu'une option ou un clic change : toutes les copies, comme toujours, ou celle qui est choisie. */
function ChoixPortee({ portee, lecture }: { portee: PorteeDynamique; lecture: boolean }) {
  const choix = (seule: boolean, texte: ReactNode) => (
    <label className={portee.copieSeule === seule ? "est-choisi" : undefined}>
      <input type="radio" name="planche-dynamique-portee" checked={portee.copieSeule === seule} disabled={lecture} onKeyDown={arreter} onChange={() => portee.choisir(seule)} data-planche-dynamique-portee={seule ? "seule" : "toutes"} />
      <span>{texte}</span>
    </label>
  );
  return (
    <>
      <fieldset className="planche-dynamique-portee">
        <legend>{t("planche.dynamique.portee")}</legend>
        {choix(false, t("planche.dynamique.portee.toutes", { n: String(portee.toutes) }))}
        {choix(true, portee.dans === null ? t("planche.dynamique.portee.seule") : <>{t("planche.dynamique.portee.seule-dans", { n: String(portee.seule) })} <span translate="no">{portee.dans}</span></>)}
      </fieldset>
      {portee.copieSeule && <p className="inspecteur-aide" data-planche-dynamique-portee-aide>{t("planche.dynamique.portee.aide")}</p>}
    </>
  );
}

export function PanneauDynamique({
  modele,
  definition,
  erreurs,
  lecture,
  onDefinir: poser,
  onOption,
  executer,
  disponibilite,
  affichage,
  groupe,
  onOptionGroupe,
  portee = null,
}: {
  modele: Modele;
  /** Définition du composant sélectionné seul, ou `null`. */
  definition: Id | null;
  erreurs: readonly ErreurDynamique[];
  lecture: boolean;
  onDefinir: (dyn: ComposantDynamique | null) => void;
  onOption: (nom: string, valeur: string) => void;
  executer: (id: IdCommandeDynamique) => void;
  disponibilite: (id: IdCommandeDynamique) => Disponibilite;
  /** (F18, lot 1) Unité et séparateur du projet. */
  affichage: AffichageLongueur;
  /** (F18, lot 1) Plusieurs composants dynamiques sélectionnés : leurs définitions (distinctes) et leur nombre. */
  groupe: { readonly definitions: readonly Id[]; readonly composants: number } | null;
  onOptionGroupe: (definitions: readonly Id[], nom: string, valeur: string) => void;
  /** (DC-1) Copies qu'un changement atteint, et le choix de la personne ; absent : toutes, sans choix. */
  portee?: PorteeDynamique | null;
}) {
  // Tenu au-dessus de la sélection : « Annuler » la vide, et la section ouverte se retrouve ouverte quand on reprend un composant.
  return <SectionsInfo genre={groupe ? "groupe" : "composant"}>
    {groupe
      ? <PanneauDynamiqueGroupe key={groupe.definitions.join(" ")} modele={modele} groupe={groupe} erreurs={erreurs} lecture={lecture} executer={executer} disponibilite={disponibilite} affichage={affichage} onOptionGroupe={onOptionGroupe} />
      : <PanneauDynamiqueSeul modele={modele} definition={definition} erreurs={erreurs} lecture={lecture} onDefinir={poser} onOption={onOption} executer={executer} disponibilite={disponibilite} affichage={affichage} portee={portee} />}
  </SectionsInfo>;
}

function BarreDynamique({ executer, disponibilite, composants }: { executer: (id: IdCommandeDynamique) => void; disponibilite: (id: IdCommandeDynamique) => Disponibilite; composants: number }) {
  return (
    <div className="planche-debit-barre" role="toolbar" aria-label={t("planche.dynamique.barre")}>
      {COMMANDES_DYNAMIQUE.filter((c) => c.id !== "composant-dynamique").map((c) => {
        const d = disponibilite(c.id);
        const court = composants > 1 && c.id === "redessiner-composant" ? t("planche.dynamique.court.redessiner-groupe", { n: String(composants) }) : t(c.court);
        return (
          <button key={c.id} type="button" disabled={!d.disponible} title={`${t(c.libelle)} (${afficherRaccourci(c.raccourci)})${d.motif ? ` — ${t(d.motif)}` : ""}`} aria-label={t(c.libelle)} onClick={() => executer(c.id)} data-planche-commande={c.id}>
            <Pictogramme picto={c.picto} /> {court}
          </button>
        );
      })}
    </div>
  );
}

/** Commandes de l'extension, rangées sous une section pliée ; `children` : ce qui ne vaut que pour un composant seul. */
function AutresCommandes({ children, ...barre }: Parameters<typeof BarreDynamique>[0] & { children?: ReactNode }) {
  return (
    <PliableInfo nom="dynamique-commandes" titre={t("planche.dynamique.commandes")} resume={t("planche.dynamique.commandes.resume")}>
      <BarreDynamique {...barre} />
      {children}
    </PliableInfo>
  );
}

function ListeErreurs({ erreurs: toutes }: { erreurs: readonly ErreurDynamique[] }) {
  const erreurs = toutes.filter((e) => !estAvisDynamique(e));
  const avis = toutes.filter(estAvisDynamique);
  return <>
    {avis.length > 0 && <div role="status" data-planche-dynamique-avis>
      <h4>{t("planche.dynamique.avis")}</h4>
      <ul className="planche-dynamique-avis">
        {avis.map((e, i) => <li key={i} data-planche-dynamique-avis-cle={e.cle}><strong translate="no">{e.ou}</strong> : {phraseDynamique(e, true)}</li>)}
      </ul>
    </div>}
    <ListeRefus erreurs={erreurs} />
  </>;
}
function ListeRefus({ erreurs }: { erreurs: readonly ErreurDynamique[] }) {
  if (erreurs.length === 0) return null;
  return (
    <div role="alert" data-planche-dynamique-erreurs>
      <h4>{t("planche.dynamique.erreurs")}</h4>
      <ul className="planche-dynamique-erreurs">
        {erreurs.map((e, i) => <li key={i} data-planche-dynamique-erreur={e.cle}><strong>{e.ou}</strong> : {phraseDynamique(e)}</li>)}
      </ul>
    </div>
  );
}

/**
 * (F18, lot 1, maquette 1b) Édition groupée : seules les options présentes sur tous les composants et leurs choix
 * communs sont proposés. Une option sans choix commun n’est pas éditable en groupe. Une modification = un seul pas.
 */
function PanneauDynamiqueGroupe({ modele, groupe, erreurs, lecture, executer, disponibilite, affichage, onOptionGroupe }: {
  modele: Modele;
  groupe: { readonly definitions: readonly Id[]; readonly composants: number };
  erreurs: readonly ErreurDynamique[];
  lecture: boolean;
  executer: (id: IdCommandeDynamique) => void;
  disponibilite: (id: IdCommandeDynamique) => Disponibilite;
  affichage: AffichageLongueur;
  onOptionGroupe: (definitions: readonly Id[], nom: string, valeur: string) => void;
}) {
  const [avis, setAvis] = useState<string | null>(null);
  const defs = groupe.definitions.map((d) => modele.definitions[d]).filter((d) => d?.dynamique !== undefined);
  const noms = defs.map((d) => d!.nom ?? d!.id);
  const evaluees = defs.map((d) => evaluerParametres(d!.dynamique!, contexteFormule(modele, d!.id)).valeurs);
  const premiere = defs[0]?.dynamique;
  const communes = (premiere?.parametres ?? [])
    .filter((p) => p.option)
    .map((p) => {
      const parDef = defs.map((d, k) => {
        const q = d!.dynamique!.parametres.find((x) => x.option && x.nom.toLowerCase() === p.nom.toLowerCase());
        return q ? { p: q, texte: q.option!.choix?.find((c) => c.valeur === q.valeur)?.libelle ?? afficherValeur(q, evaluees[k]![q.nom], affichage) } : null;
      });
      if (parDef.some((x) => x === null)) return null;
      const options = parDef.filter((x) => x !== null);
      const choix = choixOptionGroupe(options.map((x) => x.p));
      return choix?.length === 0 ? null : { p, parDef: options, choix };
    })
    .filter((x) => x !== null);
  const changer = (c: (typeof communes)[number], valeur: string) => {
    const textes = [...new Set(c.parDef.map((x) => x.texte))];
    const avant = textes.length === 1 ? textes[0]! : t("planche.dynamique.groupe.differentes", { valeurs: textes.join(", ") });
    const choix = c.choix?.find((x) => x.valeur === valeur);
    if (c.choix && !choix) return;
    const v = choix?.valeur ?? saisieOption(c.p, valeur, affichage);
    const apres = choix?.libelle ?? v;
    onOptionGroupe(groupe.definitions, c.p.nom, v);
    setAvis(t("planche.dynamique.groupe.avis", { nom: c.p.option!.libelle || c.p.nom, avant, apres, n: String(groupe.composants) }));
  };
  return (
    <div className="planche-controle planche-dynamique" data-planche-dynamique="groupe">
      <p className="inspecteur-aide" data-planche-dynamique-groupe={groupe.composants}>
        {enGras(t(defs.length > 1 ? "planche.dynamique.groupe.aide" : "planche.dynamique.groupe.aide-une", { n: String(groupe.composants), d: String(defs.length), noms: noms.join(", ") }))}
      </p>
      <PliableInfo nom="dynamique-options" titre={t("planche.dynamique.groupe.options")} resume={communes.length === 0 ? t("planche.dynamique.groupe.aucune") : <span className="est-abregeable" translate="no">{communes.map((c) => c.p.option!.libelle || c.p.nom).join(" · ")}</span>}>
      {communes.length === 0 ? (
        <p className="inspecteur-aide">{t("planche.dynamique.groupe.aucune")}</p>
      ) : (
        <div className="planche-debit-reglages" data-planche-dynamique-options>
          {communes.map((c) => {
            const textes = [...new Set(c.parDef.map((x) => x.texte))];
            const valeurs = [...new Set(c.parDef.map((x) => x.p.valeur))];
            const differentes = textes.length > 1 || valeurs.length > 1;
            const libelleDiff = t("planche.dynamique.groupe.differentes", { valeurs: textes.join(", ") });
            const p = c.p;
            return (
              <label key={p.nom} className="planche-debit-champ">
                <span translate="no">{p.option!.libelle || p.nom}</span>
                {c.choix ? (
                  <select value={differentes ? "" : p.valeur} translate="no" disabled={lecture} onKeyDown={arreter} onChange={(e) => changer(c, e.target.value)} data-planche-dynamique-option={p.nom}>
                    {differentes && <option value="" disabled>{libelleDiff}</option>}
                    {!differentes && !c.choix.some((x) => x.valeur === p.valeur) && <option value={p.valeur} disabled>{p.valeur}</option>}
                    {c.choix.map((x) => <option key={x.valeur} value={x.valeur}>{x.libelle}</option>)}
                  </select>
                ) : (
                  <Champ valeur={differentes ? "" : c.parDef[0]!.texte} placeholder={differentes ? libelleDiff : undefined} onValider={(v) => { if (v.trim()) changer(c, v); }} disabled={lecture} maxLength={500} data-planche-dynamique-option={p.nom} />
                )}
              </label>
            );
          })}
        </div>
      )}
      </PliableInfo>
      {avis && <p className="inspecteur-aide" role="status" data-planche-dynamique-groupe-avis>{avis}</p>}
      <ListeErreurs erreurs={erreurs} />
      <AutresCommandes executer={executer} disponibilite={disponibilite} composants={groupe.composants} />
    </div>
  );
}

function PanneauDynamiqueSeul({
  modele,
  definition,
  erreurs,
  lecture,
  onDefinir: poser,
  onOption,
  executer,
  disponibilite,
  affichage,
  portee,
}: {
  modele: Modele;
  definition: Id | null;
  erreurs: readonly ErreurDynamique[];
  lecture: boolean;
  onDefinir: (dyn: ComposantDynamique | null) => void;
  onOption: (nom: string, valeur: string) => void;
  executer: (id: IdCommandeDynamique) => void;
  disponibilite: (id: IdCommandeDynamique) => Disponibilite;
  affichage: AffichageLongueur;
  portee: PorteeDynamique | null;
}) {
  const [refus, setRefus] = useState(false);
  const [plageRefusee,setPlageRefusee]=useState<string|null>(null);
  const [horsLimites, setHorsLimites] = useState(false);
  /** Une description que la relecture de la Planche refuserait (trop longue, trop d'entrées) n'est pas enregistrée. */
  const onDefinir = (d: ComposantDynamique | null) => {
    const refusee = d !== null && !estComposantDynamique(d);
    setHorsLimites(refusee);
    if (!refusee) poser(d);
  };
  const [nouvelle, setNouvelle] = useState<{ objet: string; attribut: AttributDynamique }>({ objet: "", attribut: "LenX" });
  const def = definition ? modele.definitions[definition] : undefined;
  const dyn = def?.dynamique;
  const formule = useMemo(()=>{
    if(!def||!dyn)return null;
    const objets=objetsPilotables(modele,def.id);
    const objetsFormule=objets.map(o=>({id:o.id,nom:o.nom??(modele.definitions[o.definition]?nomDynamique(modele.definitions[o.definition]!):o.id)}));
    const projet=saisieDuProjet(modele).parametres??{};
    const contexteCompletion={parametres:[...dyn.parametres.map(p=>p.nom),"Nom","Balise"],projet:Object.keys(projet),objets:objetsFormule.map(o=>o.nom)};
    const graphe=grapheFormulesDynamiques({parametres:dyn.parametres,regles:dyn.regles,objets:objetsFormule,projet:contexteCompletion.projet});
    return {objets,projet,contexteCompletion,graphe};
  },[modele,def,dyn]);
  if (!def) return <p className="inspecteur-aide" data-planche-dynamique-aucun>{t("planche.dynamique.aucun")}</p>;
  if (!dyn||!formule) {
    return (
      <div className="planche-controle" data-planche-dynamique="ordinaire">
        <p className="inspecteur-aide">{t("planche.dynamique.rendre.aide")}</p>
        <div className="planche-debit-barre">
          <button type="button" disabled={lecture} onClick={() => onDefinir(VIDE)} data-planche-dynamique-rendre>{t("planche.dynamique.rendre")}</button>
        </div>
      </div>
    );
  }
  const valeurs = evaluerParametres(dyn, contexteFormule(modele, def.id)).valeurs;
  const {projet,objets,contexteCompletion,graphe}=formule;
  /** « vaut 1,20 m · lit Projet!module = 0,60 m » (maquette 1a). */
  const vaut = (p: ParametreDynamique): ReactNode[] => {
    const morceaux = [t("planche.dynamique.vaut", { valeur: `**${afficherValeur(p, valeurs[p.nom], affichage)}**` })];
    for (const nom of parametresProjetLus(p.valeur)) {
      const cle = Object.keys(projet).find((k) => k.toLowerCase() === nom.toLowerCase());
      const v = cle === undefined ? undefined : projet[cle];
      morceaux.push(t("planche.dynamique.lit", { nom: `**Projet!${cle ?? nom}**`, valeur: v === undefined ? t("planche.dynamique.lit.inconnu") : formaterLongueurUnite(v, affichage.unite, affichage.separateur) }));
    }
    // Valeurs et noms saisis : jamais traduits.
    return enGras(morceaux.join(" · ")).map((x) => (isValidElement<{ translate?: "no" }>(x) ? cloneElement(x, { translate: "no" }) : x));
  };
  const nomObjet = (id: Id): string => {
    const o = objets.find((x) => x.id === id);
    const d = o ? modele.definitions[o.definition] : undefined;
    return o ? `${o.nom ?? (d ? nomDynamique(d) : id)} (${id})` : id;
  };
  const majParametre = (i: number, p: ParametreDynamique | null) => onDefinir({ ...dyn, parametres: p ? dyn.parametres.map((x, k) => (k === i ? p : x)) : dyn.parametres.filter((_, k) => k !== i) });
  const renommer = (i: number, nom: string) => {
    const ok = nomParametreValide(nom) && !dyn.parametres.some((x, k) => k !== i && x.nom.toLowerCase() === nom.toLowerCase());
    setRefus(!ok);
    if (ok) majParametre(i, { ...(dyn.parametres[i] as ParametreDynamique), nom });
  };
  const ajouterParametre = () => {
    let k = dyn.parametres.length + 1;
    while (dyn.parametres.some((p) => p.nom.toLowerCase() === `parametre${k}`)) k++;
    onDefinir({ ...dyn, parametres: [...dyn.parametres, { nom: `Parametre${k}`, valeur: "1" }] });
  };
  const options = dyn.parametres.filter((p) => p.option);
  const valeurOption = (p: ParametreDynamique): string => p.option?.choix?.find((c) => c.valeur === p.valeur)?.libelle ?? afficherValeur(p, valeurs[p.nom], affichage);
  const refusees = erreurs.filter((e) => !estAvisDynamique(e));
  const objetChoisi = objets.some((o) => o.id === nouvelle.objet) ? nouvelle.objet : (objets[0]?.id ?? "");
  return (
    <div className="planche-controle planche-dynamique" data-planche-dynamique="dynamique">
      <p className="planche-dynamique-tete">
        <strong translate="no">{def.nom}</strong>
        {portee && <small data-planche-dynamique-copies={portee.toutes}>{t(portee.toutes > 1 ? "planche.dynamique.copies.n" : "planche.dynamique.copies.1", { n: String(portee.toutes) })}</small>}
      </p>
      {portee && portee.toutes > portee.seule && <ChoixPortee portee={portee} lecture={lecture} />}
      <ListeErreurs erreurs={erreurs} />
      <PliableInfo nom="dynamique-options" titre={t("planche.dynamique.options")} resume={options.length === 0 ? t("planche.dynamique.options.sans") : <span className="est-abregeable" translate="no">{options.map((p) => `${p.option!.libelle || p.nom} ${valeurOption(p)}`).join(" · ")}</span>}>
      {options.length === 0 ? (
        <p className="inspecteur-aide">{t("planche.dynamique.options.aucune")}</p>
      ) : (
        <div className="planche-debit-reglages" data-planche-dynamique-options>
          {options.map((p) => (
            <label key={p.nom} className="planche-debit-champ">
              <span translate="no">{p.option!.libelle || p.nom}</span>
              {p.option!.plage&&typeof valeurs[p.nom]==="number"?(
                <CurseurDynamique nom={p.nom} valeur={valeurs[p.nom] as number} plage={p.option!.plage} lecture={lecture}
                  valider={v=>onOption(p.nom,String(v))} afficher={v=>afficherValeur(p,v,affichage)} />
              ):p.option!.choix?.length ? (
                <select value={p.valeur} translate="no" disabled={lecture} onKeyDown={arreter} onChange={(e) => onOption(p.nom, e.target.value)} data-planche-dynamique-option={p.nom}>
                  {!p.option!.choix.some((c) => c.valeur === p.valeur) && <option value={p.valeur}>{p.valeur}</option>}
                  {p.option!.choix.map((c) => <option key={c.valeur} value={c.valeur}>{c.libelle}</option>)}
                </select>
              ) : (
                <Champ valeur={estParametreLongueur(p) && typeof valeurs[p.nom] === "number" ? afficherValeur(p, valeurs[p.nom], affichage) : p.valeur} onValider={(v) => onOption(p.nom, saisieOption(p, v, affichage))} disabled={lecture} maxLength={500} data-planche-dynamique-option={p.nom} />
              )}
            </label>
          ))}
        </div>
      )}
      </PliableInfo>
      <Comportements key={def.id} modele={modele} def={def} dyn={dyn} affichage={affichage} lecture={lecture} objets={objets} onDefinir={onDefinir} />
      <TableauDynamique modele={modele} def={def} dyn={dyn} affichage={affichage} valeurParametre={valeurOption} />
      <PliableInfo nom="dynamique-formules" titre={t("planche.dynamique.formules")} alerte={refusees.length > 0}
        resume={[accord("parametres", dyn.parametres.length), accord("regles", dyn.regles.length), ...(dyn.surClic ? [t("planche.dynamique.formules.clic")] : [])].join(" · ")}>
      <GrapheFormules graphe={graphe} erreurs={refusees} />
      <div data-planche-dynamique-parametres>
      <PliableInfo nom="dynamique-parametres" titre={t("planche.dynamique.parametres")} resume={accord("parametres", dyn.parametres.length)}>
        <p className="inspecteur-aide" data-planche-dynamique-parametres-aide>{enGras(t("planche.dynamique.parametres.aide"))}</p>
        {dyn.parametres.map((p, i) => (
          <fieldset key={`${i}:${p.nom}`} className="planche-dynamique-parametre" disabled={lecture} data-planche-dynamique-parametre={p.nom}>
            <div className="planche-dynamique-ligne">
              <Champ valeur={p.nom} onValider={(v) => renommer(i, v.trim())} aria-label={t("planche.dynamique.parametre.nom")} data-planche-dynamique-nom="" />
              <ChampFormuleDynamique key={p.valeur} modele={modele} definition={def.id} champ={{type:"parametre",index:i}} contexte={contexteCompletion} valeur={p.valeur} onValider={(v) => majParametre(i, { ...p, valeur: v })} aria-label={t("planche.dynamique.parametre.valeur")} placeholder={t("planche.dynamique.parametre.valeur")} maxLength={500} data-planche-dynamique-valeur="" />
              <button type="button" onClick={() => majParametre(i, null)} aria-label={t("planche.dynamique.parametre.retirer", { nom: p.nom })} title={t("planche.dynamique.parametre.retirer", { nom: p.nom })}><IconeSandbox nom="fermer" /></button>
            </div>
            <small data-planche-dynamique-vaut={p.nom}>{vaut(p)}</small>
            <label className="planche-dynamique-coche">
              <input type="checkbox" checked={p.option !== undefined} onKeyDown={arreter} onChange={(e) => { const { option: _o, ...sans } = p; majParametre(i, e.target.checked ? { ...p, option: { libelle: p.nom } } : sans); }} data-planche-dynamique-exposer="" />
              <span>{t("planche.dynamique.parametre.option")}</span>
            </label>
            {p.option && (
              <div className="planche-dynamique-ligne planche-dynamique-libelle">
                <Champ valeur={p.option.libelle} onValider={(v) => majParametre(i, { ...p, option: { ...p.option!, libelle: v } })} aria-label={t("planche.dynamique.parametre.libelle")} maxLength={80} placeholder={t("planche.dynamique.parametre.libelle")} />
              </div>
            )}
            {p.option && !p.option.plage && (
              <ChoixDynamique nom={p.nom} choix={p.option.choix ?? []} valider={(choix) => majParametre(i, { ...p, option: { libelle: p.option!.libelle, ...(choix.length ? { choix } : {}) } })} />
            )}
            {p.option&&!p.option.choix?.length&&<>
              <ReglagePlage key={JSON.stringify(p.option.plage??null)} plage={p.option.plage} lecture={lecture} valider={plage=>{
                const valeur=valeurs[p.nom];
                if(plage&&(typeof valeur!=="number"||positionOptionDynamique(valeur,plage)===null)){setPlageRefusee(p.nom);return;}
                setPlageRefusee(null);
                majParametre(i,{...p,option:{libelle:p.option!.libelle,...(plage?{plage}:{})}});
              }} />
              {plageRefusee===p.nom&&<p role="alert" data-plage-refus>{t("planche.ajuster-dynamique.plage-refus")}</p>}
            </>}
          </fieldset>
        ))}
        {refus && <p className="inspecteur-aide" role="alert">{t("planche.dynamique.parametre.invalide")}</p>}
        {horsLimites && <p className="inspecteur-aide" role="alert" data-planche-dynamique-limites>{t("planche.dynamique.erreur.limites")}</p>}
        <div className="planche-debit-barre">
          <button type="button" disabled={lecture || dyn.parametres.length >= 64} onClick={ajouterParametre} data-planche-dynamique-ajouter-parametre>{t("planche.dynamique.parametre.ajouter")}</button>
        </div>
      </PliableInfo>
      </div>
      <div data-planche-dynamique-regles>
      <PliableInfo nom="dynamique-regles" titre={t("planche.dynamique.regles")} resume={accord("regles", dyn.regles.length)}>
        {dyn.regles.map((r, i) => (
          <div key={`${r.objet}:${r.attribut}`} className="planche-dynamique-ligne" data-planche-dynamique-regle={`${r.objet}:${r.attribut}`}>
            <span className="planche-dynamique-cible" translate="no">{nomObjet(r.objet)} · <strong>{r.attribut}</strong></span>
            <ChampFormuleDynamique key={r.formule} modele={modele} definition={def.id} champ={{type:"regle",index:i}} contexte={contexteCompletion} valeur={r.formule} onValider={(v) => onDefinir({ ...dyn, regles: dyn.regles.map((x, k) => (k === i ? { ...x, formule: v } : x)) })} disabled={lecture} maxLength={500} aria-label={t("planche.dynamique.regle.formule")} />
            <button type="button" disabled={lecture} onClick={() => onDefinir({ ...dyn, regles: dyn.regles.filter((_, k) => k !== i) })} aria-label={t("planche.dynamique.regle.retirer", { attribut: r.attribut, objet: nomObjet(r.objet) })} title={t("planche.dynamique.regle.retirer", { attribut: r.attribut, objet: nomObjet(r.objet) })}><IconeSandbox nom="fermer" /></button>
          </div>
        ))}
        {objets.length === 0 ? (
          <p className="inspecteur-aide">{t("planche.dynamique.regles.aucun-objet")}</p>
        ) : (
          <div className="planche-dynamique-ligne">
            <select value={objetChoisi} translate="no" disabled={lecture} onKeyDown={arreter} onChange={(e) => setNouvelle({ ...nouvelle, objet: e.target.value })} aria-label={t("planche.dynamique.regle.objet")} data-planche-dynamique-regle-objet>
              {objets.map((o) => <option key={o.id} value={o.id}>{nomObjet(o.id)}</option>)}
            </select>
            <select value={nouvelle.attribut} disabled={lecture} onKeyDown={arreter} onChange={(e) => setNouvelle({ ...nouvelle, attribut: e.target.value as AttributDynamique })} aria-label={t("planche.dynamique.regle.attribut")} data-planche-dynamique-regle-attribut>
              {ATTRIBUTS_DYNAMIQUES.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <button type="button" disabled={lecture || dyn.regles.length >= 512 || dyn.regles.some((r) => r.objet === objetChoisi && r.attribut === nouvelle.attribut)} onClick={() => onDefinir({ ...dyn, regles: [...dyn.regles, { objet: objetChoisi, attribut: nouvelle.attribut, formule: nouvelle.attribut === "Copies" || nouvelle.attribut === "Hidden" ? "0" : nouvelle.attribut === "Material" ? "" : "=" }] })} data-planche-dynamique-ajouter-regle>
              {t("planche.dynamique.regle.ajouter")}
            </button>
          </div>
        )}
      </PliableInfo>
      </div>
      <div data-planche-dynamique-clic>
      <PliableInfo nom="dynamique-clic" titre={t("planche.dynamique.clic")} resume={dyn.surClic ? <code className="est-abregeable" translate="no">{dyn.surClic}</code> : t("planche.dynamique.clic.sans")}>
        <p className="inspecteur-aide">{t("planche.dynamique.clic.aide")}</p>
        <Champ
          valeur={dyn.surClic ?? ""}
          onValider={(v) => {
            const { surClic: _s, ...sans } = dyn;
            onDefinir(v.trim() ? { ...dyn, surClic: v.trim() } : sans);
          }}
          disabled={lecture}
          maxLength={500}
          aria-label={t("planche.dynamique.clic")}
          placeholder={'ALTER("Ouverture", 0, 90)'}
          data-planche-dynamique-surclic=""
        />
      </PliableInfo>
      </div>
      </PliableInfo>
      <AutresCommandes executer={executer} disponibilite={disponibilite} composants={1}>
        <div className="planche-debit-barre">
          <button type="button" disabled={lecture} onClick={() => onDefinir(null)} data-planche-dynamique-retirer>{t("planche.dynamique.retirer")}</button>
        </div>
      </AutresCommandes>
    </div>
  );
}
