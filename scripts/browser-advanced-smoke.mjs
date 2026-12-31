import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import handler from "../api/index.js";
import { securityFixture } from "../tests-v1/security-fixture.mjs";
import { hashPassword } from "../api/security.js";
const { chromium } = await import(process.env.STORVEX_PLAYWRIGHT_MODULE || "playwright");
const oldFetch = global.fetch, oldEnv = { ...process.env }, f = securityFixture();
const stateCache = /* @__PURE__ */ new Map();
f.c.CacheService = { getScriptCache: () => ({ get: (key) => stateCache.get(key) ?? null, putAll: (values) => Object.entries(values).forEach(([key, value]) => stateCache.set(key, value)) }) };
f.c.setupSecurityV16();
let state = f.c.StorvexAnalytics.migrate(f.c.StorvexWarehouse.migrate(f.c.StorvexCore.blank()));
state.products = [{ id: "product-browser", sku: "BROWSER", name: "Hàng kiểm thử trình duyệt", unitId: "unit-each", active: true, price: 100, salePrice: 200, min: 1 }];
state.suppliers = [{ id: "supplier-browser", code: "NCC", name: "Nhà cung cấp", active: true }];
state.customers = [{ id: "customer-browser", code: "KH", name: "Khách hàng", active: true }];
f.c.snapshot_(f.ss, state, randomUUID());
f.session({ id: "user-root", username: "admin", name: "Quản trị Storvex", passwordHash: await hashPassword("browser-test-password-123") });
Object.assign(process.env, { STORVEX_MODE: "live", GAS_URL: "https://script.google.com/macros/s/test/exec", GAS_SECRET: "a".repeat(64), SESSION_SECRET: "b".repeat(64) });
delete process.env.ADMIN_PASSWORD;
f.c.setupStorvexV170();
f.c.setupStorvexV180();
const W=f.c.StorvexWarehouse,C=f.c.StorvexCore;
let v=f.c.latest_(f.ss).data;
const bin=C.action(v,"warehouse.location",{warehouseId:W.DEFAULT,code:"BIN-B",name:"Vị trí B",type:"BIN"},{requestId:randomUUID()});
v=bin.data;
for(const kind of ["PURCHASE","SALE"]){
 v=C.action(v,"commercial.order",{kind,warehouseId:W.DEFAULT,partnerId:kind==="PURCHASE"?"supplier-browser":"customer-browser",lines:[{productId:"product-browser",locationId:W.LOC,quantity:40,price:kind==="PURCHASE"?100:200}]},{requestId:randomUUID()}).data;
}
f.c.snapshot_(f.ss,v,randomUUID());

global.fetch = async (url2, options) => new Response(f.c.doPost({ postData: { contents: options.body } }));
const root = resolve("public"), mime = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".webmanifest": "application/manifest+json" };
const server = createServer(async (req, res) => {
  try {
    const url2 = new URL(req.url, "http://localhost");
    if (url2.pathname === "/api/index") {
      let raw = "";
      for await (const part of req) raw += part;
      req.query = Object.fromEntries(url2.searchParams);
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
    const path = resolve(root, "." + (url2.pathname === "/" ? "/index.html" : url2.pathname));
    if (!path.startsWith(root + "/")) throw Error("Path");
    res.setHeader("Content-Type", mime[extname(path)] || "application/octet-stream");
    res.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'");
    res.end(await readFile(path));
  } catch (err) {
    res.statusCode = 404;
    res.end("Not found");
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const url = "http://127.0.0.1:" + server.address().port, browser = await chromium.launch({ headless: true, executablePath: process.env.STORVEX_CHROMIUM || "/usr/bin/chromium", args: ["--no-sandbox", "--disable-dev-shm-usage", ...process.env.STORVEX_CHROMIUM_ARGS ? JSON.parse(process.env.STORVEX_CHROMIUM_ARGS) : []] });
mkdirSync("verification", { recursive: true });
const errors=[];
const results=[];
try{
 for(const [name,viewport] of [["desktop",{width:1440,height:1000}],["mobile",{width:390,height:844}]]){
  const context=await browser.newContext({viewport}),page=await context.newPage();
  page.on("pageerror",err=>errors.push(err.message));
  await page.goto(url);await page.locator("#login [name=username]").fill("admin");await page.locator("#login [name=password]").fill("browser-test-password-123");await page.locator("#login button.primary").click();await page.locator(".shell").waitFor();
  await page.evaluate(()=>globalThis.StorvexNavigate("advanced"));
  const root=page.locator("#advanced-root");
  if(await page.evaluate(()=>document.documentElement.dataset.theme)==="dark")await page.locator("[data-act=theme]").click();
  await root.locator("h1").waitFor();
  const tab=async id=>{await root.locator(`[data-adv=tab][data-id=${id}]`).click();};
  const button=async (act,id)=>{const loc=root.locator(`[data-adv=${act}]${id?'[data-id="'+id+'"]':""}`);await loc.first().click();};
  const form=()=>root.locator("form[data-adv-form]");
  const field=n=>form().locator(`[name=${n}]`);
  async function submit(){
    const before=await page.evaluate(()=>globalThis.StorvexInventory().revision);
    const foot=form().locator(".adv-footer button");const a=await foot.nth(0).boundingBox(),b=await foot.nth(1).boundingBox();assert.ok(a.x<b.x,"cancel before save");
    await foot.nth(1).click();
    try{await page.waitForFunction(n=>globalThis.StorvexInventory().revision>n,before,{timeout:10000});await root.locator("h1").waitFor({timeout:10000});}catch(err){throw Error("Submit failed: "+(await root.textContent())+" toast "+(await page.locator("#toast").textContent()));}
  }
  async function config(mode){
    await button("config");await field("mode").selectOption(mode);await field("strategy").selectOption("FEFO");await submit();
  }
  async function checkLayout(suffix){
    const dim=await page.evaluate(()=>({w:innerWidth,s:document.documentElement.scrollWidth}));
    assert.ok(dim.s<=dim.w+1,JSON.stringify({name,suffix,...dim}));
    await page.screenshot({path:`verification/advanced-${name}-${suffix}.png`});
  }
  await config("Advanced");
  await tab("locations");await button("location-edit",W.LOC);await field("x").fill("20");await field("y").fill("30");await field("quantityMax").fill("1000");await submit();
  await checkLayout("map-light");await button("location-detail",W.LOC);await root.locator("img[data-location-qr]").waitFor();await page.waitForFunction(()=>document.querySelector("#advanced-root img[data-location-qr]")?.complete&&document.querySelector("#advanced-root img[data-location-qr]")?.naturalWidth>0);await button("cancel");
  await tab("lots");await button("manual-receive");await field("productId").selectOption("product-browser");await field("locationId").selectOption(W.LOC);await field("quantity").fill("3");await field("unitPrice").fill("100");await field("lotCode").fill("LOT-"+name);await field("serials").fill("S-"+name+"-1\nS-"+name+"-2\nS-"+name+"-3");await checkLayout("receipt-light");await submit();
  await tab("reservations");await button("reserve");await field("productId").selectOption("product-browser");await field("locationId").selectOption(W.LOC);await field("quantity").fill("1");await field("note").fill("Browser hold "+name);await submit();
  const rid=await page.evaluate(()=>globalThis.StorvexInventory().advanced.reservations.at(-1).id);await button("release",rid);await submit();
  await config("Professional");await tab("workflow");
  await button("receive");await field("quantity").fill("2");await field("lotCode").fill("PO-"+name);await field("locationId").selectOption(W.LOC);await submit();
  let tid=await page.evaluate(()=>globalThis.StorvexInventory().advanced.tasks.at(-1).id);
  await button("task",tid);await button("qc",tid);await field("status").selectOption("AVAILABLE");await submit();
  await button("task",tid);await button("putaway",tid);await field("locationId").selectOption(bin.result.id);await field("scan").fill("STORVEX:LOC:"+W.DEFAULT+":"+bin.result.id);await submit();
  await button("task",tid);await button("receive-commit",tid);await submit();
  await button("pick");await field("locationId").selectOption(W.LOC);await field("quantity").fill("1");await submit();
  tid=await page.evaluate(()=>globalThis.StorvexInventory().advanced.tasks.at(-1).id);
  const pick=await page.evaluate(id=>{const d=globalThis.StorvexInventory(),t=d.advanced.tasks.find(t=>t.id===id),r=d.advanced.reservations.find(r=>r.id===t.reservationId),a=r.allocations[0];return {bucket:d.advanced.stock.find(b=>b.id===a.bucketId),qty:a.quantity};},tid);
  await button("task",tid);await button("pick-scan",pick.bucket.id);await field("scan").fill("STORVEX:LOC:"+W.DEFAULT+":"+W.LOC);await field("itemScan").fill(pick.bucket.serial||pick.bucket.lotCode||pick.bucket.id);await field("quantity").fill(String(pick.qty));await submit();
  await button("task",tid);await button("pack",tid);await submit();
  await button("task",tid);await root.locator(".adv-packages").waitFor();await button("ship",tid);await submit();
  const saleId=await page.evaluate(()=>globalThis.StorvexInventory().commercialOrders.find(o=>o.kind==="SALE").id);
  await button("return");await field("orderId").selectOption(saleId);await field("locationId").selectOption(W.LOC);await field("quantity").fill("1");if(pick.bucket.serial)await field("serials").fill(pick.bucket.serial);await submit();
  await tab("counts");await button("count");await field("locationId").selectOption(bin.result.id);await field("productId").selectOption("product-browser");await submit();
  tid=await page.evaluate(()=>globalThis.StorvexInventory().advanced.tasks.at(-1).id);
  // Expected quantities are hidden in blind-count API projection; use fixture physical observations.
  const actual=f.c.latest_(f.ss).data.advanced.tasks.find(t=>t.id===tid).counts;
  await button("task",tid);assert.ok(!(await root.textContent()).includes("Tồn sổ"));
  for(const item of actual){await button("count-record",item.bucketId);await field("counted").fill(String(item.expected));await submit();await button("task",tid);}
  await button("count-add",tid);await field("quantity").fill("1");await field("lotCode").fill("FOUND-"+name);await field("serials").fill("FOUND-"+name);await submit();
  await button("task",tid);await button("count-commit",tid);await submit();
  await tab("reports");await checkLayout("reports-light");
  const originalTheme=await page.evaluate(()=>document.documentElement.dataset.theme);if(originalTheme!=="dark")await page.locator("[data-act=theme]").click();
  await checkLayout("reports-dark");await tab("locations");await checkLayout("map-dark");await tab("lots");await button("manual-receive");await checkLayout("receipt-dark");await button("cancel");
  await page.evaluate(()=>globalThis.StorvexNavigate("automation"));await page.locator("[data-auto=tab][data-id=diagnostics]").click();await page.locator("h2").filter({hasText:"Chẩn đoán kênh gửi"}).waitFor();
  // Reset mode to Standard for next independent viewport; all tasks have ended.
  await page.evaluate(()=>globalThis.StorvexNavigate("advanced"));await root.locator("h1").waitFor();await config("Standard");
  assert.equal(f.c.StorvexAdvanced.discrepancies(f.c.latest_(f.ss).data).length,0);
  results.push({name,viewport,passed:true,themes:["light","dark"]});await context.close();
 }
 assert.deepEqual(errors,[]);
 writeFileSync("verification/browser-advanced-result.json",JSON.stringify({passed:true,browser:await browser.version(),results,errors,scope:"Real Chromium; signed Node API + Apps Script VM fixture, not live Google"},null,2));
 console.log("V18 Chromium PASS: PC/mobile light/dark, mode/capacity/map/QR, serial receipts, reservation release, PO-QC-putaway, pick/pack/ship, blind count, reports and diagnostics");
}finally{await browser.close();await new Promise(r=>server.close(r));global.fetch=oldFetch;Object.assign(process.env,oldEnv);}
