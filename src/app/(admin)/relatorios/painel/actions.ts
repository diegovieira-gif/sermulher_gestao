"use server";

import { revalidatePath } from "next/cache";
import { createItems, deleteItems, readItems, updateItem } from "@directus/sdk";
import { carregarPainel } from "@/lib/indicadores-dados";
import { getDirectusAdmin } from "@/lib/directus";
import { assertAccess } from "@/lib/permissions";
import { INDICADORES, type Lancamento, type PainelDados } from "@/lib/indicadores-painel";

/*
 * Leitura com o token admin, depois do assertAccess("relatorios"): o painel
 * agrega dados de vários módulos (Agenda, CRAM, Ouvidoria) que a política das
 * técnicas não precisa enxergar coleção por coleção.
 */

const COLECAO = "indicadores_mensais";

type Resultado<T> = { success: true; data: T } | { success: false; error: string };

export async function getPainelIndicadores(): Promise<Resultado<PainelDados>> {
  await assertAccess("relatorios");
  try {
    return { success: true, data: await carregarPainel() };
  } catch (error) {
    console.error("[painel] falha ao montar indicadores:", error);
    return { success: false, error: "Não foi possível carregar os indicadores." };
  }
}

/* ------------------------------------------------------------------------- */
/* Lançamento mensal                                                          */
/* ------------------------------------------------------------------------- */

const CHAVES_VALIDAS = new Set(INDICADORES.map((d) => d.chave as string));

/** valores[indicador][mes 1..12] — null = sem lançamento naquele mês. */
export type GradeLancamentos = Record<string, (number | null)[]>;

export async function getLancamentosDoAno(ano: number): Promise<Resultado<GradeLancamentos>> {
  await assertAccess("relatorios");
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) return { success: false, error: "Ano inválido." };
  try {
    const linhas = (await getDirectusAdmin().request(
      readItems(COLECAO as never, {
        fields: ["mes", "indicador", "valor"],
        filter: { ano: { _eq: ano }, indicador: { _neq: "ev_acao" } },
        limit: -1,
      } as never),
    )) as { mes: number; indicador: string; valor: number }[];
    const grade: GradeLancamentos = {};
    for (const d of INDICADORES) grade[d.chave] = Array(12).fill(null);
    for (const l of linhas) {
      if (grade[l.indicador] && l.mes >= 1 && l.mes <= 12) grade[l.indicador][l.mes - 1] = l.valor;
    }
    return { success: true, data: grade };
  } catch (error) {
    console.error("[painel] falha ao ler lançamentos:", error);
    return { success: false, error: "Não foi possível carregar os lançamentos." };
  }
}

/**
 * Grava os lançamentos de UM mês. `valores[indicador]`: número = gravar;
 * null = apagar o lançamento (o mês volta a ser calculado pela Agenda, se
 * nenhum outro indicador do grupo estiver lançado).
 */
export async function salvarLancamentosDoMes(
  ano: number,
  mes: number,
  valores: Record<string, number | null>,
): Promise<Resultado<{ gravados: number; apagados: number }>> {
  await assertAccess("relatorios");
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100 || !Number.isInteger(mes) || mes < 1 || mes > 12) {
    return { success: false, error: "Mês ou ano inválido." };
  }
  for (const [k, v] of Object.entries(valores)) {
    if (!CHAVES_VALIDAS.has(k)) return { success: false, error: `Indicador desconhecido: ${k}` };
    if (v !== null && (!Number.isInteger(v) || v < 0 || v > 1_000_000)) {
      return { success: false, error: "Use números inteiros de 0 a 1.000.000." };
    }
  }

  const directus = getDirectusAdmin();
  try {
    const existentes = (await directus.request(
      readItems(COLECAO as never, {
        fields: ["id", "indicador", "valor"],
        filter: { ano: { _eq: ano }, mes: { _eq: mes }, indicador: { _in: Object.keys(valores) } },
        limit: -1,
      } as never),
    )) as { id: number; indicador: string; valor: number }[];
    const porIndicador = new Map<string, { id: number; valor: number }[]>();
    for (const e of existentes) porIndicador.set(e.indicador, [...(porIndicador.get(e.indicador) ?? []), e]);

    const novos: Lancamento[] = [];
    const apagar: number[] = [];
    let gravados = 0;
    for (const [indicador, valor] of Object.entries(valores)) {
      const atuais = porIndicador.get(indicador) ?? [];
      if (valor === null) {
        apagar.push(...atuais.map((a) => a.id));
        continue;
      }
      if (atuais.length === 0) {
        novos.push({ ano, mes, indicador, valor });
        gravados++;
      } else {
        // Uma linha por (ano, mês, indicador): atualiza a primeira e remove
        // duplicatas, se houver.
        if (atuais[0].valor !== valor) {
          await directus.request(updateItem(COLECAO as never, atuais[0].id as never, { valor } as never));
          gravados++;
        }
        apagar.push(...atuais.slice(1).map((a) => a.id));
      }
    }
    if (novos.length) await directus.request(createItems(COLECAO as never, novos as never));
    if (apagar.length) await directus.request(deleteItems(COLECAO as never, apagar as never));

    revalidatePath("/relatorios/painel");
    revalidatePath("/relatorios/lancamentos");
    return { success: true, data: { gravados, apagados: apagar.length } };
  } catch (error) {
    console.error("[painel] falha ao salvar lançamentos:", error);
    return { success: false, error: "Não foi possível salvar os lançamentos." };
  }
}
