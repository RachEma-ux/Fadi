/**
 * E44 (STU-156, STU-167, STU-168) · Schéma central de chaque famille, son agrandissement et la liste « Illustrations et
 * sources ». Seize dessins faits pour Fadi (`schemas-familles.tsx`) : la légende dit partout qu'ils ne montrent aucun résultat.
 */
import { useState } from "react";
import { Fenetre } from "./Fenetre";
import { IconeAnalyse } from "../etudes/IconeAnalyse";
import { familles } from "./choix";
import { SchemaFamille } from "./schemas-familles";
import { SectionPliee } from "./SectionPliee";

export const LEGENDE_SCHEMA = "Schéma dessiné pour Fadi : il explique l’analyse. Ce n’est ni votre site, ni un résultat.";
export const ATTRIBUTION_SCHEMA = "Dessin original de Fadi. Aucune donnée, aucune échelle.";

/** Ce que chaque schéma explique, dans l'ordre des familles. */
export const EXPLICATIONS = [
  "Plusieurs références alimentent l’étude ; celle qui n’est pas vérifiée reste en tirets.",
  "Le contexte, la zone d’étude et la parcelle sont trois contours distincts, calés sur des points de contrôle.",
  "Une ligne tracée sur le relief donne un profil du terrain.",
  "Les bâtiments de hauteur connue sont en volume ; celui dont la hauteur manque reste à plat.",
  "Bâti, plantations, eau et rues se lisent ensemble, chacun avec sa source.",
  "Un ratio rapporte ce qui est compté à un périmètre choisi.",
  "L’accès suit les rues depuis l’entrée du site : il ne remplit pas un cercle.",
  "Chaque service est relié à l’entrée par un trajet ; une information incomplète reste en tirets.",
  "La course du soleil change avec la saison, au-dessus d’un horizon orienté.",
  "L’ombre d’un même volume tourne au fil de la journée.",
  "Un écoulement contourne un bâtiment et se défait derrière lui.",
  "L’eau connue est pleine ; une limite sans document reste en tirets.",
  "Les reculs et la hauteur dessinent une enveloppe ; le projet doit tenir dedans.",
  "Le bâtiment répond au soleil, au vent, à l’accès et à la vue.",
  "Trois variantes se comparent sur la même parcelle, avec la même vue.",
  "Vues et preuves se réunissent dans un dossier que l’on transmet.",
] as const;

export function AgrandirSchema({ rang, fermer }: { rang: number; fermer: () => void }) {
  const [native, setNative] = useState(false);
  return (
    <Fenetre titre={familles[rang]!} icone="photo" fermer={fermer} large>
      <div className="as-choix-taille" role="group" aria-label="Taille de l’image">
        <button type="button" aria-pressed={!native} onClick={() => setNative(false)}><IconeAnalyse nom="maximize" />Image entière</button>
        <button type="button" aria-pressed={native} onClick={() => setNative(true)}><IconeAnalyse nom="zoom-in" />Taille native</button>
      </div>
      <div className="as-image-agrandie" data-native={native || undefined} tabIndex={0} role="region" aria-label="Image, à faire défiler en taille native">
        <SchemaFamille rang={rang} titre={EXPLICATIONS[rang]!} />
      </div>
      <p>{EXPLICATIONS[rang]}</p>
      <p>{LEGENDE_SCHEMA}</p>
    </Fenetre>
  );
}

/** Schéma de la famille affichée, dans une section pliable ; `ouverte` est tenue par la page. */
export function SceneFamille({ rang, ouverte, basculer }: { rang: number; ouverte: boolean; basculer: (ouverte: boolean) => void }) {
  const [agrandi, setAgrandi] = useState(false);
  return (
    <SectionPliee titre="Schéma de la famille" resume="Explique l’analyse, ce n’est pas un résultat" ouverte={ouverte} surBascule={basculer} cle="schema-famille">
      <figure className="as-scene">
        <SchemaFamille rang={rang} titre={EXPLICATIONS[rang]!} />
        <figcaption>
          <span>{EXPLICATIONS[rang]}</span>
          <strong>{LEGENDE_SCHEMA}</strong>
          <button type="button" onClick={() => setAgrandi(true)}><IconeAnalyse nom="maximize" />Agrandir</button>
        </figcaption>
      </figure>
      {agrandi && <AgrandirSchema rang={rang} fermer={() => setAgrandi(false)} />}
    </SectionPliee>
  );
}

export function IllustrationsEtude({ fermer, ouvrirFamille }: { fermer: () => void; ouvrirFamille: (rang: number) => void }) {
  return (
    <Fenetre titre="Illustrations et sources" icone="photo" fermer={fermer} large>
      <p><strong>{LEGENDE_SCHEMA}</strong> <span>{ATTRIBUTION_SCHEMA}</span></p>
      <p>Les sources de données de l’étude sont dans Données ; les fonds de carte portent leur propre attribution.</p>
      <ul className="as-illustrations">
        {familles.map((nom, rang) => (
          <li key={nom}>
            <button type="button" onClick={() => ouvrirFamille(rang)}>
              <SchemaFamille rang={rang} titre="" />
              <span><small>{String(rang + 1).padStart(2, "0")}</small> <strong>{nom}</strong></span>
              <span>{EXPLICATIONS[rang]}</span>
            </button>
          </li>
        ))}
      </ul>
    </Fenetre>
  );
}
