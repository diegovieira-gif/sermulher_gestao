import { test, expect } from "@playwright/test";
import { idDeArquivoValido } from "../../src/lib/arquivo-seguro";
import {
  formatarCelula,
  montarCsv,
  neutralizarFormula,
} from "../../src/app/(admin)/mulheres/beneficiarias/exportacao";

/**
 * Correções da auditoria de dezembro/2026 (AUDITORIA-3: SEG-05 e SEG-08).
 */

test.describe("idDeArquivoValido (SEG-05)", () => {
  test("aceita UUID de arquivo do Directus", () => {
    expect(idDeArquivoValido("3f2b8c1e-9a4d-4e7b-8c21-5d6e7f8a9b0c")).toBe(true);
    expect(idDeArquivoValido("3F2B8C1E-9A4D-4E7B-8C21-5D6E7F8A9B0C")).toBe(true);
  });

  test("recusa tentativa de sair de /assets (path traversal)", () => {
    expect(idDeArquivoValido("../items/beneficiarias?limit=-1")).toBe(false);
    expect(idDeArquivoValido("..%2Fitems%2Fbeneficiarias")).toBe(false);
    expect(idDeArquivoValido("3f2b8c1e-9a4d-4e7b-8c21-5d6e7f8a9b0c/../../users")).toBe(false);
  });

  test("recusa vazio, id numérico e lixo", () => {
    expect(idDeArquivoValido("")).toBe(false);
    expect(idDeArquivoValido("123")).toBe(false);
    expect(idDeArquivoValido("não-é-uuid")).toBe(false);
  });
});

test.describe("neutralizarFormula (SEG-08)", () => {
  test("texto que o Excel leria como fórmula ganha apóstrofo", () => {
    expect(neutralizarFormula('=HYPERLINK("http://x","clique")')).toBe(
      `'=HYPERLINK("http://x","clique")`,
    );
    expect(neutralizarFormula("@SUM(A1)")).toBe("'@SUM(A1)");
    expect(neutralizarFormula("+cmd|' /C calc'!A0")).toBe("'+cmd|' /C calc'!A0");
    expect(neutralizarFormula("-2+3+cmd")).toBe("'-2+3+cmd");
    expect(neutralizarFormula("\tcmd")).toBe("'\tcmd");
  });

  test("texto comum e números puros ficam intactos", () => {
    expect(neutralizarFormula("Maria da Silva")).toBe("Maria da Silva");
    expect(neutralizarFormula("79999998888")).toBe("79999998888");
    expect(neutralizarFormula("-5")).toBe("-5");
    expect(neutralizarFormula("+3,2")).toBe("+3,2");
    expect(neutralizarFormula("")).toBe("");
  });

  test("formatarCelula aplica a regra em texto e em listas, não em números", () => {
    expect(formatarCelula("=1+1")).toBe("'=1+1");
    expect(formatarCelula(["ok", "=1+1"])).toBe("ok; =1+1");
    expect(formatarCelula(["=1+1", "ok"])).toBe("'=1+1; ok");
    expect(formatarCelula(-5)).toBe("-5");
    expect(formatarCelula(null)).toBe("");
    expect(formatarCelula(true)).toBe("true");
  });

  test("o CSV montado não deixa fórmula no início de célula", () => {
    const csv = montarCsv(
      [{ nome: '=HYPERLINK("http://x")', cpf: "12345678901" }],
      [
        { cabecalho: "Nome", caminho: "nome" },
        { cabecalho: "CPF", caminho: "cpf" },
      ],
    );
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain('"12345678901"');
  });
});
