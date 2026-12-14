/**
 * Painel de Indicadores — regras de cálculo (sem acesso a banco, testável).
 *
 * Duas fontes por mês e indicador:
 *   1. `indicadores_mensais` — totais lançados à mão (CRAM, Ouvidoria) e o
 *      histórico das planilhas 2025–2026;
 *   2. a Agenda (`eventos_campanhas`) — cada evento soma o seu `publico` (ou,
 *      vazio, as participantes vinculadas) no indicador do seu tipo.
 *
 * Regra de junção, por GRUPO e mês: se o mês tem algum lançamento do grupo
 * (CRAM, Ouvidoria ou Prevenção), o grupo inteiro daquele mês vem dos
 * lançamentos — o que não foi lançado conta zero. Sem lançamento do grupo no
 * mês, vale a Agenda. Assim:
 *   - o histórico das planilhas não é somado de novo com os mesmos eventos
 *     que também estão na Agenda (nem misturado mês a mês);
 *   - uma correção manual sempre prevalece;
 *   - meses novos, sem lançamento, se calculam sozinhos pela Agenda.
 */

export type ChaveIndicador =
  // Atendimento especializado (CRAM) — só por lançamento
  | "mul" | "psi" | "soc" | "jur" | "bus" | "rc" | "rcp"
  // Ouvidoria — só por lançamento
  | "oi" | "os" | "od" | "orc" | "oe" | "osg"
  // Prevenção e ações — lançamento ou Agenda
  | "esp" | "esn" | "esl" | "pal" | "pn" | "tj" | "tjn" | "cur" | "cun"
  | "ri" | "rin" | "esc" | "ev" | "evn";

export interface DefIndicador {
  chave: ChaveIndicador;
  nome: string;
  grupo: "cram" | "ouvidoria" | "prevencao";
  /** Ajuda curta na tela de lançamento. */
  dica?: string;
}

export const INDICADORES: DefIndicador[] = [
  { chave: "mul", nome: "Mulheres atendidas", grupo: "cram" },
  { chave: "psi", nome: "Atendimentos psicológicos", grupo: "cram" },
  { chave: "soc", nome: "Atendimentos sociais", grupo: "cram" },
  { chave: "jur", nome: "Atendimentos jurídicos", grupo: "cram" },
  { chave: "bus", nome: "Buscas ativas", grupo: "cram" },
  { chave: "rc", nome: "Rodas realizadas", grupo: "cram" },
  { chave: "rcp", nome: "Participantes em rodas", grupo: "cram" },
  { chave: "oi", nome: "Informação", grupo: "ouvidoria" },
  { chave: "os", nome: "Solicitação", grupo: "ouvidoria" },
  { chave: "od", nome: "Denúncia", grupo: "ouvidoria" },
  { chave: "orc", nome: "Reclamação", grupo: "ouvidoria" },
  { chave: "oe", nome: "Elogio", grupo: "ouvidoria" },
  { chave: "osg", nome: "Sugestão", grupo: "ouvidoria" },
  { chave: "esp", nome: "Escolas — participantes", grupo: "prevencao" },
  { chave: "esn", nome: "Escolas atendidas", grupo: "prevencao" },
  { chave: "esl", nome: "Palestras nas escolas", grupo: "prevencao" },
  { chave: "pal", nome: "Palestras institucionais — participantes", grupo: "prevencao" },
  { chave: "pn", nome: "Palestras institucionais — quantidade", grupo: "prevencao" },
  { chave: "tj", nome: "Tamo Junto — participantes", grupo: "prevencao" },
  { chave: "tjn", nome: "Tamo Junto — edições", grupo: "prevencao" },
  { chave: "cur", nome: "Cursos e oficinas — participantes", grupo: "prevencao" },
  { chave: "cun", nome: "Cursos e oficinas — quantidade", grupo: "prevencao" },
  { chave: "ri", nome: "Rodas — participantes", grupo: "prevencao" },
  { chave: "rin", nome: "Rodas — quantidade", grupo: "prevencao" },
  { chave: "esc", nome: "Escutas", grupo: "prevencao" },
  { chave: "ev", nome: "Ações e eventos — participantes", grupo: "prevencao" },
  { chave: "evn", nome: "Ações e eventos — quantidade", grupo: "prevencao" },
];

export const CHAVES_OUVIDORIA: ChaveIndicador[] = ["oi", "os", "od", "orc", "oe", "osg"];

/** Linha de `indicadores_mensais`. */
export interface Lancamento {
  ano: number;
  mes: number; // 1..12
  indicador: string;
  valor: number;
  descricao?: string | null;
}

/** Evento da Agenda já resolvido (tipo pelo nome, participantes contadas). */
export interface EventoAgenda {
  nome: string;
  /** "AAAA-MM-DDTHH:mm" (hora de parede) */
  data_inicio: string | null;
  tipoNome: string | null;
  local?: string | null;
  publico: number | null;
  /** Participantes vinculadas em participacoes_evento. */
  vinculadas: number;
}

export interface AcaoRanking {
  ano: number;
  mes: number;
  nome: string;
  publico: number;
}

export interface PainelDados {
  anos: number[];
  /** indicador → ano → 12 valores (jan..dez) */
  series: Record<string, Record<number, number[]>>;
  acoes: AcaoRanking[];
}

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

type Destino = { participantes: ChaveIndicador; quantidade?: ChaveIndicador; ranking?: boolean };

/**
 * Para qual indicador vai cada tipo de evento (pelo NOME do tipo, para não
 * depender de id). Tipos fora daqui — Reunião, Visita Técnica, Atendimento
 * Individual, Registro — não entram no painel.
 */
export function destinoDoTipo(tipoNome: string | null | undefined): Destino | null {
  if (!tipoNome) return null;
  const t = semAcento(tipoNome);
  if (t.includes("escola")) return { participantes: "esp", quantidade: "esl" };
  if (t.includes("palestra")) return { participantes: "pal", quantidade: "pn" };
  if (t.includes("tamo junto")) return { participantes: "tj", quantidade: "tjn" };
  if (t.includes("curso") || t.includes("oficina") || t.includes("capacita"))
    return { participantes: "cur", quantidade: "cun" };
  if (t.includes("escuta")) return { participantes: "esc" };
  if (t.includes("busca ativa")) return { participantes: "bus" };
  if (t.includes("roda") || t.includes("fibromialgia") || t.includes("grupo reflexivo"))
    return { participantes: "ri", quantidade: "rin" };
  if (
    ["campanha", "mutirao", "exposicao", "evento", "acao"].some((p) => t.includes(p))
  )
    return { participantes: "ev", quantidade: "evn", ranking: true };
  return null;
}

/** Ano e mês (1..12) de "AAAA-MM-DD…"; null se a data não serve. */
export function anoMes(data: string | null | undefined): { ano: number; mes: number } | null {
  const m = /^(\d{4})-(\d{2})/.exec(data ?? "");
  if (!m) return null;
  const ano = Number(m[1]);
  const mes = Number(m[2]);
  if (ano < 2000 || mes < 1 || mes > 12) return null;
  return { ano, mes };
}

const doze = () => Array<number>(12).fill(0);

export function montarPainel(
  lancamentos: Lancamento[],
  eventos: EventoAgenda[],
  anoMinimo = 2025,
): PainelDados {
  const anos = new Set<number>();
  const lancado = new Map<string, number>(); // "ind|ano|mes" → valor
  const grupoDe = new Map(INDICADORES.map((d) => [d.chave as string, d.grupo]));
  const grupoFechado = new Set<string>(); // "grupo|ano|mes" com lançamento
  const acoesLancadas = new Map<string, AcaoRanking[]>(); // "ano|mes" → ações
  for (const l of lancamentos) {
    if (l.ano < anoMinimo || l.mes < 1 || l.mes > 12) continue;
    anos.add(l.ano);
    if (l.indicador === "ev_acao") {
      grupoFechado.add(`prevencao|${l.ano}|${l.mes}`);
      const k = `${l.ano}|${l.mes}`;
      const lista = acoesLancadas.get(k) ?? [];
      lista.push({ ano: l.ano, mes: l.mes, nome: (l.descricao || "Ação").trim(), publico: l.valor });
      acoesLancadas.set(k, lista);
      continue;
    }
    const grupo = grupoDe.get(l.indicador);
    if (!grupo) continue; // chave desconhecida: ignora em vez de inventar série
    grupoFechado.add(`${grupo}|${l.ano}|${l.mes}`);
    const k = `${l.indicador}|${l.ano}|${l.mes}`;
    lancado.set(k, (lancado.get(k) ?? 0) + (Number(l.valor) || 0));
  }

  // Agenda, agregada por indicador/mês, e ações para o ranking.
  const daAgenda = new Map<string, number>();
  const locaisEscola = new Map<string, Set<string>>();
  const acoesAgenda = new Map<string, Map<string, number>>(); // "ano|mes" → nome → público
  for (const e of eventos) {
    const am = anoMes(e.data_inicio);
    const destino = destinoDoTipo(e.tipoNome);
    if (!am || !destino || am.ano < anoMinimo) continue;
    anos.add(am.ano);
    const pessoas = e.publico ?? e.vinculadas ?? 0;
    const soma = (ind: ChaveIndicador, v: number) => {
      const k = `${ind}|${am.ano}|${am.mes}`;
      daAgenda.set(k, (daAgenda.get(k) ?? 0) + v);
    };
    soma(destino.participantes, destino.participantes === "bus" ? 1 : pessoas);
    if (destino.quantidade) soma(destino.quantidade, 1);
    if (destino.participantes === "esp") {
      const k = `${am.ano}|${am.mes}`;
      const s = locaisEscola.get(k) ?? new Set<string>();
      s.add(semAcento(e.local || e.nome));
      locaisEscola.set(k, s);
    }
    if (destino.ranking && pessoas > 0) {
      const k = `${am.ano}|${am.mes}`;
      const m = acoesAgenda.get(k) ?? new Map<string, number>();
      const nome = e.nome.trim();
      m.set(nome, (m.get(nome) ?? 0) + pessoas);
      acoesAgenda.set(k, m);
    }
  }
  for (const [k, s] of locaisEscola) {
    const [ano, mes] = k.split("|");
    daAgenda.set(`esn|${ano}|${mes}`, s.size);
  }

  const listaAnos = [...anos].sort((a, b) => a - b);
  const series: PainelDados["series"] = {};
  for (const def of INDICADORES) {
    series[def.chave] = {};
    for (const ano of listaAnos) {
      const arr = doze();
      for (let mes = 1; mes <= 12; mes++) {
        const k = `${def.chave}|${ano}|${mes}`;
        arr[mes - 1] = grupoFechado.has(`${def.grupo}|${ano}|${mes}`)
          ? (lancado.get(k) ?? 0)
          : (daAgenda.get(k) ?? 0);
      }
      series[def.chave][ano] = arr;
    }
  }

  const acoes: AcaoRanking[] = [];
  for (const ano of listaAnos) {
    for (let mes = 1; mes <= 12; mes++) {
      const k = `${ano}|${mes}`;
      if (grupoFechado.has(`prevencao|${ano}|${mes}`)) acoes.push(...(acoesLancadas.get(k) ?? []));
      else for (const [nome, publico] of acoesAgenda.get(k) ?? []) acoes.push({ ano, mes, nome, publico });
    }
  }

  return { anos: listaAnos, series, acoes };
}
