// qgate SQL 自动验证 —— 解析 SQL 来源 → 剥动态占位 → EXPLAIN → 错误喂回
// 行为规格：specs/REUSE-SPECS.md §2（源自内部工具 141 行实现的生产验证闭环）
//
// 数据边界：全本地。连接串只来自 ~/.qgate/config.json 或 env，绝不内置任何凭据。
// 驱动优先级：sqlite（node:sqlite，Node>=22.5 内置）→ mysql（可选依赖 mysql2）→ pg（可选依赖 pg）。
// Oracle 不进公开产品（驱动接口预留）。

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const CONFIG_PATH = join(homedir(), ".qgate", "config.json");

function loadDbConfig() {
  try {
    let text = readFileSync(CONFIG_PATH, "utf8");
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1); // 剥 BOM（Win 编辑器/管道常见）
    return JSON.parse(text).db || {};
  } catch { return {}; }
}

/** 从 Mapper XML / .sql 文本提取 SQL 语句（含动态标签剥离） */
export function extractSql(text, source = "xml") {
  let t = text;
  if (source === "xml") {
    // 1) 标签配平校验（<if>/<where>/<foreach> 常见不配平直接报错）
    const tags = t.match(/<(if|where|foreach|set|trim|choose|when|otherwise)\b/g) || [];
    const closes = t.match(/<\/(if|where|foreach|set|trim|choose|when|otherwise)>/g) || [];
    if (tags.length !== closes.length) {
      throw new Error(`动态标签不配平：开 ${tags.length} 个 / 闭 ${closes.length} 个`);
    }
    // 2) 取 select/insert/update/delete 语句体
    const stmts = [];
    const re = /<(select|insert|update|delete)\b[^>]*>([\s\S]*?)<\/\1>/g;
    let m;
    while ((m = re.exec(t)) !== null) stmts.push(m[2]);
    t = stmts.join(";\n");
    if (!t.trim()) return [];
  }
  // 3) 剥动态标签壳（保留内容）：MyBatis 动态 SQL 在真实执行时才拼条件，验证时给"最坏形态"
  t = t.replace(/<\/?(if|where|foreach|set|trim|choose|when|otherwise)\b[^>]*>/gi, " ")
       .replace(/\b(AND|OR)\s+(?=(AND|OR)\b|\s*(;|$))/gi, " ")   // 悬空连接词
       .replace(/#\{[^}]*\}/g, "NULL")                            //  #{...} → NULL
       .replace(/\$\{[^}]*\}/g, "NULL");                          //  ${...} → NULL（验证形态）
  // 4) 按分号切分，清理空段；增删改语句（insert/update/delete）也要验证——当前提取正则只含语句体，
  //    按 SELECT/WITH 前缀过滤会把 UPDATE/INSERT/DELETE 漏掉。改为按动词白名单过滤。
  return t.split(";").map((s) => s.trim().replace(/\s+/g, " ")).filter((s) => {
    return /^(select|with|explain|insert|update|delete|replace)\b/i.test(s);
  });
}

/** EXPLAIN 各驱动方言 */
async function explain(sql, dbConfig) {
  const kind = dbConfig.kind || detectKind(dbConfig);
  if (kind === "sqlite") {
    // node:sqlite 在 Node>=22.5 可用；旧版本给出明确指引
    let DatabaseSync;
    try { ({ DatabaseSync } = await import("node:sqlite")); }
    catch { throw new Error("SQLite 验证需要 Node >= 22.5（node:sqlite 内置），或降级到 18 并 npm i better-sqlite3 后重试"); }
    // 免费层 SQLite 定位「语法级验证」：:memory:/本地文件里通常没有用户的真实表，
    // 故 no such table/column 属合法引用（真实 schema 校验交给 MySQL/PG），仅 syntax error 判失败喂回 AI。
    let db;
    try {
      db = dbConfig.path && existsSync(dbConfig.path) ? new DatabaseSync(dbConfig.path) : new DatabaseSync(":memory:");
    } catch { db = new DatabaseSync(":memory:"); }
    try {
      db.exec("EXPLAIN " + sql);
      return { ok: true, kind };
    } catch (e) {
      const msg = String(e.message || e);
      if (/syntax error/i.test(msg)) throw e;               // 语法错误 → 喂回 AI 自修
      return { ok: true, kind, schemaChecked: false };       // 表/列引用：SQLite 无 schema，不误判
    } finally { db.close(); }
  }
  if (kind === "mysql") {
    let mysql;
    try { mysql = (await import("mysql2/promise")).default; }
    catch { throw new Error("MySQL 验证需要可选依赖：npm i mysql2"); }
    const conn = await mysql.createConnection({ host: dbConfig.host, port: dbConfig.port || 3306, user: dbConfig.user, password: dbConfig.password, database: dbConfig.database });
    try { await conn.query("EXPLAIN " + sql); return { ok: true, kind }; }
    finally { await conn.end(); }
  }
  if (kind === "pg") {
    let pg;
    try { pg = (await import("pg")).default; }
    catch { throw new Error("PG 验证需要可选依赖：npm i pg"); }
    const client = new pg.Client({ connectionString: dbConfig.connectionString });
    try { await client.connect(); await client.query("EXPLAIN " + sql); return { ok: true, kind }; }
    finally { await client.end(); }
  }
  throw new Error("未识别的 db.kind（支持 sqlite/mysql/pg），请在 ~/.qgate/config.json 配置");
}

function detectKind(cfg) {
  if (cfg.path && cfg.path.endsWith(".db")) return "sqlite";
  if (cfg.host) return "mysql";
  if (cfg.connectionString?.startsWith("postgres")) return "pg";
  return null;
}

/** 入口：验证文件（Mapper XML / .sql / migration）——返回逐条结果供 AI 自修 */
export async function verifyFile(filePath, { dbConfig } = {}) {
  if (!existsSync(filePath)) throw new Error(`文件不存在: ${filePath}`);
  const text = readFileSync(filePath, "utf8");
  const source = filePath.endsWith(".xml") ? "xml" : "sql";
  const sqls = extractSql(text, source);
  if (!sqls.length) return { file: filePath, checked: 0, results: [], note: "未提取到 SQL 语句" };
  const cfg = dbConfig || loadDbConfig();
  if (!cfg.kind && !cfg.path && !cfg.host && !cfg.connectionString) {
    return { file: filePath, checked: 0, results: [], note: "未配置数据库（~/.qgate/config.json 的 db 段），跳过 EXPLAIN——仅完成语法提取" };
  }
  const results = [];
  for (let i = 0; i < sqls.length; i++) {
    try {
      await explain(sqls[i], cfg);
      results.push({ index: i, ok: true, sql: sqls[i].slice(0, 200) });
    } catch (e) {
      // 错误详情直接返回——这是"喂回 AI 自修"的通道
      results.push({ index: i, ok: false, sql: sqls[i].slice(0, 200), error: String(e.message || e) });
    }
  }
  return { file: filePath, checked: sqls.length, failed: results.filter((r) => !r.ok).length, results };
}

// CLI 直跑：qgate verify <file...>
if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, "/")}`) {
  const files = process.argv.slice(2);
  if (!files.length) { console.error("usage: node src/core/verify-sql.mjs <file.xml|file.sql>..."); process.exit(2); }
  for (const f of files) {
    const r = await verifyFile(f);
    console.log(JSON.stringify(r, null, 2));
    if (r.failed > 0) process.exitCode = 1;
  }
}
