import { test, expect } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import {
  anoMes,
  destinoDoTipo,
  montarPainel,
  type EventoAgenda,
  type Lancamento,
} from "../../src/lib/indicadores-painel";

const ev = (p: Partial<EventoAgenda>): EventoAgenda => ({
  nome: "Ação",
  data_inicio: "2026-12-05T09:00",
  tipoNome: "Campanha",
  local: null,
  publico: null,
  vinculadas: 0,
  ...p,
});
const soma = (a: number[]) => a.reduce((x, y) => x + y, 0);

test.describe("destinoDoTipo", () => {
  test("cada tipo da Agenda cai no indicador certo", () => {
    expect(destinoDoTipo("Palestra")?.participantes).toBe("pal");
    expect(destinoDoTipo("Tamo Junto")?.participantes).toBe("tj");
    expect(destinoDoTipo("Oficina")?.participantes).toBe("cur");
    expect(destinoDoTipo("Capacitação ")?.participantes).toBe("cur");
    expect(destinoDoTipo("Roda Terapêutica")?.participantes).toBe("ri");
    expect(destinoDoTipo("Fibromialgia")?.participantes).toBe("ri");
    expect(destinoDoTipo("Escuta Ativa")?.participantes).toBe("esc");
    expect(destinoDoTipo("Ação Outubro Rosa ")?.participantes).toBe("ev");
    expect(destinoDoTipo("Campanha de Vacinação ")?.ranking).toBe(true);
    expect(destinoDoTipo("Palestra em Escola")?.participantes).toBe("esp");
  });

  test("reuniões, visitas e registros ficam de fora", () => {
    for (const t of ["Reunião ", "Visita Técnica", "Atendimento Individual ", "Registro", null]) {
      expect(destinoDoTipo(t)).toBeNull();
    }
  });
});

test("anoMes lê a hora de parede e recusa datas quebradas", () => {
  expect(anoMes("2026-03-31T23:30")).toEqual({ ano: 2026, mes: 3 });
  expect(anoMes("0226-01-01")).toBeNull();
  expect(anoMes(null)).toBeNull();
});

test.describe("montarPainel", () => {
  test("Agenda: público informado vale; vazio conta as vinculadas", () => {
    const p = montarPainel([], [
      ev({ nome: "Forrocaju", publico: 300 }),
      ev({ nome: "Feira", publico: null, vinculadas: 12 }),
      ev({ tipoNome: "Palestra", publico: 40 }),
    ]);
    expect(p.series.ev[2026][11]).toBe(312);
    expect(p.series.evn[2026][11]).toBe(2);
    expect(p.series.pal[2026][11]).toBe(40);
    expect(p.series.pn[2026][11]).toBe(1);
    expect(p.acoes).toEqual([
      { ano: 2026, mes: 12, nome: "Forrocaju", publico: 300 },
      { ano: 2026, mes: 12, nome: "Feira", publico: 12 },
    ]);
  });

  test("mês com lançamento do grupo ignora a Agenda daquele grupo (sem contar duas vezes)", () => {
    const lanc: Lancamento[] = [{ ano: 2026, mes: 12, indicador: "pal", valor: 50 }];
    const p = montarPainel(lanc, [
      ev({ tipoNome: "Palestra", publico: 40 }),
      ev({ nome: "Forrocaju", publico: 300 }),
    ]);
    expect(p.series.pal[2026][11]).toBe(50);
    // Mesmo grupo (prevenção) fechado: eventos não lançados contam zero.
    expect(p.series.ev[2026][11]).toBe(0);
    expect(p.acoes).toEqual([]);
  });

  test("lançamento de outro grupo não fecha a Prevenção", () => {
    const p = montarPainel(
      [{ ano: 2026, mes: 12, indicador: "psi", valor: 70 }],
      [ev({ nome: "Forrocaju", publico: 300 })],
    );
    expect(p.series.psi[2026][11]).toBe(70);
    expect(p.series.ev[2026][11]).toBe(300);
  });

  test("busca ativa conta eventos, não pessoas; escolas contam locais distintos", () => {
    const p = montarPainel([], [
      ev({ tipoNome: "Busca Ativa", publico: 5 }),
      ev({ tipoNome: "Busca Ativa", vinculadas: 3 }),
      ev({ tipoNome: "Palestra em Escola", local: "EMEF A", publico: 100 }),
      ev({ tipoNome: "Palestra em Escola", local: "EMEF A", publico: 80 }),
      ev({ tipoNome: "Palestra em Escola", local: "EMEF B", publico: 60 }),
    ]);
    expect(p.series.bus[2026][11]).toBe(2);
    expect(p.series.esp[2026][11]).toBe(240);
    expect(p.series.esl[2026][11]).toBe(3);
    expect(p.series.esn[2026][11]).toBe(2);
  });

  test("chave desconhecida e anos antigos não viram série", () => {
    const p = montarPainel(
      [
        { ano: 2026, mes: 1, indicador: "inventado", valor: 9 },
        { ano: 2022, mes: 1, indicador: "psi", valor: 9 },
      ],
      [ev({ data_inicio: "2022-05-01T10:00", publico: 100 })],
    );
    expect(p.series.inventado).toBeUndefined();
    expect(p.anos).not.toContain(2022);
  });

  // O arquivo fica em scripts/dados/ (fora do git, repositório público).
  const HISTORICO = "scripts/dados/indicadores-historico-2025-2026.json";
  test("o histórico carregado reproduz os totais conferidos do painel HTML", () => {
    test.skip(!existsSync(HISTORICO), "histórico local ausente");
    const { linhas } = JSON.parse(
      readFileSync(HISTORICO, "utf8"),
    ) as { linhas: Lancamento[] };
    const p = montarPainel(linhas, []);
    expect(soma(p.series.mul[2026])).toBe(1068);
    expect(soma(p.series.psi[2026])).toBe(701);
    expect(soma(p.series.soc[2026])).toBe(337);
    expect(soma(p.series.jur[2026])).toBe(360);
    expect(soma(p.series.bus[2026])).toBe(213);
    const ouv = ["oi", "os", "od", "orc", "oe", "osg"].reduce((a, k) => a + soma(p.series[k][2026]), 0);
    expect(ouv).toBe(599);
    expect(soma(p.series.esp[2026])).toBe(2417);
    expect(soma(p.series.tj[2026])).toBe(1370);
    expect(soma(p.series.ev[2026])).toBe(10321);
    const forro = p.acoes.filter((a) => a.nome === "Forrocaju").reduce((a, x) => a + x.publico, 0);
    expect(forro).toBe(3947); // 15 edições de junho no HTML
  });
});
