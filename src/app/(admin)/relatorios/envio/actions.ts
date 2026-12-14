"use server";

import { readMe } from "@directus/sdk";
import { revalidatePath } from "next/cache";
import { getDirectusClient } from "@/lib/directus";
import { assertAdmin } from "@/lib/permissions";
import { FREQUENCIAS, type ConfigEnvio, type Frequencia } from "@/lib/indicadores-envio";
import {
  executarEnvioIndicadores,
  lerConfigEnvio,
  listarDestinatarios,
  montarResumo,
  salvarConfigEnvio,
  type Destinatario,
} from "@/lib/indicadores-envio-servidor";

type Resultado<T> = { success: true; data: T } | { success: false; error: string };

export interface TelaEnvio {
  config: ConfigEnvio & { ultimo_resultado: string | null };
  destinatarios: Destinatario[];
  texto: string;
}

export async function getTelaEnvio(): Promise<Resultado<TelaEnvio>> {
  await assertAdmin();
  try {
    const [config, destinatarios, { texto }] = await Promise.all([lerConfigEnvio(), listarDestinatarios(), montarResumo()]);
    // o número não vai para o navegador: só o nome e a pendência
    return { success: true, data: { config, destinatarios: destinatarios.map((d) => ({ ...d, numero: d.numero ? "ok" : null })), texto } };
  } catch (e) {
    console.error("[envio-indicadores] tela:", e);
    return { success: false, error: "Não foi possível carregar a configuração do envio." };
  }
}

export async function salvarEnvio(dados: {
  ativo: boolean;
  frequencia: string;
  hora: number;
  dia_semana: number;
  dia_mes: number;
}): Promise<Resultado<null>> {
  await assertAdmin();
  const ok =
    FREQUENCIAS.some((f) => f.valor === dados.frequencia) &&
    Number.isInteger(dados.hora) && dados.hora >= 0 && dados.hora <= 23 &&
    Number.isInteger(dados.dia_semana) && dados.dia_semana >= 0 && dados.dia_semana <= 6 &&
    Number.isInteger(dados.dia_mes) && dados.dia_mes >= 1 && dados.dia_mes <= 28;
  if (!ok) return { success: false, error: "Configuração inválida." };
  try {
    const cfg: Omit<ConfigEnvio, "ultimo_envio"> = { ...dados, ativo: Boolean(dados.ativo), frequencia: dados.frequencia as Frequencia };
    await salvarConfigEnvio(cfg);
    revalidatePath("/relatorios/envio");
    return { success: true, data: null };
  } catch (e) {
    console.error("[envio-indicadores] salvar:", e);
    return { success: false, error: "Não foi possível salvar." };
  }
}

/** Manda o resumo agora, só para quem clicou — não mexe na agenda. */
export async function enviarTeste(): Promise<Resultado<string>> {
  await assertAdmin();
  try {
    const eu = (await (await getDirectusClient({ requireAuth: true })).request(readMe({ fields: ["id"] }))) as { id: string };
    const r = await executarEnvioIndicadores({ testeParaUsuario: eu.id });
    if (r.entregues) return { success: true, data: "Enviado para o seu WhatsApp." };
    const motivo = r.pulados[0]?.pendencia ?? r.falhas[0]?.erro ?? r.motivo;
    return { success: false, error: `Não enviado: ${motivo}.` };
  } catch (e) {
    console.error("[envio-indicadores] teste:", e);
    return { success: false, error: "Falha ao enviar o teste." };
  }
}
