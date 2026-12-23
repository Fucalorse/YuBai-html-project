import { mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "vite";

const { output } = await build({ build: { write: false, modulePreload: false } });
const js = output.find((file) => file.isEntry).code;
const css = output.find((file) => file.fileName.endsWith(".css")).source;
const wallpaper = await readFile("public/wallpaper.png", "base64");
const page = output.find((file) => file.fileName === "index.html").source
  .replace(/<link rel="preload"[^>]*>/, () => `<script id="wallpaper" type="application/octet-stream">${wallpaper}</script>`)
  .replace(/<link rel="stylesheet"[^>]*>/, () => `<style id="blog-css">${css}</style>`)
  .replace(/<script type="module"[^>]*><\/script>/, () => `<script id="blog-app" type="module">${js.replace(/<\/script/gi, "<\\/script")}</script>`);

if (!page.includes('id="blog-app"') || !page.includes('id="blog-css"') || !page.includes('id="wallpaper"')) {
  throw new Error("未能内嵌全部网页资源");
}
await mkdir("dist", { recursive: true });
await writeFile("dist/index.html", page);

// Generate the offline first-run dataset from the same source as the UI.
globalThis.location = { pathname: "/" };
globalThis.document = { getElementById: id => id === "blog-articles" ? { textContent: "[]" } : null };
const { loadArticles, loadSite } = await import("./src/articles.js");
const { initialConfig, base, targets, groups } = await import("./src/settings.js");
await writeFile("dist/seed.json", JSON.stringify({ posts: loadArticles(), site: await loadSite(),
  config: initialConfig, base, targets: Object.keys(targets), fields: Object.assign({}, ...Object.values(groups)) }));
