import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname } from "node:path";
import handler from "../api/index.js";
const root = resolve("public");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname === "/api/index") {
      req.query = Object.fromEntries(url.searchParams);
      let raw = "";
      for await (const chunk of req) {
        raw += chunk;
        if (raw.length > 28e5) {
          res.writeHead(413);
          res.end();
          return;
        }
      }
      req.body = raw || {};
      res.status = (n) => {
        res.statusCode = n;
        return res;
      };
      res.json = (x) => {
        res.setHeader("Content-Type", "application/json");
        res.end(JSON.stringify(x));
      };
      await handler(req, res);
      return;
    }
    const path = resolve(root, "." + (url.pathname === "/" ? "/index.html" : decodeURIComponent(url.pathname)));
    if (!path.startsWith(root + "/") || !(await stat(path)).isFile()) throw Error();
    res.setHeader("Content-Type", types[extname(path)] || "application/octet-stream");
    res.end(await readFile(path));
  } catch {
    if (!res.headersSent) res.writeHead(404);
    res.end("Not found");
  }
}).listen(Number(process.env.PORT || 3e3), "127.0.0.1", () => console.log("Storvex: http://localhost:" + (process.env.PORT || 3e3)));
