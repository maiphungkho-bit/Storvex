import {dispatchAutomation,dispatchAuthorized} from "./automation.js";
import { randomBytes, randomUUID } from "node:crypto";
import { digest, mac, equal, hashPassword, verifyPassword, base32, verifyTotp, seal, unseal, secondFactor } from "./security.js";
const cfg = () => ({ mode: process.env.STORVEX_MODE || (process.env.GAS_URL || process.env.GAS_SECRET || process.env.ADMIN_PASSWORD || process.env.SESSION_SECRET ? "live" : "demo"), url: process.env.GAS_URL, gas: process.env.GAS_SECRET, session: process.env.SESSION_SECRET, password: process.env.ADMIN_PASSWORD });
const ready = (c) => c.mode === "live" && /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(c.url || "") && [c.gas, c.session].every((x) => typeof x === "string" && x.length >= 32 && !x.startsWith("REPLACE")) && c.gas !== c.session;
const cookieName = "storvex_session";
const cookie = (req, value, age) => `${cookieName}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${age}${process.env.VERCEL || req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}`;
function token(req, c) {
  const raw = (req.headers.cookie || "").split(";").map((x) => x.trim()).find((x) => x.startsWith(cookieName + "="))?.slice(cookieName.length + 1) || "", parts = raw.split(".");
  if (parts.length !== 2 || !/^[a-f0-9]{64}$/.test(parts[0]) || !equal(parts[1], mac(c.session, parts[0]))) return null;
  return parts[0];
}
const commands = /* @__PURE__ */ new Set(["advanced.return","advanced.count.add","advanced.receive.manual","advanced.issue","advanced.config", "advanced.location", "advanced.product", "advanced.tag", "advanced.status", "advanced.reserve", "advanced.release", "advanced.receive.create", "advanced.receive.qc", "advanced.receive.putaway", "advanced.receive.commit", "advanced.pick.create", "advanced.pick.scan", "advanced.pack", "advanced.ship", "advanced.task.cancel", "advanced.move", "advanced.count.create", "advanced.count.record", "advanced.count.commit", "automation.diagnostics","automation.overview","automation.rule.save","automation.rule.preview","automation.rule.run","automation.tick","automation.settings.save","automation.template.save","automation.template.test","notifications.preferences.save","notifications.list","notifications.read","automation.jobs","automation.job.control","automation.cleanup","automation.proposals","automation.proposal.close","automation.subscription.save","automation.subscriptions","automation.subscription.revoke","automation.lots","automation.lot.save","automation.reports","automation.report.file","state.part", "storage.maintenance.preview", "storage.maintenance.apply", "operation.request", "operation.execute", "query.page", "report.run", "report.views", "report.view.save", "dashboard.save", "list", "backup", "master.save", "document.save", "document.post", "document.cancel", "document.delete", "import.master", "commercial.setup", "commercial.partner", "commercial.price", "commercial.allocate", "commercial.order", "commercial.pos", "commercial.fulfill", "commercial.payment", "commercial.return", "commercial.refund", "commercial.cancel", "warehouse.setup", "warehouse.save", "warehouse.location", "warehouse.limit", "warehouse.transfer.save", "warehouse.transfer.confirm", "warehouse.transfer.dispatch", "warehouse.transfer.receive", "warehouse.transfer.discrepancy", "warehouse.transfer.cancel", "warehouse.transfer.return", "warehouse.transfer.loss", "barcode.list", "barcode.save", "barcode.generate", "barcode.disable", "barcode.settings", "barcode.history", "barcode.stocktake.create", "barcode.stocktake.get", "barcode.stocktake.count", "barcode.stocktake.complete", "barcode.stocktake.cancel", "barcode.template", "barcode.export", "barcode.logo", "barcode.asset", "storage.list", "storage.settings", "storage.upload", "storage.file", "storage.edit", "storage.backup", "storage.integrity", "storage.preview", "storage.restore", "security.overview", "security.user.save", "security.role.save", "security.group.save", "security.department.save", "security.settings.save", "security.audit", "security.sessions", "security.loginHistory", "security.activity", "security.devices", "security.device.revoke", "security.session.revoke", "security.assign", "profile.save", "preferences.get", "preferences.save", "delegation.list", "delegation.save", "approval.list", "approval.request", "approval.decide", "workflow.save"]);
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  const c = cfg(), action = req.query?.action || new URL(req.url, "http://localhost").searchParams.get("action"), reply = (n, x) => res.status(n).json(x);
  let body = {};
  async function rpc(command, data = {}, requestId = randomUUID()) {
    const t = token(req, c), payload = JSON.stringify({ command, data, requestId, ts: Date.now(), authDigest: t ? digest(t) : "", csrf: req.headers["x-storvex-csrf"] || "", clientIp: mac(c.gas, String(req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown").split(",")[0].trim()), device: String(req.headers["user-agent"] || "Unknown device").slice(0, 200), inputFingerprint: mac(c.session, JSON.stringify({ action, body })) });
    let out;
    try {
      const r = await fetch(c.url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ payload, sig: mac(c.gas, payload) }), redirect: "follow", signal: AbortSignal.timeout(5e4) });
      if (!r.ok) throw Error();
      out = await r.json();
      if (typeof out.ok !== "boolean") throw Error();
    } catch {
      throw new HttpError(502, "Chưa xác định kết quả. Kiểm tra dữ liệu và thử lại cùng mã yêu cầu.");
    }
    if (!out.ok) {
      const msg = String(out.error || "Lỗi xử lý");
      throw new HttpError(msg.startsWith("AUTH:") ? 401 : msg.startsWith("RATE:") ? 429 : msg.startsWith("CSRF:") ? 403 : msg.startsWith("CONFLICT:") ? 409 : 422, msg);
    }
    return out;
  }
  try {
    if(action==="automation-dispatch"){
      if(req.method!=="POST")return reply(405,{ok:false,error:"POST required"});
      if(!ready(c)||!dispatchAuthorized(req.headers.authorization,process.env.AUTOMATION_DISPATCH_SECRET))return reply(401,{ok:false,error:"Unauthorized"});
      return reply(200,await dispatchAutomation(rpc));
    }
    if (req.method === "GET" && action === "status") {
      const status = { mode: c.mode, configured: c.mode === "demo" || ready(c), authenticated: false, version: "1.8.0", pushPublicKey:process.env.VAPID_PUBLIC_KEY||"" };
      if (ready(c) && token(req, c)) try {
        Object.assign(status, await rpc("auth.session"), { authenticated: true });
      } catch (e) {
        if (e.status !== 401) throw e;
      }
      return reply(200, status);
    }
    if (req.method !== "POST") return reply(405, { ok: false, error: "Method not allowed" });
    if (!ready(c)) return reply(503, { ok: false, error: "Chưa cấu hình chế độ Google Sheets." });
    if (req.headers["sec-fetch-site"] === "cross-site") throw new HttpError(403, "Origin không hợp lệ.");
    if (req.headers.origin) {
      let origin;
      try {
        origin = new URL(req.headers.origin);
      } catch {
        throw new HttpError(403, "Origin không hợp lệ.");
      }
      if (origin.host !== req.headers.host || !["http:", "https:"].includes(origin.protocol)) throw new HttpError(403, "Origin không hợp lệ.");
    }
    if (!String(req.headers["content-type"] || "").startsWith("application/json")) throw new HttpError(415, "JSON required");
    try {
      body = typeof req.body === "string" ? JSON.parse(req.body) : req.body;
      if (!body || typeof body !== "object" || Array.isArray(body) || Buffer.byteLength(JSON.stringify(body)) > 28e5) throw Error();
    } catch {
      throw new HttpError(400, "Yêu cầu không hợp lệ.");
    }
    if (action === "login") {
      const username = String(body.username || "admin").trim().toLowerCase();
      if (!/^[a-z0-9._-]{3,60}$/.test(username) || typeof body.password !== "string" || Buffer.byteLength(body.password) > 256) throw new HttpError(401, "Tài khoản hoặc mật khẩu không đúng.");
      if (username === "admin" && typeof c.password === "string" && c.password.length >= 16 && !c.password.startsWith("REPLACE") && equal(mac(c.session, body.password), mac(c.session, c.password))) await rpc("auth.bootstrap", { passwordHash: await hashPassword(body.password) });
      const challenge = await rpc("auth.challenge", { username }), valid = await verifyPassword(body.password, challenge.user?.passwordHash), factor = challenge.user ? secondFactor(challenge.user, body, c.session) : { valid: false }, raw = randomBytes(32).toString("hex"), csrf = randomBytes(32).toString("hex");
      const result = await rpc("auth.finish", { ticket: challenge.ticket, success: valid && factor.valid, ...factor, digest: digest(raw), csrf });
      res.setHeader("Set-Cookie", cookie(req, raw + "." + mac(c.session, raw), 12 * 3600));
      return reply(200, result);
    }
    if (!token(req, c)) throw new HttpError(401, "Phiên đăng nhập đã hết hạn.");
    if (action === "logout") {
      const out = await rpc("auth.logout");
      res.setHeader("Set-Cookie", cookie(req, "", 0));
      return reply(200, out);
    }
    if (action === "password") {
      const m = await rpc("auth.material"), verified = await verifyPassword(body.currentPassword, m.passwordHash), factor = secondFactor(m, body, c.session);
      if (!verified || !factor.valid) throw new HttpError(401, "Mật khẩu hoặc mã xác thực không đúng.");
      const out = await rpc("auth.password", { verified: true, credentialVersion: m.credentialVersion, passwordHash: await hashPassword(body.newPassword) });
      res.setHeader("Set-Cookie", cookie(req, "", 0));
      return reply(200, out);
    }
    if (action === "mfa.start") {
      const m = await rpc("auth.material");
      if (!await verifyPassword(body.password, m.passwordHash) || !secondFactor(m, body, c.session).valid) throw new HttpError(401, "Cần xác thực lại mật khẩu và MFA hiện có.");
      const secret = base32(randomBytes(20)), cipher = seal(secret, c.session, m.userId);
      await rpc("auth.mfa.stage", { verified: true, credentialVersion: m.credentialVersion, cipher });
      return reply(200, { ok: true, secret, uri: `otpauth://totp/Storvex:${encodeURIComponent(m.userId)}?secret=${secret}&issuer=Storvex&algorithm=SHA1&digits=6&period=30` });
    }
    if (action === "mfa.confirm") {
      const m = await rpc("auth.material");
      if (!m.pendingMfa) throw new HttpError(422, "Chưa tạo mã đăng ký MFA.");
      let counter;
      try {
        counter = verifyTotp(unseal(m.pendingMfa.cipher, c.session, m.userId), body.code);
      } catch {
        counter = null;
      }
      if (counter === null) throw new HttpError(422, "Mã xác thực không đúng.");
      const codes = Array.from({ length: 10 }, () => randomBytes(10).toString("hex").toUpperCase()), out = await rpc("auth.mfa.confirm", { verified: true, cipher: m.pendingMfa.cipher, mfaCounter: counter, recovery: codes.map(digest) });
      res.setHeader("Set-Cookie", cookie(req, "", 0));
      return reply(200, { ...out, recoveryCodes: codes });
    }
    if (action === "mfa.disable") {
      const m = await rpc("auth.material");
      if (!await verifyPassword(body.password, m.passwordHash) || !secondFactor(m, body, c.session).valid) throw new HttpError(401, "Cần mật khẩu và mã MFA/mã khôi phục hợp lệ.");
      const out = await rpc("auth.mfa.disable", { verified: true, credentialVersion: m.credentialVersion });
      res.setHeader("Set-Cookie", cookie(req, "", 0));
      return reply(200, out);
    }
    if (!["execute", "list", "backup"].includes(action)) throw new HttpError(400, "Thao tác không hợp lệ.");
    const command = ["list", "backup"].includes(action) ? action : body.command;
    if (!commands.has(command)) throw new HttpError(400, "Thao tác không hợp lệ.");
    let data = body.data || {};
    if (!data || typeof data !== "object" || Array.isArray(data)) throw new HttpError(400, "Dữ liệu không hợp lệ.");
    if (command === "security.user.save") {
      data = { ...data };
      delete data.passwordHash;
      if (data.password) data.passwordHash = await hashPassword(data.password);
      delete data.password;
    }
    const requestId = body.requestId || randomUUID();
    if (!/^[a-zA-Z0-9-]{16,80}$/.test(requestId)) throw new HttpError(400, "Mã yêu cầu không hợp lệ.");
    return reply(200, await rpc(command, data, requestId));
  } catch (e) {
    return reply(e.status || 422, { ok: false, error: e.status ? e.message : "Yêu cầu không hợp lệ: " + String(e.message).slice(0, 160) });
  }
}
