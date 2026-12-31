import webpush from "web-push";
import { readFile } from "node:fs/promises";
import { makeWorkbook } from "../public/excel.js";
import { reportPdf } from "../public/report-export.js";
import { digest, equal } from "./security.js";
export function dispatchAuthorized(header, secret) {
  return typeof secret === "string" && secret.length >= 32 && equal(digest(header || ""), digest("Bearer " + secret));
}
export async function dispatchAutomation(rpc, { send = webpush.sendNotification.bind(webpush) } = {}) {
  const result = [];
  for (let i = 0; i < 3; i++) {
    const { job } = await rpc("internal.automation.claim");
    if (!job) break;
    let payload = { id: job.id, lease: job.lease }, beganSend = false;
    try {
      if (job.kind === "report") {
        const r = job.report;
        const bytes = r.format === "xlsx" ? makeWorkbook(r.columns, r.rows.map((x) => r.columns.map((k) => x[k] ?? ""))) : new Uint8Array((await reportPdf(r.title, r.columns, r.rows, new Uint8Array(await readFile(new URL("../public/fonts/DejaVuSans.ttf", import.meta.url))))).output("arraybuffer"));
        if (bytes.length > 16e5) throw Error("Báo cáo quá lớn; thu hẹp phạm vi");
        payload.base64 = Buffer.from(bytes).toString("base64");
        payload.revision = r.revision;
      } else {
        const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey, VAPID_SUBJECT: subject } = process.env;
        if (!publicKey || !privateKey || !subject) throw Error("Chưa cấu hình VAPID");
        payload.expiredSubscriptions = [];
        payload.accepted=0;
        for (const sub of job.subscriptions) {
          if (!/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9.-]+\.push\.apple\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\//.test(sub.subscription.endpoint)) throw Error("Endpoint không hợp lệ");
          beganSend = true;
          try {
            await send(sub.subscription, JSON.stringify(job.message), { TTL: 3600, timeout: 1e4, topic: digest(job.id).slice(0, 32), vapidDetails: { subject, publicKey, privateKey } });
            payload.accepted++;
          } catch (e) {
            if ([404, 410].includes(e.statusCode)) payload.expiredSubscriptions.push(sub.id);
            else throw e;
          }
        }
      }
    } catch (e) {
      payload = { id: job.id, lease: job.lease, error: beganSend ? "Push provider error / kết quả gửi chưa xác định" : String(e.message || e).slice(0, 160), uncertain: beganSend };
    }
    await rpc("internal.automation.complete", payload);
    result.push({ id: job.id, ok: !payload.error });
  }
  return { ok: true, processed: result };
}
