// qgate License 骨架 —— Ed25519 本地验签，零网络（规格：docs/PRODUCT-PLAN.md §5）
// MVP 范围：本地生成开发密钥 + 签发/验签闭环；正式签发服务（Cloudflare Workers）V1.1 接入。
//
// License 文件格式 ~/.qgate/license.json：
// {
//   "licensee": "dev@example.com", "plan": "pro", "machine": "<指纹>",
//   "issuedAt": "ISO", "expiresAt": "ISO",
//   "sig": "<base64 of Ed25519 signature over canonical JSON without sig>"
// }

import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { generateKeyPairSync, sign, verify as edVerify, createHash } from "node:crypto";
import { join } from "node:path";
import { homedir, hostname, userInfo, platform } from "node:os";

const QGATE_DIR = join(homedir(), ".qgate");
const LICENSE_PATH = join(QGATE_DIR, "license.json");
const KEY_PATH = join(QGATE_DIR, "dev-key.json"); // 开发私钥（仅本地开发；生产换 Workers 签发，包内只带公钥）

/** 机器指纹：hostname+username+platform 的 SHA256 前 16 位（不采集任何其他信息） */
export function machineFingerprint() {
  let user = "";
  try { user = userInfo().username; } catch { /* 某些环境 userInfo 抛错 */ }
  return createHash("sha256").update(`${hostname()}|${user}|${platform()}`).digest("hex").slice(0, 16);
}

function stripBom(s) { return s && s.charCodeAt(0) === 0xfeff ? s.slice(1) : s; }

/** canonical 序列化（键排序，去 sig）——签名与验签必须用同一形态 */
function canonical(payload) {
  const { sig, ...rest } = payload;
  return Object.keys(rest).sort().map((k) => `${k}:${JSON.stringify(rest[k])}`).join("|");
}

/** 本地生成开发密钥对（一次） */
export function ensureDevKey() {
  mkdirSync(QGATE_DIR, { recursive: true });
  if (!existsSync(KEY_PATH)) {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    writeFileSync(KEY_PATH, JSON.stringify({
      private: privateKey.export({ type: "pkcs8", format: "pem" }),
      public: publicKey.export({ type: "spki", format: "pem" }),
    }, null, 2), "utf8");
  }
  return JSON.parse(readFileSync(KEY_PATH, "utf8"));
}

/** 签发（开发模式：本地私钥；生产模式由 Workers 保管私钥签发，CLI 只内置公钥） */
export function issueLicense({ licensee, plan = "pro", days = 365 }) {
  const key = ensureDevKey();
  const payload = {
    licensee,
    plan,
    machine: machineFingerprint(),
    issuedAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + days * 86400000).toISOString(),
  };
  const sig = sign(null, Buffer.from(canonical(payload)), key.private);
  payload.sig = sig.toString("base64");
  mkdirSync(QGATE_DIR, { recursive: true });
  writeFileSync(LICENSE_PATH, JSON.stringify(payload, null, 2), "utf8");
  return payload;
}

/** 验签（hook 路径可用：纯本地、无网络、毫秒级）。返回 { valid, reason?, plan? } */
export function verifyLicense() {
  if (!existsSync(LICENSE_PATH)) return { valid: false, reason: "no-license" };
  let payload;
  try { payload = JSON.parse(stripBom(readFileSync(LICENSE_PATH, "utf8"))); }
  catch { return { valid: false, reason: "malformed" }; }
  if (payload.expiresAt && new Date(payload.expiresAt) < new Date()) return { valid: false, reason: "expired" };
  if (payload.machine && payload.machine !== machineFingerprint()) return { valid: false, reason: "machine-mismatch" };
  try {
    const key = JSON.parse(readFileSync(KEY_PATH, "utf8"));
    const ok = edVerify(null, Buffer.from(canonical(payload)), key.public, Buffer.from(payload.sig, "base64"));
    return ok ? { valid: true, plan: payload.plan } : { valid: false, reason: "bad-signature" };
  } catch { return { valid: false, reason: "key-error" }; }
}
