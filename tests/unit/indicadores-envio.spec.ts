import { test, expect } from "@playwright/test";
import { envioDevido, mesFechado, resumoDoMes, textoDoResumo, variacao, type ConfigEnvio } from "../../src/lib/indicadores-envio";
import { montarPainel } from "../../src/lib/indicadores-painel";

const base: ConfigEnvio = { ativo: true, frequencia: "diaria", hora: 8, dia_semana: 1, dia_mes: 10, ultimo_envio: null };

test.describe("envioDevido", () => {
  test("desligado, já enviado hoje e antes da hora não enviam", () => {
    expect(envioDevido({ ...base, ativo: false }, { data: "2026-12-14", hora: 9 }).devido).toBe(false);
    expect(envioDevido({ ...base, ultimo_envio: "2026-12-14" }, { data: "2026-12-14", hora: 9 }).devido).toBe(false);
    expect(envioDevido(base, { data: "2026-12-14", hora: 7 }).devido).toBe(false);
  });
  test("diária sai na hora marcada ou depois (agendador atrasado)", () => {
    expect(envioDevido(base, { data: "2026-12-14", hora: 8 }).devido).toBe(true);
    expect(envioDevido({ ...base, ultimo_envio: "2026-12-13" }, { data: "2026-12-14", hora: 11 }).devido).toBe(true);
  });
  test("semanal só no dia da semana (14/12/2026 é segunda)", () => {
    expect(envioDevido({ ...base, frequencia: "semanal" }, { data: "2026-12-14", hora: 8 }).devido).toBe(true);
    expect(envioDevido({ ...base, frequencia: "semanal" }, { data: "2026-12-15", hora: 8 }).devido).toBe(false);
  });
  test("quinzenal nos dias 1 e 16; mensal no dia escolhido", () => {
    const q = { ...base, frequencia: "quinzenal" as const };
    expect(envioDevido(q, { data: "2026-12-16", hora: 9 }).devido).toBe(true);
    expect(envioDevido(q, { data: "2026-12-01", hora: 9 }).devido).toBe(true);
    expect(envioDevido(q, { data: "2026-12-15", hora: 9 }).devido).toBe(false);
    const m = { ...base, frequencia: "mensal" as const };
    expect(envioDevido(m, { data: "2026-12-10", hora: 9 }).devido).toBe(true);
    expect(envioDevido(m, { data: "2026-12-11", hora: 9 }).devido).toBe(false);
  });
});

test("mês fechado vira o ano em janeiro", () => {
  expect(mesFechado("2026-12-14")).toEqual({ ano: 2026, mes: 11 });
  expect(mesFechado("2027-01-05")).toEqual({ ano: 2026, mes: 12 });
});

test("variação com e sem base", () => {
  expect(variacao(110, 100, "outubro")).toBe(" (▲ 10% sobre outubro)");
  expect(variacao(90, 100, "outubro")).toBe(" (▼ 10% sobre outubro)");
  expect(variacao(5, 0, "outubro")).toBe("");
});

test("resumo e texto do mês usam as contas do painel", () => {
  const p = montarPainel(
    [
      { ano: 2026, mes: 10, indicador: "mul", valor: 100 },
      { ano: 2026, mes: 10, indicador: "psi", valor: 60 },
      { ano: 2026, mes: 10, indicador: "soc", valor: 40 },
      { ano: 2026, mes: 10, indicador: "jur", valor: 20 },
      { ano: 2026, mes: 10, indicador: "oi", valor: 30 },
      { ano: 2026, mes: 10, indicador: "od", valor: 5 },
      { ano: 2026, mes: 10, indicador: "ev", valor: 500 },
      { ano: 2026, mes: 10, indicador: "ev_acao", valor: 400, descricao: "Forrocaju" },
      { ano: 2026, mes: 9, indicador: "mul", valor: 80 },
      { ano: 2026, mes: 9, indicador: "ev", valor: 200 },
    ],
    [],
  );
  const r = resumoDoMes(p, 2026, 10);
  expect(r.pessoas).toBe(100 + 35 + 500);
  expect(r.ouvidoria).toBe(35);
  expect(r.acoes).toEqual([{ nome: "Forrocaju", publico: 400 }]);
  const t = textoDoResumo(r, resumoDoMes(p, 2026, 9), "https://x/relatorios/painel");
  expect(t).toContain("*Indicadores SERMULHER — outubro/2026*");
  expect(t).toContain("Mulheres atendidas: 100 (▲ 25% sobre setembro)");
  expect(t).toContain("Procedimentos por mulher: 1,20");
  expect(t).toContain("Informação 30 · Denúncia 5");
  expect(t).toContain("Forrocaju (400)");
  expect(t.endsWith("https://x/relatorios/painel")).toBe(true);
});

test("mês sem números avisa em vez de mandar zeros", () => {
  const r = resumoDoMes(montarPainel([], []), 2026, 11);
  expect(r.vazio).toBe(true);
  expect(textoDoResumo(r, null, "L")).toContain("Ainda não há números lançados");
});
