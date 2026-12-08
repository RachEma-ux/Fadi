import assert from "node:assert/strict";
import { chromium } from "playwright";

const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
try {
  const page = await browser.newPage();
  await page.route("**/auth/me", r => r.fulfill({ json: {
    id: "test", displayName: "Recette", email: "studio@example.invalid", emailVerified:true,
  } }));
  await page.route("**/studio05/api/studies", r => r.fulfill({json:{studies:[]}}));
  await page.route("**/notifications", r => r.fulfill({json:{items:[], seenAt:null}}));
  const palettes = [];
  await page.route("**/preferences/studio05-palettes", r => {
    if (r.request().method() === "POST") {
      const palette = r.request().postDataJSON();
      palettes.push(palette);
      return r.fulfill({status:201, json:palette});
    }
    return r.fulfill({json:{palettes}});
  });
  const calculs = [];
  page.on("request", r => { if (/\/compute(?:\/|$)/.test(new URL(r.url()).pathname)) calculs.push(r.url()); });
  await page.route("**/geodata/api/zones", r => r.fulfill({ json: {zones:[{
    id:"gdzone_test",revision:7,nom:"Parcelle de recette",nature:"zone",
    geometrie:{type:"Polygon",coordinates:[[[0,0],[1,0],[1,1],[0,1],[0,0]]]},
  }]}}));
  await page.goto((process.env.BASE_URL ?? "http://localhost:3001") + "/studio/analyse-sites?onglet=presenter");
  const studio = page.locator(".analyse-sites");
  await studio.getByRole("button",{name:"Verrouiller Bâti"}).click();
  assert.equal(await studio.getByLabel("Bâti",{exact:true}).isDisabled(),true);
  await studio.getByLabel("Eau",{exact:true}).fill("#112233");
  await studio.getByLabel("Nom de la palette").fill("Eau sombre");
  await studio.getByRole("button",{name:"Enregistrer la palette"}).click();
  await studio.getByRole("button",{name:"Annuler",exact:true}).click();
  assert.equal(await studio.getByLabel("Eau",{exact:true}).inputValue(),"#b5d3d6");
  await studio.getByRole("button",{name:"Appliquer Eau sombre"}).click();
  assert.equal(await studio.getByLabel("Eau",{exact:true}).inputValue(),"#112233");
  await studio.getByText("Capacités GDE · 36 familles").click();
  await studio.getByLabel("Vue",{exact:true}).selectOption("Plan 2D");
  await studio.getByLabel("Zone de contexte").selectOption("gdzone_test:7");
  await studio.getByRole("img",{ name:"Parcelle de recette" }).waitFor();
  const dessin = await studio.getByRole("img",{name:"Parcelle de recette"}).locator("g path").getAttribute("d");
  await studio.getByLabel("Vue",{exact:true}).selectOption("Perspective");
  await studio.getByText("Le contour de cette zone est disponible en Plan 2D.").waitFor();
  await studio.getByLabel("Mode",{exact:true}).selectOption("Territorial / SIG");
  await studio.getByLabel("Vue",{exact:true}).selectOption("Plan 2D");
  assert.equal(await studio.getByRole("img",{name:"Parcelle de recette"}).locator("g path").getAttribute("d"),dessin);
  assert.deepEqual(calculs,[]);
  console.log("Chromium : verrou, historique, palette, contour natif r7, changement de vue sans appel Compute.");
} finally { await browser.close(); }
