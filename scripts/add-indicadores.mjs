// Migração: base do Painel de Indicadores (dez/2026).
//
// 1. `eventos_campanhas.publico` — quantas pessoas participaram do evento.
//    A Agenda já registra palestras, Tamo Junto, rodas etc., mas sem o número
//    de pessoas não havia como somar o alcance. Opcional: vazio = conta quem
//    está vinculado em participacoes_evento.
//
// 2. `indicadores_mensais` — totais lançados à mão para o que não tem registro
//    um a um no SIGMA (atendimentos do CRAM, Ouvidoria) e o histórico vindo das
//    planilhas. Uma linha por (ano, mês, indicador); `descricao` só é usada nas
//    linhas de ação ("ev_acao"), que guardam o nome da ação para o ranking.
//
// Só ACRESCENTA: nada existente é alterado. Idempotente.
//
// Uso:
//   node scripts/add-indicadores.mjs
// Lê DIRECTUS_API_URL e DIRECTUS_TOKEN (admin) do ambiente ou do .env.local.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

function loadEnvLocal() {
  try {
    const txt = readFileSync(resolve(process.cwd(), ".env.local"), "utf8");
    for (const line of txt.split("\n")) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
      if (m && !process.env[m[1]]) {
        process.env[m[1]] = m[2].replace(/\r$/, "").replace(/^["']|["']$/g, "");
      }
    }
  } catch {
    /* sem .env.local: usa apenas process.env */
  }
}
loadEnvLocal();

const URL_BASE = (process.env.DIRECTUS_API_URL || process.env.DIRECTUS_URL || "").replace(/\/$/, "");
const TOKEN = process.env.DIRECTUS_TOKEN || "";
if (!URL_BASE || !TOKEN) {
  console.error("❌ Defina DIRECTUS_API_URL e DIRECTUS_TOKEN.");
  process.exit(1);
}
const headers = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };

async function api(method, path, body) {
  const r = await fetch(URL_BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw new Error(`${method} ${path} → ${r.status} ${await r.text()}`);
  return r.status === 204 ? null : (await r.json()).data;
}
async function existe(path) {
  const r = await fetch(URL_BASE + path, { headers });
  return r.ok;
}

// --- 1. eventos_campanhas.publico ------------------------------------------
if (await existe("/fields/eventos_campanhas/publico")) {
  console.log("✓ eventos_campanhas.publico já existe");
} else {
  await api("POST", "/fields/eventos_campanhas", {
    field: "publico",
    type: "integer",
    schema: { is_nullable: true },
    meta: {
      interface: "input",
      note: "Quantas pessoas participaram. Vazio = conta as participantes vinculadas.",
      options: { min: 0 },
    },
  });
  console.log("➕ eventos_campanhas.publico criado");
}

// --- 2. indicadores_mensais -------------------------------------------------
const COL = "indicadores_mensais";
if (await existe(`/collections/${COL}`)) {
  console.log(`✓ ${COL} já existe`);
} else {
  await api("POST", "/collections", {
    collection: COL,
    meta: {
      icon: "query_stats",
      note: "Totais mensais lançados para o Painel de Indicadores (CRAM, Ouvidoria, histórico).",
      sort_field: null,
    },
    schema: {},
    fields: [
      { field: "id", type: "integer", schema: { is_primary_key: true, has_auto_increment: true }, meta: { hidden: true } },
    ],
  });
  console.log(`➕ coleção ${COL} criada`);
}

const CAMPOS = [
  { field: "ano", type: "integer", schema: { is_nullable: false }, meta: { interface: "input", required: true } },
  { field: "mes", type: "integer", schema: { is_nullable: false }, meta: { interface: "input", required: true, note: "1 a 12" } },
  { field: "indicador", type: "string", schema: { is_nullable: false, max_length: 40 }, meta: { interface: "input", required: true } },
  { field: "valor", type: "integer", schema: { is_nullable: false, default_value: 0 }, meta: { interface: "input" } },
  { field: "descricao", type: "string", schema: { is_nullable: true, max_length: 160 }, meta: { interface: "input", note: "Nome da ação (só nas linhas ev_acao)" } },
  { field: "date_updated", type: "timestamp", schema: { is_nullable: true }, meta: { special: ["date-updated"], interface: "datetime", readonly: true, hidden: true } },
  { field: "user_updated", type: "uuid", schema: { is_nullable: true }, meta: { special: ["user-updated"], interface: "select-dropdown-m2o", readonly: true, hidden: true } },
];
for (const c of CAMPOS) {
  if (await existe(`/fields/${COL}/${c.field}`)) {
    console.log(`✓ ${COL}.${c.field} já existe`);
  } else {
    await api("POST", `/fields/${COL}`, c);
    console.log(`➕ ${COL}.${c.field}`);
  }
}
if (!(await existe(`/relations/${COL}/user_updated`))) {
  await api("POST", "/relations", { collection: COL, field: "user_updated", related_collection: "directus_users" });
  console.log(`➕ relação ${COL}.user_updated → directus_users`);
}

console.log("✅ concluído");
