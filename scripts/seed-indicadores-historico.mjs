// Carrega o histórico 2025–2026 do Painel de Monitoramento (planilhas da
// secretaria) em `indicadores_mensais`. Rode depois de add-indicadores.mjs.
//
// Os dados ficam em scripts/dados/indicadores-historico-2025-2026.json, fora
// do git (repositório público) — gerado a partir do HTML do painel.
//
// Idempotente: uma linha que já existe com a mesma chave (ano, mês, indicador
// e, nas ações, o nome) é deixada como está — o que alguém corrigiu à mão na
// tela de lançamento não é sobrescrito.
//
// Uso:
//   node scripts/seed-indicadores-historico.mjs            # simula
//   node scripts/seed-indicadores-historico.mjs --aplicar
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const URL_BASE = (process.env.DIRECTUS_API_URL || process.env.DIRECTUS_URL || "").replace(/\/$/, "");
const TOKEN = process.env.DIRECTUS_TOKEN || "";
if (!URL_BASE || !TOKEN) {
  console.error("❌ Defina DIRECTUS_API_URL e DIRECTUS_TOKEN.");
  process.exit(1);
}
const headers = { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" };
const aplicar = process.argv.includes("--aplicar");

const { linhas } = JSON.parse(
  readFileSync(resolve(process.cwd(), "scripts/dados/indicadores-historico-2025-2026.json"), "utf8"),
);
const chave = (l) => `${l.ano}|${l.mes}|${l.indicador}|${l.descricao ?? ""}`;

const r = await fetch(`${URL_BASE}/items/indicadores_mensais?limit=-1&fields=ano,mes,indicador,descricao`, { headers });
if (!r.ok) throw new Error(`leitura: ${r.status}`);
const existentes = new Set((await r.json()).data.map(chave));

const novas = linhas.filter((l) => !existentes.has(chave(l)));
console.log(`${linhas.length} linhas no histórico; ${linhas.length - novas.length} já existem; ${novas.length} a inserir.`);

if (!aplicar) {
  console.log("simulação — nada foi gravado. Use --aplicar.");
  process.exit(0);
}
for (let i = 0; i < novas.length; i += 100) {
  const lote = novas.slice(i, i + 100);
  const w = await fetch(`${URL_BASE}/items/indicadores_mensais`, { method: "POST", headers, body: JSON.stringify(lote) });
  if (!w.ok) throw new Error(`gravação: ${w.status} ${await w.text()}`);
}
console.log(`✅ ${novas.length} linhas gravadas.`);
