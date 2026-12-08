// Depuis le checkout assemblé L01 + L05, crée un serveur éphémère sans écoute publique.
import { build } from "esbuild";
import { createServer } from "node:http";
const bundle = await build({
  stdin: { contents: `
    import {createRoot} from 'react-dom/client';
    import {BrowserRouter} from 'react-router-dom';
    import {QueryClient, QueryClientProvider} from '@tanstack/react-query';
    import AnalyseSites from './apps/web/src/modules/studio/analyse-sites/AnalyseSites';
    createRoot(document.getElementById('root')).render(
      <BrowserRouter><QueryClientProvider client={new QueryClient()}><AnalyseSites onglet="analyser"/></QueryClientProvider></BrowserRouter>);
  `, resolveDir: process.cwd(), loader: "tsx" },
  outfile: "recette.js", bundle: true, jsx: "automatic", write: false,
});
const html = '<!doctype html><html lang="fr"><meta charset="utf-8"><link rel="stylesheet" href="/recette.css"><div id="root"></div><script src="/recette.js"></script></html>';
const app = createServer((req, res) => {
  if (req.url === "/") { res.setHeader("Content-Type", "text/html; charset=utf-8"); return res.end(html); }
  const file = bundle.outputFiles.find(f => "/" + f.path.split("/").pop() === req.url);
  if (!file) { res.statusCode = 404; return res.end(); }
  res.setHeader("Content-Type", req.url.endsWith(".css") ? "text/css" : "text/javascript");
  res.end(file.contents);
});
await new Promise(resolve => app.listen(0, "127.0.0.1", resolve));
try {
  process.env.RECETTE_URL = "http://127.0.0.1:" + app.address().port;
  await import("./recette-navigateur.mjs");
} finally { app.close(); }
