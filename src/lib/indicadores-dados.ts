import "server-only";
import { aggregate, readItems } from "@directus/sdk";
import { getDirectusAdmin } from "@/lib/directus";
import { montarPainel, type EventoAgenda, type Lancamento, type PainelDados } from "@/lib/indicadores-painel";

/*
 * Leitura dos dados do Painel de Indicadores com o token admin. Quem chama é
 * responsável pela autorização: a página (assertAccess("relatorios")) ou o
 * envio automático (rota protegida pelo segredo do agendador).
 */

const COLECAO = "indicadores_mensais";
const DESDE = "2025-01-01";

export async function carregarPainel(): Promise<PainelDados> {
  const directus = getDirectusAdmin();
  const [lancamentos, eventos, vinculos] = await Promise.all([
    directus.request(
      readItems(COLECAO as never, {
        fields: ["ano", "mes", "indicador", "valor", "descricao"],
        limit: -1,
      } as never),
    ) as Promise<Lancamento[]>,
    directus.request(
      readItems("eventos_campanhas" as never, {
        fields: ["id", "nome", "data_inicio", "local", "publico", "tipo_id.nome"],
        filter: { data_inicio: { _gte: DESDE } },
        limit: -1,
      } as never),
    ) as Promise<
      {
        id: number;
        nome: string;
        data_inicio: string | null;
        local: string | null;
        publico: number | null;
        tipo_id: { nome?: string } | null;
      }[]
    >,
    directus.request(
      aggregate("participacoes_evento" as never, {
        aggregate: { count: "*" },
        groupBy: ["evento"],
        // Sem isto o Directus devolve só os 100 primeiros grupos.
        query: { limit: -1 },
      } as never),
    ) as Promise<{ evento: number | null; count: number | string }[]>,
  ]);

  const porEvento = new Map<number, number>();
  for (const v of vinculos) if (v.evento != null) porEvento.set(Number(v.evento), Number(v.count) || 0);

  const agenda: EventoAgenda[] = eventos.map((e) => ({
    nome: e.nome,
    data_inicio: e.data_inicio,
    tipoNome: e.tipo_id?.nome ?? null,
    local: e.local,
    publico: e.publico,
    vinculadas: porEvento.get(e.id) ?? 0,
  }));

  return montarPainel(lancamentos, agenda);
}
