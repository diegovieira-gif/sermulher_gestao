import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";
import { AULAS_POR_TELA, aulasDaTela } from "../../src/lib/aulas-por-tela";

const roteiros = new Map(
  readdirSync("docs/aulas")
    .filter((f) => /^\d+\.\d+-.*\.json$/.test(f))
    .map((f) => JSON.parse(readFileSync(`docs/aulas/${f}`, "utf8")) as { id: string; titulo: string })
    .map((r) => [r.id, r.titulo]),
);

test("cada aula ligada a uma tela existe nos roteiros, com o mesmo título", () => {
  for (const [tela, aulas] of Object.entries(AULAS_POR_TELA)) {
    for (const a of aulas) {
      expect(roteiros.get(a.codigo), `${tela} → ${a.codigo}`).toBe(a.titulo);
    }
  }
});

test("vale o prefixo mais longo do endereço", () => {
  expect(aulasDaTela("/escola/matriculas").map((a) => a.codigo)).toEqual(["5.2"]);
  expect(aulasDaTela("/escola/turmas/12").map((a) => a.codigo)).toEqual(["5.1", "5.2", "5.3", "5.4"]);
  expect(aulasDaTela("/relatorios/painel").map((a) => a.codigo)).toEqual(["8.7", "8.8", "8.9"]);
  expect(aulasDaTela("/relatorios/envio").map((a) => a.codigo)).toEqual(["8.9"]);
  expect(aulasDaTela("/eventosx")).toEqual([]);
  expect(aulasDaTela("/curso-sigma")).toEqual([]);
});
