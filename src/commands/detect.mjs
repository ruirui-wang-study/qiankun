// qgate profile 检测 —— 扫描仓库特征 → 判定技术栈/架构/项目形态
// 规格：docs/PRODUCT-PLAN.md §6

import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";

const QGATE_DIR = join(process.env.HOME || process.env.USERPROFILE || ".", ".qgate");

function firstExisting(cwd, candidates) {
  return candidates.map((c) => join(cwd, c)).find((p) => existsSync(p)) || null;
}

function readJsonSafe(p) {
  try { return JSON.parse(readFileSync(p, "utf8")); } catch { return null; }
}

export async function runDetect(cwd) {
  const profile = { cwd, stacks: [], arch: [], db: [], shape: "single", detectedAt: new Date().toISOString() };

  // ---- Java ----
  const pom = firstExisting(cwd, ["pom.xml"]);
  const gradle = firstExisting(cwd, ["build.gradle", "build.gradle.kts"]);
  if (pom || gradle) {
    profile.stacks.push("java");
    const pomText = pom ? readFileSync(pom, "utf8") : "";
    const gradleText = gradle ? readFileSync(gradle, "utf8") : "";
    const all = pomText + gradleText;
    if (all.includes("spring-boot")) profile.arch.push("spring");
    // DDD/COLA 目录特征（SKILL.md 判定口径继承）
    for (const mod of ["adapter", "app", "domain", "infrastructure", "client"]) {
      if (existsSync(join(cwd, mod)) || all.includes(`<module>${mod}</module>`)) { profile.arch.push("ddd"); break; }
    }
    if (all.includes("mybatis")) profile.db.push("mybatis-xml");
  }

  // ---- TS/Node ----
  const pkgJsonPath = join(cwd, "package.json");
  const pkg = readJsonSafe(pkgJsonPath);
  if (pkg) {
    profile.stacks.push("ts-node");
    const deps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    if (deps.next || deps.nuxt || deps.vite || deps.vue || deps.react) profile.arch.push("frontend");
    if (deps.prisma) profile.db.push("prisma");
    if (deps.mysql2 || deps.mysql) profile.db.push("mysql");
    if (deps.pg || deps["postgres"]) profile.db.push("postgres");
    if (deps.better_sqlite3 || deps["better-sqlite3"] || deps.sqlite3) profile.db.push("sqlite");
  }

  // ---- Python ----
  const pyproj = firstExisting(cwd, ["pyproject.toml", "requirements.txt", "setup.py"]);
  if (pyproj) profile.stacks.push("python");

  // ---- Go（特征预留，栈包 V2）----
  if (existsSync(join(cwd, "go.mod"))) profile.stacks.push("go");

  // ---- monorepo ----
  if (firstExisting(cwd, ["pnpm-workspace.yaml", "turbo.json", "nx.json", "lerna.json", "go.work"])) {
    profile.shape = "monorepo";
  }

  // ---- 散目录（无任何包管理器）----
  if (profile.stacks.length === 0) {
    profile.shape = "loose";
    profile.stacks.push("loose");
  }

  // ---- db 通用线索 ----
  if (existsSync(join(cwd, "DATABASE_URL"))) profile.db.push("unknown-env");

  mkdirSync(QGATE_DIR, { recursive: true });
  writeFileSync(join(QGATE_DIR, "profile.json"), JSON.stringify(profile, null, 2), "utf8");
  console.log(JSON.stringify(profile, null, 2));
}
