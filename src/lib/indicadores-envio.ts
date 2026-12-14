/**
 * Envio automático dos indicadores por WhatsApp — regras puras (testáveis).
 *
 * Decidido com a coordenação (dez/2026):
 *  - UMA frequência para todos os administradores;
 *  - a mensagem traz sempre o ÚLTIMO MÊS FECHADO (CRAM e Ouvidoria só têm
 *    total mensal, e número parcial confunde);
 *  - texto + imagem do painel.
 *
 * O agendador (n8n) chama a rota de hora em hora; é aqui que se decide se
 * aquela hora é de envio. `ultimo_envio` impede repetir no mesmo dia.
 */

import type { PainelDados } from "@/lib/indicadores-painel";

export type Frequencia = "diaria" | "semanal" | "quinzenal" | "mensal";
export const FREQUENCIAS: { valor: Frequencia; rotulo: string }[] = [
  { valor: "diaria", rotulo: "Diária" },
  { valor: "semanal", rotulo: "Semanal" },
  { valor: "quinzenal", rotulo: "Quinzenal (dias 1 e 16)" },
  { valor: "mensal", rotulo: "Mensal" },
];
export const DIAS_SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
export const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export interface ConfigEnvio {
  ativo: boolean;
  frequencia: Frequencia;
  hora: number; // 0..23, Brasília
  dia_semana: number; // 0=domingo
  dia_mes: number; // 1..28
  ultimo_envio: string | null; // AAAA-MM-DD
}

/** O relógio de Brasília, já decomposto (montado no servidor). */
export interface Agora {
  data: string; // AAAA-MM-DD
  hora: number;
}

function diaDaSemana(data: string): number {
  const [a, m, d] = data.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, d)).getUTCDay();
}

/**
 * É hora de enviar? Sai na primeira execução a partir da hora marcada num dia
 * que a frequência pede — e só uma vez por dia. Se o agendador falhar às 8h e
 * voltar às 10h, o envio do dia ainda sai.
 */
export function envioDevido(cfg: ConfigEnvio, agora: Agora): { devido: boolean; motivo: string } {
  if (!cfg.ativo) return { devido: false, motivo: "envio desligado" };
  if (cfg.ultimo_envio === agora.data) return { devido: false, motivo: "já enviado hoje" };
  if (agora.hora < cfg.hora) return { devido: false, motivo: `antes das ${cfg.hora}h` };
  const dia = Number(agora.data.slice(8, 10));
  switch (cfg.frequencia) {
    case "diaria":
      return { devido: true, motivo: "diária" };
    case "semanal":
      return diaDaSemana(agora.data) === cfg.dia_semana
        ? { devido: true, motivo: "dia da semana" }
        : { devido: false, motivo: `semanal: só ${DIAS_SEMANA[cfg.dia_semana] ?? "?"}` };
    case "quinzenal":
      return dia === 1 || dia === 16 ? { devido: true, motivo: "dia 1 ou 16" } : { devido: false, motivo: "quinzenal: dias 1 e 16" };
    case "mensal":
      return dia === cfg.dia_mes ? { devido: true, motivo: "dia do mês" } : { devido: false, motivo: `mensal: só dia ${cfg.dia_mes}` };
    default:
      return { devido: false, motivo: "frequência desconhecida" };
  }
}

/** O último mês completo antes da data (AAAA-MM-DD). mes: 1..12 */
export function mesFechado(data: string): { ano: number; mes: number } {
  const ano = Number(data.slice(0, 4));
  const mes = Number(data.slice(5, 7));
  return mes === 1 ? { ano: ano - 1, mes: 12 } : { ano, mes: mes - 1 };
}

export function mesAnterior(ano: number, mes: number): { ano: number; mes: number } {
  return mes === 1 ? { ano: ano - 1, mes: 12 } : { ano, mes: mes - 1 };
}

const OUVIDORIA = ["oi", "os", "od", "orc", "oe", "osg"] as const;
const PREVENCAO = ["ev", "esp", "pal", "tj", "cur", "ri", "esc"] as const;

export interface ResumoMes {
  ano: number;
  mes: number;
  pessoas: number;
  mulheres: number;
  tecnicos: number; // psi + soc + jur
  psi: number;
  soc: number;
  jur: number;
  buscas: number;
  rodas: number; // participantes em rodas do CRAM
  ouvidoria: number;
  ouvidoriaPorTipo: { nome: string; valor: number }[];
  prevencao: number;
  escolas: number;
  palestras: number;
  tamoJunto: number;
  cursos: number;
  rodasEscutas: number;
  eventos: number;
  acoes: { nome: string; publico: number }[];
  /** Mês sem nenhum número — melhor avisar do que mandar zeros. */
  vazio: boolean;
}

/** Os números de UM mês, com as mesmas contas do Painel de Indicadores. */
export function resumoDoMes(p: PainelDados, ano: number, mes: number): ResumoMes {
  const v = (k: string) => p.series[k]?.[ano]?.[mes - 1] ?? 0;
  const psi = v("psi"), soc = v("soc"), jur = v("jur");
  const mulheres = v("mul");
  const tecnicos = psi + soc + jur;
  const atendimento = (mulheres > 0 ? mulheres : tecnicos) + v("rcp");
  const nomesOuv = ["Informação", "Solicitação", "Denúncia", "Reclamação", "Elogio", "Sugestão"];
  const ouvidoriaPorTipo = OUVIDORIA.map((k, i) => ({ nome: nomesOuv[i], valor: v(k) }));
  const ouvidoria = ouvidoriaPorTipo.reduce((s, x) => s + x.valor, 0);
  const prevencao = PREVENCAO.reduce((s, k) => s + v(k), 0);
  const porNome = new Map<string, number>();
  for (const a of p.acoes) if (a.ano === ano && a.mes === mes) porNome.set(a.nome, (porNome.get(a.nome) ?? 0) + a.publico);
  const acoes = [...porNome.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([nome, publico]) => ({ nome, publico }));
  const pessoas = atendimento + ouvidoria + prevencao;
  return {
    ano, mes, pessoas, mulheres, tecnicos, psi, soc, jur,
    buscas: v("bus"), rodas: v("rcp"),
    ouvidoria, ouvidoriaPorTipo,
    prevencao, escolas: v("esp"), palestras: v("pal"), tamoJunto: v("tj"), cursos: v("cur"),
    rodasEscutas: v("ri") + v("esc"), eventos: v("ev"),
    acoes, vazio: pessoas === 0 && tecnicos === 0,
  };
}

const fmt = (n: number, d = 0) => n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

/** "▲ 12% sobre outubro" — ou nada, quando não há base de comparação. */
export function variacao(atual: number, anterior: number, nomeMesAnterior: string): string {
  if (!anterior) return "";
  const p = Math.round(((atual - anterior) / anterior) * 100);
  if (p === 0) return ` (igual a ${nomeMesAnterior})`;
  return ` (${p > 0 ? "▲" : "▼"} ${Math.abs(p)}% sobre ${nomeMesAnterior})`;
}

/** Texto da mensagem (legenda da imagem), no formato do WhatsApp. */
export function textoDoResumo(r: ResumoMes, ant: ResumoMes | null, link: string): string {
  const nomeMes = `${MESES[r.mes - 1]}/${r.ano}`;
  const nomeAnt = ant ? MESES[ant.mes - 1] : "";
  const vr = (a: number, b: number | undefined) => (ant ? variacao(a, b ?? 0, nomeAnt) : "");
  if (r.vazio) {
    return [
      `📊 *Indicadores SERMULHER — ${nomeMes}*`,
      "",
      "Ainda não há números lançados para este mês.",
      "Lance os totais do CRAM e da Ouvidoria em Relatórios › Lançamento mensal.",
      "",
      link,
    ].join("\n");
  }
  const linhas = [
    `📊 *Indicadores SERMULHER — ${nomeMes}*`,
    "",
    `👥 *Pessoas alcançadas:* ${fmt(r.pessoas)}${vr(r.pessoas, ant?.pessoas)}`,
    "",
    "*💜 Atendimento especializado (CRAM)*",
    r.mulheres ? `• Mulheres atendidas: ${fmt(r.mulheres)}${vr(r.mulheres, ant?.mulheres)}` : "• Mulheres atendidas: sem lançamento",
    `• Atendimentos: ${fmt(r.psi)} psicológicos, ${fmt(r.soc)} sociais, ${fmt(r.jur)} jurídicos`,
    r.mulheres ? `• Procedimentos por mulher: ${fmt(r.tecnicos / r.mulheres, 2)}` : null,
    `• Buscas ativas: ${fmt(r.buscas)} · participantes em rodas: ${fmt(r.rodas)}`,
    "",
    `*📣 Ouvidoria da Mulher:* ${fmt(r.ouvidoria)} manifestações${vr(r.ouvidoria, ant?.ouvidoria)}`,
    r.ouvidoria
      ? "• " + r.ouvidoriaPorTipo.filter((t) => t.valor).map((t) => `${t.nome} ${fmt(t.valor)}`).join(" · ")
      : null,
    "",
    `*🎪 Prevenção e ações:* ${fmt(r.prevencao)} participações${vr(r.prevencao, ant?.prevencao)}`,
    `• Escolas ${fmt(r.escolas)} · Palestras ${fmt(r.palestras)} · Tamo Junto ${fmt(r.tamoJunto)}`,
    `• Cursos ${fmt(r.cursos)} · Rodas e escutas ${fmt(r.rodasEscutas)} · Eventos ${fmt(r.eventos)}`,
    r.acoes.length ? `• Maiores ações: ${r.acoes.map((a) => `${a.nome} (${fmt(a.publico)})`).join(", ")}` : null,
    "",
    `Painel completo: ${link}`,
  ];
  return linhas.filter((l) => l !== null).join("\n");
}
