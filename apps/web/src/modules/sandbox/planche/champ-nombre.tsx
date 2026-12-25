import { useRef, useState, type InputHTMLAttributes, type Ref } from "react";
import { LANGUE, type Langue } from "../../../lib/i18n";

/**
 * Nombre d'un champ de saisie dans la langue de l'écran : « 0,20 » se montre « 0.20 » en anglais. Seule la virgule
 * décimale d'un nombre seul change, élément par élément dans une liste séparée par « ; » (« béton 0,20 ; plâtre 0,02 ») ;
 * « 1,2,3 » n'est pas un nombre et reste tel quel.
 */
export const nombreChamp = (valeur: string, langue: Langue = LANGUE): string =>
  langue === "en" ? valeur.split(";").map((x) => x.replace(/^([^,]*\d),(\d+[^,]*)$/, "$1.$2")).join(";") : valeur;

/**
 * Valeur montrée : ce que la personne tape tant qu'il dit la valeur tenue par le parent (« 0, » avant « 0,5 » pour un
 * parent qui tient un nombre), sinon la valeur du parent dans la langue de l'écran. Un champ vidé reste vide, jamais 0.
 */
export function valeurMontree<T>(value: T, tape: string | null, enNombre: boolean, langue: Langue = LANGUE): T | string {
  if (typeof value === "number") {
    if (tape?.trim() && Number(tape.replace(",", ".")) === value) return tape;
    return enNombre && langue === "fr" ? String(value).replace(".", ",") : String(value);
  }
  return typeof value !== "string" || value === tape || !enNombre ? value : nombreChamp(value, langue);
}

/**
 * Champ de saisie d'un nombre (règle commune de la Planche). La traduction de l'affichage ne touche jamais la valeur d'un
 * champ : c'est donc ce champ qui l'écrit dans la langue de l'écran. Ce que la personne tape reste tel quel tant qu'elle
 * est dans le champ ; `liste` : un texte qui cite des nombres (couches d'un mur) ; virgule et point sont acceptés dans les deux langues. Contrôle : `champ-nombre.test.tsx`.
 */
export function ChampNombre({ value, defaultValue, onChange, onBlur, inputMode, liste = false, ref, ...reste }: InputHTMLAttributes<HTMLInputElement> & { ref?: Ref<HTMLInputElement>; readonly liste?: boolean }) {
  const [tape, setTape] = useState<string | null>(null);
  const enNombre = inputMode === "decimal" || liste;
  const ecran = <T,>(v: T) => (enNombre && typeof v === "string" ? nombreChamp(v) : v);
  const initiale = useRef(ecran(defaultValue));
  const montree = valeurMontree(value, tape, enNombre);
  return (
    <input
      {...reste}
      ref={ref}
      inputMode={inputMode}
      {...(value !== undefined ? { value: montree } : {})}
      {...(defaultValue !== undefined ? { defaultValue: initiale.current } : {})}
      onChange={(e) => {
        setTape(e.target.value);
        onChange?.(e);
      }}
      onBlur={(e) => {
        onBlur?.(e);
        setTape(null);
      }}
    />
  );
}
