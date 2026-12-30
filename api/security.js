import { randomBytes, createHash, createHmac, timingSafeEqual, scrypt as nativeScrypt, createCipheriv, createDecipheriv } from "node:crypto";
import { promisify } from "node:util";
const scrypt = promisify(nativeScrypt);
export const digest = (x) => createHash("sha256").update(String(x)).digest("hex");
export const mac = (key2, x) => createHmac("sha256", key2).update(String(x)).digest("hex");
export const equal = (a, b) => {
  const x = Buffer.from(String(a ?? "")), y = Buffer.from(String(b ?? ""));
  return x.length === y.length && timingSafeEqual(x, y);
};
export function passwordPolicy(p) {
  if (typeof p !== "string" || p.length < 12 || Buffer.byteLength(p) > 256) throw Error("Mật khẩu cần từ 12 ký tự, tối đa 256 byte.");
}
export async function hashPassword(p) {
  passwordPolicy(p);
  const salt = randomBytes(16).toString("hex"), hash = await scrypt(p, salt, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return `scrypt:32768:8:1:${salt}:${hash.toString("hex")}`;
}
export async function verifyPassword(p, encoded) {
  if (typeof p !== "string" || Buffer.byteLength(p) > 256) return false;
  const parts = String(encoded || "").split(":");
  if (parts.length !== 6 || parts[0] !== "scrypt" || parts[1] !== "32768" || parts[2] !== "8" || parts[3] !== "1" || !/^[a-f0-9]{32}$/.test(parts[4]) || !/^[a-f0-9]{128}$/.test(parts[5])) {
    await scrypt(p, "storvex-invalid-account", 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
    return false;
  }
  const hash = await scrypt(p, parts[4], 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
  return equal(hash.toString("hex"), parts[5]);
}
const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes) {
  let bits = 0, n = 0, out = "";
  for (const b of bytes) {
    n = n << 8 | b;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += alphabet[n >>> bits & 31];
    }
  }
  if (bits) out += alphabet[n << 5 - bits & 31];
  return out;
}
export function decode32(s) {
  let bits = 0, n = 0, out = [];
  for (const c of String(s).toUpperCase().replace(/=+$/, "")) {
    const v = alphabet.indexOf(c);
    if (v < 0) throw Error("Invalid base32");
    n = n << 5 | v;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push(n >>> bits & 255);
    }
  }
  return Buffer.from(out);
}
export function totp(secret, counter, digits = 6) {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", decode32(secret)).update(b).digest(), offset = h.at(-1) & 15;
  return String((h.readUInt32BE(offset) & 2147483647) % 10 ** digits).padStart(digits, "0");
}
export function verifyTotp(secret, code, now = Date.now()) {
  if (!/^\d{6}$/.test(String(code || ""))) return null;
  const c = Math.floor(now / 3e4);
  for (const n of [c, c - 1, c + 1]) if (n >= 0 && equal(totp(secret, n), code)) return n;
  return null;
}
const key = (secret) => createHash("sha256").update("storvex-mfa-v16\0" + secret).digest();
export function seal(value, secret, userId) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key(secret), iv);
  cipher.setAAD(Buffer.from(userId));
  const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((x) => x.toString("base64url")).join(".");
}
export function unseal(value, secret, userId) {
  const [iv, tag, data] = String(value).split(".").map((x) => Buffer.from(x, "base64url")), decipher = createDecipheriv("aes-256-gcm", key(secret), iv);
  decipher.setAAD(Buffer.from(userId));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
}
export function secondFactor(material, body, secret) {
  if (!material.mfa) return { valid: true };
  if (body.recoveryCode) {
    const recoveryDigest = digest(String(body.recoveryCode).trim().toUpperCase());
    return { valid: (material.recovery || []).some((x) => equal(x, recoveryDigest)), recoveryDigest };
  }
  try {
    const counter = verifyTotp(unseal(material.mfa, secret, material.userId || material.id), body.code);
    return { valid: counter !== null, mfaCounter: counter };
  } catch {
    return { valid: false };
  }
}
