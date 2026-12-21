import { renderToStaticMarkup } from "react-dom/server";
import { expect,it } from "vitest";
import { modeleVide, REGLAGES_IMAGES_SCENES } from "@parcours/sandbox-planche-model";
import { ExportImagesScenes } from "./export-images-scenes";
const noop=()=>undefined;
it("F14.3 : résolutions ASCII, nom avant émission, JPEG sans transparence",()=>{
  const html=renderToStaticMarkup(<ExportImagesScenes modele={modeleVide()} ouvert reglage={{...REGLAGES_IMAGES_SCENES,format:"jpeg"}} maj={noop}
    basculer={noop} exporter={noop} annuler={noop} occupe={false} possible progression={null} erreur={null} exemple="P-01-Vue.jpg" />);
  expect(html).toContain("1920 x 1080");expect(html).toContain("3508 x 2480");expect(html).not.toContain("×");
  expect(html).toMatch(/<input type="checkbox" disabled=""\/>Fond transparent/);
  expect(html).toContain("P-01-Vue.jpg");
});
