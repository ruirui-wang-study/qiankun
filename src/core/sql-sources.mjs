// qgate SQL 来源适配器之：Mapper XML 完整校验已在 verify-sql.mjs。
// 本文件：裸 .sql / migration 文件已由 verify-sql.mjs 的 source="sql" 分支覆盖；
// 此处补 Prisma migrations 目录扫描（V1.1）。

export function findSqlSources(cwd, { includePrisma = true } = {}) {
  const { readdirSync, existsSync, statSync } = require("node:fs");
  const { join } = require("node:path");
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 6) return;
    let entries;
    try { entries = readdirSync(dir); } catch { return; }
    for (const name of entries) {
      if (["node_modules", ".git", "target", "dist", "build"].includes(name)) continue;
      const p = join(dir, name);
      let st;
      try { st = statSync(p); } catch { continue; }
      if (st.isDirectory()) walk(p, depth + 1);
      else if (/\.(xml|sql)$/i.test(name)) out.push(p);
    }
  };
  walk(cwd, 0);
  if (includePrisma && existsSync(join(cwd, "prisma"))) out.push(join(cwd, "prisma"));
  return out;
}
