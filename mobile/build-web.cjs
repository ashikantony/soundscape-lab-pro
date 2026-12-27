const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const output = path.join(__dirname, "www");
const assets = ["index.html", "style.css", "theme.css", "app.js", "voice.js",
  "audio-tools.js", "shell.js", "icon.svg", "hero-art.svg", "manifest.webmanifest",
  "sw.js", "icon-192.png", "icon-512.png", "studio-dsp.js", "commerce.js", "login.html",
  "preview-ui.wav", "preview-sweep.wav", "preview-impact.wav", "privacy.html", "terms.html"];
fs.mkdirSync(output, {recursive: true});
for (const file of assets) fs.copyFileSync(path.join(root, "web", file), path.join(output, file));
require("esbuild").buildSync({entryPoints:[path.join(__dirname,"native-export.js")],
  bundle:true,platform:"browser",format:"iife",outfile:path.join(output,"native-export.js")});
const index=path.join(output,"index.html");
fs.writeFileSync(index,fs.readFileSync(index,"utf8").replace('<script src="app.js">',
  '<script src="native-export.js"></script><script src="app.js">'));
console.log("Prepared mobile web assets.");
