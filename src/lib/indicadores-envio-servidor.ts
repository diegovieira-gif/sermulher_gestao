import "server-only";
import { customEndpoint, readSingleton, readUsers, updateSingleton } from "@directus/sdk";
import { getDirectusAdmin } from "@/lib/directus";
import { dataEmBrasilia, FUSO } from "@/lib/datas";
import { carregarPainel } from "@/lib/indicadores-dados";
import {
  envioDevido,
  mesAnterior,
  mesFechado,
  resumoDoMes,
  textoDoResumo,
  type Agora,
  type ConfigEnvio,
  type Frequencia,
} from "@/lib/indicadores-envio";
import { imagemDoResumo } from "@/lib/indicadores-imagem";
import { lerConfigGowa, type ConfigGowa } from "@/lib/notificacoes-envio";
import { formatarNumeroWhatsapp, numeroWhatsappValido } from "@/lib/notificacoes-formato";

/*
 * Envio automático dos indicadores aos administradores, pelo GoWA.
 * Disparado pela rota /api/indicadores/envio (agendador, de hora em hora) ou
 * pelo botão "Enviar teste para mim" da tela de configuração.
 */

const COLECAO = "indicadores_envio";
const LINK_PAINEL = (process.env.SIGMA_URL_PUBLICA || "https://sigma-sermulher.aracaju.se.gov.br").replace(/\/$/, "") + "/relatorios/painel";

const PADRAO: ConfigEnvio = { ativo: false, frequencia: "mensal", hora: 8, dia_semana: 1, dia_mes: 10, ultimo_envio: null };

export async function lerConfigEnvio(): Promise<ConfigEnvio & { ultimo_resultado: string | null }> {
  const c = (await getDirectusAdmin().request(readSingleton(COLECAO as never))) as Partial<ConfigEnvio> & {
    ultimo_resultado?: string | null;
  } | null;
  return {
    ativo: Boolean(c?.ativo),
    frequencia: (c?.frequencia as Frequencia) || PADRAO.frequencia,
    hora: c?.hora ?? PADRAO.hora,
    dia_semana: c?.dia_semana ?? PADRAO.dia_semana,
    dia_mes: c?.dia_mes ?? PADRAO.dia_mes,
    ultimo_envio: c?.ultimo_envio ?? null,
    ultimo_resultado: c?.ultimo_resultado ?? null,
  };
}

export async function salvarConfigEnvio(dados: Omit<ConfigEnvio, "ultimo_envio">): Promise<void> {
  await getDirectusAdmin().request(updateSingleton(COLECAO as never, dados as never));
}

export function agoraEmBrasilia(instante = new Date()): Agora {
  const hora = Number(
    new Intl.DateTimeFormat("en-GB", { timeZone: FUSO, hour: "2-digit", hourCycle: "h23" }).format(instante),
  );
  return { data: dataEmBrasilia(instante), hora };
}

export interface Destinatario {
  id: string;
  nome: string;
  numero: string | null; // pronto para o GoWA, ou null
  pendencia: string | null; // por que não recebe
}

/**
 * Administradores ATIVOS (perfil ou vínculo direto com uma política de
 * admin_access) — com o WhatsApp cadastrado e autorizado em Meu Perfil.
 */
export async function listarDestinatarios(): Promise<Destinatario[]> {
  const directus = getDirectusAdmin();
  const acessos = await directus.request(
    customEndpoint<{ role: string | null; user: string | null }[]>({
      path: "/access",
      params: { fields: "role,user", "filter[policy][admin_access][_eq]": "true", limit: "-1" },
    }),
  );
  const perfis = acessos.map((a) => a.role).filter(Boolean) as string[];
  const usuarios = acessos.map((a) => a.user).filter(Boolean) as string[];
  if (!perfis.length && !usuarios.length) return [];

  const ou: object[] = [];
  if (perfis.length) ou.push({ role: { _in: perfis } });
  if (usuarios.length) ou.push({ id: { _in: usuarios } });
  const pessoas = (await directus.request(
    readUsers({
      fields: ["id", "first_name", "last_name", "email", "telefone_notificacao", "notificar_whatsapp"],
      filter: { _and: [{ status: { _eq: "active" } }, { _or: ou }] },
      sort: ["first_name"],
      limit: -1,
    } as never),
  )) as unknown as {
    id: string;
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    telefone_notificacao: string | null;
    notificar_whatsapp: boolean | number | null;
  }[];

  return pessoas.map((p) => {
    const nome = [p.first_name, p.last_name].filter(Boolean).join(" ") || p.email || "Administrador(a)";
    const numero = p.telefone_notificacao ? formatarNumeroWhatsapp(p.telefone_notificacao) : "";
    let pendencia: string | null = null;
    if (!p.telefone_notificacao) pendencia = "sem WhatsApp em Meu Perfil";
    else if (!numeroWhatsappValido(numero)) pendencia = "número de WhatsApp inválido";
    else if (!p.notificar_whatsapp) pendencia = "não autorizou avisos por WhatsApp em Meu Perfil";
    return { id: p.id, nome, numero: pendencia ? null : numero, pendencia };
  });
}

async function enviarImagem(cfg: ConfigGowa, numero: string, png: Buffer, legenda: string): Promise<string | null> {
  try {
    const form = new FormData();
    form.append("phone", `${numero}@s.whatsapp.net`);
    form.append("caption", legenda);
    form.append("image", new Blob([new Uint8Array(png)], { type: "image/png" }), "indicadores.png");
    const res = await fetch(`${cfg.url}/send/image`, {
      method: "POST",
      headers: { Authorization: "Basic " + Buffer.from(cfg.token).toString("base64") },
      body: form,
      signal: AbortSignal.timeout(30_000),
    });
    return res.ok ? null : `GoWA respondeu ${res.status}`;
  } catch (e) {
    return (e instanceof Error ? e.message : String(e)).slice(0, 160);
  }
}

/** Texto e imagem do último mês fechado, como saem no WhatsApp. */
export async function montarResumo(agora = agoraEmBrasilia()) {
  const painel = await carregarPainel();
  const { ano, mes } = mesFechado(agora.data);
  const ant = mesAnterior(ano, mes);
  const resumo = resumoDoMes(painel, ano, mes);
  const texto = textoDoResumo(resumo, resumoDoMes(painel, ant.ano, ant.mes), LINK_PAINEL);
  return { resumo, texto, imagem: await imagemDoResumo(resumo) };
}

export interface ResultadoEnvioIndicadores {
  enviado: boolean;
  motivo: string;
  entregues: number;
  falhas: { nome: string; erro: string }[];
  pulados: { nome: string; pendencia: string }[];
}

/**
 * Executa o envio. `teste` manda só para quem pediu, ignora a agenda e não
 * mexe em `ultimo_envio`. Sem `teste`, só envia se a agenda disser que é hora.
 */
export async function executarEnvioIndicadores(opcoes: { testeParaUsuario?: string } = {}): Promise<ResultadoEnvioIndicadores> {
  const agora = agoraEmBrasilia();
  const cfg = await lerConfigEnvio();
  const teste = Boolean(opcoes.testeParaUsuario);
  const vazio = (motivo: string): ResultadoEnvioIndicadores => ({ enviado: false, motivo, entregues: 0, falhas: [], pulados: [] });

  if (!teste) {
    const d = envioDevido(cfg, agora);
    if (!d.devido) return vazio(d.motivo);
  }

  const gowa = await lerConfigGowa();
  if (!gowa) return vazio("WhatsApp (GoWA) não configurado em Marketing › WhatsApp");

  if (!teste) {
    // Reserva o dia ANTES de enviar: se o agendador interno e a rota do
    // agendador externo coincidirem, o segundo já encontra "já enviado hoje".
    await getDirectusAdmin().request(
      updateSingleton(COLECAO as never, { ultimo_envio: agora.data, ultimo_resultado: "enviando…" } as never),
    );
  }

  let lista = await listarDestinatarios();
  if (teste) {
    lista = lista.filter((d) => d.id === opcoes.testeParaUsuario);
    if (!lista.length) return vazio("só administradores recebem o resumo");
  }

  const { texto, imagem } = await montarResumo(agora);
  const r: ResultadoEnvioIndicadores = { enviado: true, motivo: teste ? "teste" : "agenda", entregues: 0, falhas: [], pulados: [] };
  for (const d of lista) {
    if (!d.numero) {
      r.pulados.push({ nome: d.nome, pendencia: d.pendencia ?? "sem número" });
      continue;
    }
    const erro = await enviarImagem(gowa, d.numero, imagem, texto);
    if (erro) r.falhas.push({ nome: d.nome, erro });
    else r.entregues++;
  }

  if (!teste) {
    const resumo =
      `${agora.data} ${String(agora.hora).padStart(2, "0")}h: ${r.entregues} entregue(s)` +
      (r.falhas.length ? `; falhas: ${r.falhas.map((f) => `${f.nome} (${f.erro})`).join(", ")}` : "") +
      (r.pulados.length ? `; sem envio: ${r.pulados.map((p) => `${p.nome} (${p.pendencia})`).join(", ")}` : "");
    // O dia fica marcado mesmo com falhas: repetir mandaria em dobro para
    // quem recebeu. A falha fica registrada para a tela mostrar.
    await getDirectusAdmin().request(
      updateSingleton(COLECAO as never, { ultimo_envio: agora.data, ultimo_resultado: resumo } as never),
    );
  }
  return r;
}
