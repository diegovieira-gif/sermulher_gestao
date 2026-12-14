import "server-only";
import { executarEnvioIndicadores } from "@/lib/indicadores-envio-servidor";

/*
 * Agendador interno do SIGMA — dispensa configurar cron no n8n.
 *
 * Ligado pelo `instrumentation.ts` quando o servidor sobe. A cada 10 minutos
 * pergunta ao envio dos indicadores se é hora; quem decide dia e horário é a
 * tela Relatórios › Envio por WhatsApp, e `ultimo_envio` impede repetir no dia.
 *
 * Desligar (ex.: servidor local apontando para o Directus de produção):
 * SIGMA_AGENDADOR=desligado.
 */

const INTERVALO_MS = 10 * 60 * 1000;
const PRIMEIRA_VERIFICACAO_MS = 60 * 1000; // deixa o servidor terminar de subir

let ligado = false;
let rodando = false;

async function verificar() {
  if (rodando) return;
  rodando = true;
  try {
    const r = await executarEnvioIndicadores();
    if (r.enviado) {
      console.log(
        `[agendador] indicadores enviados: ${r.entregues} entregue(s), ${r.falhas.length} falha(s), ${r.pulados.length} sem número`,
      );
    }
  } catch (e) {
    console.error("[agendador] verificação do envio dos indicadores falhou:", e);
  } finally {
    rodando = false;
  }
}

export function iniciarAgendadorInterno() {
  if (ligado) return;
  if ((process.env.SIGMA_AGENDADOR || "").toLowerCase() === "desligado") {
    console.log("[agendador] desligado por SIGMA_AGENDADOR");
    return;
  }
  ligado = true;
  setTimeout(() => {
    void verificar();
    setInterval(() => void verificar(), INTERVALO_MS).unref();
  }, PRIMEIRA_VERIFICACAO_MS).unref();
  console.log("[agendador] interno ligado (verifica a cada 10 min)");
}
