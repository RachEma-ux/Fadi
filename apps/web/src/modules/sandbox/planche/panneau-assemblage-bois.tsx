/** F08.10 : panneau de l'outil Assemblage bois. Sections pliées par défaut, résumé d'une ligne, bouton toujours visible. */
import {
  CHAMPS_ASSEMBLAGE_BOIS, texteRefusAssemblage, TYPES_ASSEMBLAGE_BOIS, ajoutDebitBois, assemblagesBois, champValide, champsRequis, contexte, coteDebit, entreeOutil, longueurPiece,
  type ChampAssemblageBois, type Id, type Modele, type ParametresAssemblageBois, type TypeAssemblageBois, type lectureAssemblageBois,
} from "@parcours/sandbox-planche-model";
import type { ReactNode } from "react";
import { t, type CleMessage } from "../messages";
import { IconeSandbox, Pictogramme } from "../pictogrammes/Pictogramme";
import { ChampNombre } from "./champ-nombre";
import { afficherRaccourci } from "./outils-planche";
import { type SaisieAssemblageBois, ecrireDecimales, lireSaisieAssemblage, texteMm, texteNombre } from "./saisie-assemblage-bois";
import { IconeAssemblageBois, SchemaAssemblageBois } from "./schema-assemblage-bois";
import { SectionPliable } from "./section-pliable";
import "./assemblage-bois.css";

export const nomTypeAssemblage = (x: TypeAssemblageBois): string => t(`planche.assemblageBois.type.${x}` as CleMessage);
const nomChamp = (type: TypeAssemblageBois, cle: string): string => t(`planche.assemblageBois.champ.${type}.${cle}` as CleMessage);

/** Résumé des cotes ou des jeux d'un assemblage complet, sur une ligne. */
export function resumeCotes(type: TypeAssemblageBois, p: ParametresAssemblageBois): string {
  const mm = (...cles: string[]): string => `${cles.map((c) => texteMm(p[c] as number)).join(" × ")} mm`;
  if (type === "tenon") return mm("epaisseur", "largeur", "longueur");
  if (type === "aronde") return `${p["nombre"]} × ${mm("largeur")} · ${texteNombre(p["angle"] as number)}°`;
  if (type === "mi-bois") return mm("profondeur");
  return `${p["nombre"]} × Ø ${mm("diametre", "longueur")}`;
}
export function resumeJeu(type: TypeAssemblageBois, p: ParametresAssemblageBois): string {
  return CHAMPS_ASSEMBLAGE_BOIS[type].filter((c) => c.section === "jeu").map((c) => t(c.cle === "fond" ? "planche.assemblageBois.resume.fond" : "planche.assemblageBois.resume.jeu", { valeur: texteMm(p[c.cle] as number) })).join(" · ");
}

interface Props {
  readonly saisie: SaisieAssemblageBois;
  readonly onSaisie: (s: SaisieAssemblageBois) => void;
  readonly lecture: ReturnType<typeof lectureAssemblageBois>;
  readonly modele: Modele;
  /** Dernier refus de la confirmation (perçage ou assemblage rencontré, géométrie retouchée). */
  readonly erreur: string | null;
  readonly moteur: "pret" | "chargement";
  readonly fige: boolean;
  readonly onInverser: () => void;
  readonly onConfirmer: () => void;
  readonly onFermer: () => void;
}

export function PanneauAssemblageBois({ saisie, onSaisie, lecture, modele, erreur, moteur, fige, onInverser, onConfirmer, onFermer }: Props) {
  const { type } = saisie;
  const p = lireSaisieAssemblage(saisie).cotes;
  const k = lecture.calcul;
  const outil = entreeOutil("assemblage-bois");
  const titre = t(saisie.edition ? "planche.assemblageBois.titre.edition" : "planche.assemblageBois.titre");
  const dans = lecture.chemin.at(-1);
  const occ = (id: Id | undefined) => (id === undefined ? undefined : contexte(modele, dans).occurrences[id]);
  const def = (id: Id | undefined) => modele.definitions[occ(id)?.definition ?? ""];
  const nom = (id: Id | undefined): string | null => {
    const o = occ(id);
    return o ? (o.repere ?? ((o.nom ?? "").trim() || def(id)?.piece?.designation || def(id)?.nom || o.id)) : null;
  };
  const [A, B] = [nom(lecture.a), nom(lecture.b)];
  const complet = (section: "cotes" | "jeu"): boolean => champsRequis(type, p).every((c) => c.section !== section || champValide(c, p[c.cle]));
  const refus = erreur ?? (k && !k.ok && k.motif !== "valeurs" ? texteRefusAssemblage(k) : null);
  const pret = k?.ok === true && moteur === "pret" && !fige;
  const aSaisir = <span>{t("planche.assemblageBois.a-saisir")}</span>;

  const champ = (c: ChampAssemblageBois): ReactNode => (
    <label key={c.cle} className="planche-assemblage-champ">
      <span>{nomChamp(type, c.cle)}</span>
      <span className="planche-assemblage-saisie">
        <ChampNombre value={saisie.valeurs[type]?.[c.cle] ?? ""} inputMode={c.unite === "nombre" ? "numeric" : "decimal"} disabled={fige} data-assemblage-champ={c.cle}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter" && pret) onConfirmer(); }}
          onChange={(e) => onSaisie({ ...saisie, valeurs: { ...saisie.valeurs, [type]: { ...saisie.valeurs[type], [c.cle]: ecrireDecimales(e.target.value) } } })} />
        <i>{c.unite === "longueur" ? "mm" : c.unite === "angle" ? "°" : ""}</i>
      </span>
    </label>
  );
  const champs = (section: "cotes" | "jeu") => champsRequis(type, p).filter((c) => c.section === section).map(champ);

  const note = !k?.ok ? null
    : type === "tenon" ? t(k.debouchant ? "planche.assemblageBois.note.debouchant" : "planche.assemblageBois.note.borgne", { longueur: texteMm(p["longueur"]!), epaisseur: texteMm(k.epaisseurB!) })
    : type === "aronde" ? t("planche.assemblageBois.note.aronde", { epaisseur: texteMm(k.epaisseurB!) })
    : t(type === "mi-bois" ? "planche.assemblageBois.note.mi-bois" : "planche.assemblageBois.note.tourillons", { profondeur: texteMm(k.profondeurB!) });

  const debit = ((): string | null => {
    if (!k?.ok) return null;
    const d = def(lecture.a);
    if (!k.ajout || !d) return t("planche.assemblageBois.debit.inchange");
    const cote = k.ajout.axe === 0 ? "longueur" : "largeur";
    const base = d.piece ? longueurPiece(d.piece) : coteDebit(d.panneau!)[cote];
    const actuel = saisie.edition ? assemblagesBois(modele).find((x) => x.id === saisie.edition)?.ajout?.valeur ?? 0 : 0;
    const avant = base + ajoutDebitBois(d)[cote] - actuel;
    return t("planche.assemblageBois.debit.change", { piece: A ?? "", apres: texteMm(avant + k.ajout.valeur), avant: texteMm(avant) });
  })();

  return (
    <aside className="planche-assemblage" aria-label={t("planche.assemblageBois.titre")} data-planche-assemblage-bois data-type={type} data-attente={!A || !B || undefined}>
      <header>
        <b title={outil.raccourci ? `${titre} (${afficherRaccourci(outil.raccourci)})` : titre}><Pictogramme picto={outil.pictogramme} /><span>{titre}</span></b>
        <button type="button" onClick={onFermer} aria-label={t("planche.assemblageBois.fermer")} title={t("planche.assemblageBois.fermer")} data-assemblage-fermer><IconeSandbox nom="fermer" /></button>
      </header>
      <div className="planche-assemblage-corps" data-assemblage-corps>
        <div className="planche-assemblage-types" role="group" aria-label={t("planche.assemblageBois.types")}>
          {TYPES_ASSEMBLAGE_BOIS.map((x) => (
            <button key={x} type="button" aria-pressed={x === type} disabled={fige || (!!saisie.edition && x !== type)} onClick={() => onSaisie({ ...saisie, type: x })} data-assemblage-type={x}>
              <IconeAssemblageBois type={x} /><span>{nomTypeAssemblage(x)}</span>
            </button>
          ))}
        </div>
        <SectionPliable key={A && B ? "paire" : "attente"} nom="pieces" titre={t("planche.assemblageBois.pieces")} alerte={!A || !B}
          resume={<span>{A && B ? t("planche.assemblageBois.pieces.resume", { a: A, b: B }) : t(A ? "planche.assemblageBois.pieces.seconde" : "planche.assemblageBois.pieces.premiere")}</span>}>
          <dl>
            <dt>{t("planche.assemblageBois.pieces.a")}</dt><dd translate="no">{A ?? "—"}</dd>
            <dt>{t("planche.assemblageBois.pieces.b")}</dt><dd translate="no">{B ?? "—"}</dd>
          </dl>
          {!saisie.edition && <button type="button" className="button-secondary" disabled={!A || !B || fige} onClick={onInverser} data-assemblage-inverser>{t("planche.assemblageBois.inverser")}</button>}
        </SectionPliable>
        <SectionPliable nom="cotes" titre={t("planche.assemblageBois.cotes")} alerte={!complet("cotes")} resume={complet("cotes") ? <span>{resumeCotes(type, p)}</span> : aSaisir}>
          <SchemaAssemblageBois type={type} nom={t("planche.assemblageBois.schema", { type: nomTypeAssemblage(type) })} />
          {champs("cotes")}
          {note && <p className="inspecteur-aide" data-assemblage-note>{note}</p>}
        </SectionPliable>
        <SectionPliable nom="jeu" titre={t("planche.assemblageBois.jeu")} alerte={!complet("jeu")} resume={complet("jeu") ? <span>{resumeJeu(type, p)}</span> : aSaisir}>{champs("jeu")}</SectionPliable>
        <SectionPliable nom="debit" titre={t("planche.assemblageBois.debit")} resume={<span data-assemblage-debit>{debit ?? t("planche.assemblageBois.non-evalue")}</span>}>
          <p className="inspecteur-aide">{t("planche.assemblageBois.debit.aide")}</p>
        </SectionPliable>
        <SectionPliable nom="controles" titre={t("planche.assemblageBois.controles")} alerte={!!refus}
          resume={<span data-assemblage-controles>{refus ?? t(k?.ok ? "planche.assemblageBois.controles.resume" : "planche.assemblageBois.non-evalue")}</span>}>
          <dl>
            <dt>{t("planche.assemblageBois.controles.position")}</dt><dd>{t(k?.ok ? "planche.assemblageBois.controles.verifie" : "planche.assemblageBois.non-evalue")}</dd>
            <dt>{t("planche.assemblageBois.controles.usinages")}</dt><dd>{t("planche.assemblageBois.controles.confirmation")}</dd>
            <dt>{t("planche.assemblageBois.controles.resistance")}</dt><dd>{t("planche.assemblageBois.non-evalue")}</dd>
          </dl>
        </SectionPliable>
      </div>
      <footer>
        <button type="button" className="planche-assemblage-confirmer" disabled={!pret} onClick={onConfirmer} data-assemblage-confirmer>{t("planche.assemblageBois.confirmer")}</button>
        <p className="inspecteur-aide" role="status">{t(moteur === "chargement" ? "planche.solides.chargement" : refus ? "planche.assemblageBois.aide.refus" : !A || !B ? "planche.assemblageBois.aide.pieces" : k?.ok ? "planche.assemblageBois.aide.pret" : "planche.assemblageBois.aide.cotes")}</p>
      </footer>
    </aside>
  );
}
