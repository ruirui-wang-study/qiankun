// qgate SQL 来源适配器之：扫描仓库里的 SQL 载体文件（Mapper XML / 裸 .sql / migration / prisma）
// 主校验逻辑在 verify-sql.mjs（标签配平 + 剥占位 + EXPLAIN + 错误喂回）；本文件只负责"找全"。
// 规格：docs/PRODUCT-PLAN.md §5（SQL 来源适配器：MyBatis XML → 裸 .sql/migration → Prisma）

import { readdirSync, existsSync, statSync } from "node:fs";
import { join } from "node:path";

const SKIP_DIRS = new Set(["node_modules", ".git", "target", "dist", "build", ".venv", "__pycache__"]);

/** 递归扫出 .xml/.sql 载体，返回绝对路径列表 */
export function findSqlSources(cwd, { includePrisma = true, maxDepth = 6 } = {}) {
  const out = [];
  const walk = (dir, depth) => {
    if (depth > maxDepth) return;
    let entries;
    try { entries = readdirSync(dir); } catch { return; }
    for (const name of entries) {
      if (SKIP_DIRS.has(name)) continue;
      const p = join(dir, name);
      let st;
      try { st = statSync(p); } catch { continue; }
      if (st.isDirectory()) walk(p, depth + 1);
      else if (/\.(xml|sql)$/i.test(name)) out.push(p);
    }
  };
  walk(cwd, 0);
  // Prisma：目录整体交给 verify 侧识别 schema.prisma / migrations（V1.1）
  if (includePrisma && existsSync(join(cwd, "prisma"))) out.push(join(cwd, "prisma"));
  return out;
}
