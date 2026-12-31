import { readFileSync, writeFileSync } from "node:fs";
import { build } from "esbuild";
const gasSources = [
  "public/core.js",
  "public/warehouse-core.js",
  "google-apps-script/Server.gs",
  "google-apps-script/Storage.gs",
  "public/barcode-core.js",
  "google-apps-script/Barcode.gs",
  "google-apps-script/Warehouse.gs",
  "public/commercial-core.js",
  "google-apps-script/Commercial.gs",
  "public/analytics-core.js",
  "google-apps-script/Analytics.gs",
  "public/security-core.js",
  "google-apps-script/Security.gs",
  "google-apps-script/Workflow.gs",
  "google-apps-script/SecurityIndex.gs",
  "google-apps-script/Partitions.gs",
  "google-apps-script/Queries.gs",
  "google-apps-script/FullBackup.gs",
  "google-apps-script/OperationApproval.gs",
  "google-apps-script/StateTransport.gs",
  "public/automation-core.js",
  "google-apps-script/Automation.gs",
  "google-apps-script/AutomationCommands.gs",
  "public/advanced-core.js",
  "google-apps-script/Advanced.gs"
];
writeFileSync("google-apps-script/Code.gs", gasSources.map((path) => readFileSync(path, "utf8")).join("\n"));
await build({ entryPoints: ["public/app-v1.js"], outfile: "public/bundle.js", bundle: true, minify: true, platform: "browser", target: ["es2022"] });
console.log("Built Code.gs and browser bundle");
