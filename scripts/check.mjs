import { readdirSync, readFileSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { Script } from "node:vm";
for (const dir of ["public", "api", "scripts", "tests-v1"]) for (const file of readdirSync(dir)) {
  if (!/\.(m?js)$/.test(file)) continue;
  const r = spawnSync(process.execPath, ["--check", `${dir}/${file}`], { stdio: "inherit" });
  if (r.status !== 0) process.exit(1);
}
new Script(readFileSync("google-apps-script/Code.gs", "utf8"));
for (const f of ["vercel.json", "package.json", "public/manifest.webmanifest"]) JSON.parse(readFileSync(f, "utf8"));
for (const f of ["index.html", "bundle.js", "core.js", "styles.css", "icon.svg", "icon-192.png", "icon-512.png", "sw.js"]) if (!existsSync("public/" + f)) throw Error("Missing " + f);
console.log("Storvex source checks passed.");
