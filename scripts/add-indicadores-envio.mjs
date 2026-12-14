// Migração: configuração do envio automático dos indicadores por WhatsApp
// (dez/2026). Cria a coleção SINGLETON `indicadores_envio` — um registro só,
// com a frequência que vale para todos os administradores.
//
// Só ACRESCENTA. Idempotente.
//
// Uso: node scripts/add-indicadores-envio.mjs
// Lê DIRECTUS_API_URL e DIRECTUS_TOKEN (admin) do ambiente ou do .env.local.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

try {
  for (const line of readFileSync(resolve(process.cwd(), ".env.local"), "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/i);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/\r$/, "").replace(/^["']|["']$/g, "");
  }
} catch {
  /* sem .env.local */
}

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
const existe = async (path) => (await fetch(URL_BASE + path, { headers })).ok;

const COL = "indicadores_envio";
if (await existe(`/collections/${COL}`)) {
  console.log(`✓ ${COL} já existe`);
} else {
  await api("POST", "/collections", {
    collection: COL,
    meta: { icon: "schedule_send", singleton: true, note: "Envio automático dos indicadores por WhatsApp aos administradores." },
    schema: {},
    fields: [{ field: "id", type: "integer", schema: { is_primary_key: true, has_auto_increment: true }, meta: { hidden: true } }],
  });
  console.log(`➕ coleção ${COL} criada`);
}

const CAMPOS = [
  { field: "ativo", type: "boolean", schema: { default_value: false }, meta: { interface: "boolean" } },
  { field: "frequencia", type: "string", schema: { default_value: "mensal", max_length: 20 }, meta: { interface: "input", note: "diaria | semanal | quinzenal | mensal" } },
  { field: "hora", type: "integer", schema: { default_value: 8 }, meta: { interface: "input", note: "Hora de Brasília (0–23)" } },
  { field: "dia_semana", type: "integer", schema: { default_value: 1 }, meta: { interface: "input", note: "Semanal: 0=domingo … 6=sábado" } },
  { field: "dia_mes", type: "integer", schema: { default_value: 10 }, meta: { interface: "input", note: "Mensal: dia do mês (dá tempo de lançar o mês fechado)" } },
  { field: "ultimo_envio", type: "string", schema: { is_nullable: true, max_length: 10 }, meta: { interface: "input", readonly: true, note: "AAAA-MM-DD do último envio automático" } },
  { field: "ultimo_resultado", type: "text", schema: { is_nullable: true }, meta: { interface: "input-multiline", readonly: true } },
  { field: "date_updated", type: "timestamp", schema: { is_nullable: true }, meta: { special: ["date-updated"], hidden: true, readonly: true } },
  { field: "user_updated", type: "uuid", schema: { is_nullable: true }, meta: { special: ["user-updated"], hidden: true, readonly: true } },
];
for (const c of CAMPOS) {
  if (await existe(`/fields/${COL}/${c.field}`)) console.log(`✓ ${COL}.${c.field}`);
  else {
    await api("POST", `/fields/${COL}`, c);
    console.log(`➕ ${COL}.${c.field}`);
  }
}
if (!(await existe(`/relations/${COL}/user_updated`))) {
  await api("POST", "/relations", { collection: COL, field: "user_updated", related_collection: "directus_users" });
  console.log(`➕ relação ${COL}.user_updated`);
}
console.log("✅ concluído");
