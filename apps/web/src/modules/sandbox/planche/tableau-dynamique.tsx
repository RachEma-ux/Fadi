/**
 * (DC-2) Tableau des valeurs d'un composant dynamique, en lecture seule : nom, saisie ou formule, résultat, et l'erreur à sa
 * ligne. Les résultats sont ceux du redessin (`tableauDynamique`), jamais recalculés ici. Au téléphone la formule passe sous
 * le nom.
 */
import { type AttributDynamique, type ComposantDynamique, type Definition, type Id, type LigneTableauDynamique, type Modele, type ValeurDynamique, estAvisDynamique, estVraiDynamique, formaterLongueurUnite, tableauDynamique } from "@parcours/sandbox-planche-model";
import { useMemo } from "react";
import { NOMBRES } from "../../../lib/i18n";
import { type CleMessage, t } from "../messages";
import { IconeSandbox } from "../pictogrammes/Pictogramme";
import { phraseDynamique } from "./note-dynamique";
import type { AffichageLongueur } from "./panneau-dynamique";
import { SectionPliable } from "./section-pliable";

const accord = (cle: "valeurs" | "erreurs", n: number): string => t(`planche.dynamique.tableau.${cle}.${n > 1 ? "n" : n}` as CleMessage, { n: String(n) });
const enNombre = (v: ValeurDynamique): number => (typeof v === "number" ? v : v.trim() === "" ? Number.NaN : Number(v.replace(",", ".")));

/** Résultat d'une règle, une valeur par exemplaire : la valeur commune, ou l'étendue « 0,00 m à 1,78 m ». */
export function resultatRegle(l: Pick<LigneTableauDynamique, "attribut" | "resultats" | "erreurs">, a: AffichageLongueur): string {
  const distincts = (textes: readonly string[]) => [...new Set(textes)].join(", ");
  const enErreur = l.erreurs.some((e) => !estAvisDynamique(e));
  if (l.resultats.length === 0) return t("planche.dynamique.tableau.non-evalue");
  if (l.attribut === "Hidden") return distincts(l.resultats.map((v) => t(estVraiDynamique(v) ? "planche.dynamique.tableau.oui" : "planche.dynamique.tableau.non")));
  if (l.attribut === "Material") return distincts(l.resultats.map((v) => String(v) || t("planche.dynamique.tableau.sans-matiere")));
  const nombres = l.resultats.map(enNombre);
  if (nombres.some((v) => !Number.isFinite(v))) return distincts(l.resultats.map((v) => (typeof v === "number" ? v.toLocaleString(NOMBRES) : v)));
  const dire = (v: number): string => {
    if (l.attribut === "Copies") return v.toLocaleString(NOMBRES, { maximumFractionDigits: 4 });
    if (l.attribut?.startsWith("Rot")) return `${v.toLocaleString(NOMBRES, { maximumFractionDigits: 2 })}\u00a0°`;
    return formaterLongueurUnite(v, a.unite, a.separateur).replace(/ /g, "\u00a0");
  };
  if (l.attribut === "Copies" && !enErreur) return nombres[0] === 0 ? t("planche.dynamique.tableau.copies.0") : t("planche.dynamique.tableau.copies.n", { n: dire(nombres[0] as number) });
  const [min, max] = [dire(Math.min(...nombres)), dire(Math.max(...nombres))];
  return min === max ? min : t("planche.dynamique.tableau.etendue", { min, max });
}
const nomAttribut = (a: AttributDynamique): string => t(`planche.dynamique.attribut.${a}` as CleMessage);

/** Lignes réunies sous un titre : options, autres paramètres, puis chaque objet dans l'ordre de ses règles. */
function groupes(lignes: readonly LigneTableauDynamique[], dyn: ComposantDynamique): { cle: string; titre: string; saisi: boolean; lignes: LigneTableauDynamique[] }[] {
  const options = new Set(dyn.parametres.filter((p) => p.option).map((p) => p.nom));
  const parametres = lignes.filter((l) => l.objet === null);
  const autres = parametres.filter((l) => !options.has(l.nom));
  const parObjet = new Map<Id, LigneTableauDynamique[]>();
  for (const l of lignes) if (l.objet !== null) parObjet.set(l.objet, [...(parObjet.get(l.objet) ?? []), l]);
  const noms = [...parObjet.values()].map((x) => x[0]!.nom);
  return [
    { cle: "options", titre: t("planche.dynamique.options"), saisi: false, lignes: parametres.filter((l) => options.has(l.nom)) },
    { cle: "parametres", titre: t(options.size ? "planche.dynamique.tableau.autres" : "planche.dynamique.parametres"), saisi: false, lignes: autres },
    ...[...parObjet].map(([id, x]) => ({ cle: id, titre: noms.filter((n) => n === x[0]!.nom).length > 1 ? `${x[0]!.nom} (${id})` : x[0]!.nom, saisi: true, lignes: x })),
  ].filter((g) => g.lignes.length > 0);
}

export function TableauDynamique({ modele, def, dyn, affichage, valeurParametre }: {
  modele: Modele; def: Definition; dyn: ComposantDynamique; affichage: AffichageLongueur;
  /** Valeur d'un paramètre telle que le panneau l'écrit déjà : libellé d'un choix, longueur dans l'unité du projet. */
  valeurParametre: (p: ComposantDynamique["parametres"][number]) => string;
}) {
  const lignes = useMemo(() => tableauDynamique(modele, def.id), [modele, def.id]);
  const nErreurs = lignes.filter((l) => l.erreurs.some((e) => !estAvisDynamique(e))).length;
  const resume = lignes.length === 0 ? accord("valeurs", 0) : `${accord("valeurs", lignes.length)}, ${accord("erreurs", nErreurs)}`;
  const ligne = (l: LigneTableauDynamique, k: number) => {
    const p = l.objet === null ? dyn.parametres.find((x) => x.nom === l.nom) : undefined;
    const choix = p?.option?.choix?.find((c) => c.valeur === p.valeur)?.libelle;
    const saisie = choix ?? l.saisie;
    const saisi = l.attribut === null || l.attribut === "Material";
    const resultat = p && l.resultats.length ? valeurParametre(p) : resultatRegle(l, affichage);
    return [
      <tr key={`${k}`} data-planche-dynamique-tableau-ligne={l.objet === null ? l.nom : `${l.objet}:${l.attribut}`}>
        <th scope="row">
          {l.attribut ? nomAttribut(l.attribut) : <span translate="no">{p?.option?.libelle || l.nom}</span>}
          {l.saisie.trim().startsWith("=") && <code className="est-sous-nom" translate="no">{l.saisie}</code>}
        </th>
        <td className="est-saisie"><code translate="no">{saisie}</code></td>
        <td className="est-resultat"><span translate={saisi && l.resultats.length ? "no" : undefined}>{resultat}</span></td>
      </tr>,
      ...l.erreurs.map((e, i) => (
        <tr key={`${k}:${i}`} className={estAvisDynamique(e) ? "est-avis" : "est-erreur"}>
          <td colSpan={3} data-planche-dynamique-tableau-erreur={e.cle}><IconeSandbox nom="constatAttention" /> <span>{phraseDynamique(e)}</span></td>
        </tr>
      )),
    ];
  };
  return (
    <SectionPliable nom="dynamique-tableau" titre={t("planche.dynamique.tableau")} resume={resume} alerte={nErreurs > 0}>
      {lignes.length === 0 ? <p className="inspecteur-aide">{t("planche.dynamique.tableau.vide")}</p> : (
        <table className="planche-dynamique-tableau" data-planche-dynamique-tableau>
          <thead><tr><th scope="col">{t("planche.dynamique.tableau.nom")}</th><th scope="col" className="est-saisie"><span>{t("planche.dynamique.tableau.saisie")}</span></th><th scope="col" className="est-resultat">{t("planche.dynamique.tableau.resultat")}</th></tr></thead>
          {groupes(lignes, dyn).map((g) => (
            <tbody key={g.cle}>
              <tr className="est-groupe"><th scope="rowgroup" colSpan={3} translate={g.saisi ? "no" : undefined}>{g.titre}</th></tr>
              {g.lignes.flatMap(ligne)}
            </tbody>
          ))}
        </table>
      )}
    </SectionPliable>
  );
}
