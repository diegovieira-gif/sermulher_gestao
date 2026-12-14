/**
 * Qual vídeo-aula do Curso Sigma ensina cada tela.
 *
 * A chave é o início do endereço; vale o prefixo mais longo que casar
 * ("/escola/turmas/12" usa "/escola/turmas"). Os códigos são os ids dos
 * roteiros em docs/aulas/ — o teste unitário confere que cada um existe e
 * que o título bate com o roteiro.
 */

export interface AulaDaTela {
  codigo: string;
  titulo: string;
}

const A = (codigo: string, titulo: string): AulaDaTela => ({ codigo, titulo });

const EVENTOS = [
  A("3.1", "Criar um evento com data e horário"),
  A("3.2", "Encontrar, filtrar e exportar eventos"),
  A("3.3", "Quem participou: os dois caminhos"),
  A("3.4", "A equipe do evento e os avisos de escala"),
  A("3.5", "Calendário visual: legenda que filtra e agenda impressa"),
  A("8.8", "Lançamento mensal e o público dos eventos"),
];
const ESCOLA = [
  A("5.1", "Cursos e turmas"),
  A("5.2", "Matricular alunas"),
  A("5.3", "Diário de classe: a frequência"),
  A("5.4", "Resultados e certificados"),
];
const SALA_AZUL = [
  A("6.1", "Cadastrar um participante (autor)"),
  A("6.2", "Ciclos reflexivos e participantes"),
  A("6.3", "Sessões e lista de presença"),
  A("6.4", "Avaliação, relatório ao Judiciário e certificado"),
];
const RELATORIOS = [A("8.2", "Relatórios: RMA e indicadores")];

export const AULAS_POR_TELA: Record<string, AulaDaTela[]> = {
  "/dashboard": [A("0.1", "O que é o SIGMA e o que ele resolve"), A("8.1", "O painel e o período de referência")],
  "/perfil": [A("0.3", "Meu Perfil e os avisos do sistema")],
  "/mulheres/beneficiarias": [
    A("1.1", "Cadastrar uma beneficiária"),
    A("1.2", 'Completude: por que a ficha "pede mais"'),
    A("1.3", "Encontrar quem você procura"),
    A("1.4", "A ficha completa e a linha do tempo"),
    A("1.5", "Não perca o preenchimento: o rascunho automático"),
    A("1.6", "Exportar dados"),
  ],
  "/mulheres/atendimentos": [
    A("2.1", "Registrar um atendimento"),
    A("2.2", "Encaminhar: tramitações entre setores"),
  ],
  "/tramitacoes": [A("2.3", "Gestão de Demandas: o que está com cada setor")],
  "/eventos": EVENTOS,
  "/cram": [
    A("4.1", "O Instrumental na tela"),
    A("4.2", "Partes I, II e III, e o nível de risco"),
    A("4.3", "Plano Individual (PIA)"),
  ],
  "/escola": ESCOLA,
  "/escola/matriculas": [A("5.2", "Matricular alunas")],
  "/sala-azul": SALA_AZUL,
  "/marketing": [A("7.1", "Mídias sociais: registrar publicações")],
  "/marketing/whatsapp": [
    A("7.2", "Campanhas por WhatsApp"),
    A("7.4", "Criar e enviar campanhas: a Avaliação de Atendimento"),
  ],
  "/app-amar": [A("7.3", "App Amar: o conteúdo do aplicativo")],
  "/relatorios/painel": [
    A("8.7", "Painel de Indicadores e modo telão"),
    A("8.8", "Lançamento mensal e o público dos eventos"),
    A("8.9", "Envio automático dos indicadores por WhatsApp"),
  ],
  "/relatorios/envio": [A("8.9", "Envio automático dos indicadores por WhatsApp")],
  "/relatorios/lancamentos": [A("8.8", "Lançamento mensal e o público dos eventos")],
  "/relatorios/indicadores": RELATORIOS,
  "/relatorios/rma": RELATORIOS,
  "/observatorio": [A("8.3", "Observatório")],
  "/configuracoes": [
    A("8.4", "Controle de acesso por perfil"),
    A("8.6", "Configurações e tabelas auxiliares"),
  ],
};

/** Aulas da tela aberta (prefixo mais longo); lista vazia se não houver. */
export function aulasDaTela(pathname: string): AulaDaTela[] {
  let melhor = "";
  for (const prefixo of Object.keys(AULAS_POR_TELA)) {
    if ((pathname === prefixo || pathname.startsWith(prefixo + "/")) && prefixo.length > melhor.length) {
      melhor = prefixo;
    }
  }
  return melhor ? AULAS_POR_TELA[melhor] : [];
}
