"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getDirectusClient, getDirectusAdmin, safeDirectusCall } from "@/lib/directus";
import { assertAccess, assertAdmin } from "@/lib/permissions";
import { IMAGENS_ACEITAS } from "@/lib/arquivo-seguro";
import { secureCompare } from "@/lib/secure-compare";
import {
  readItems,
  createItem,
  createItems,
  updateItem,
  deleteItem,
  deleteItems,
  readItem,
  readSingleton,
  updateSingleton,
  aggregate,
  uploadFiles,
} from "@directus/sdk";
import { hojeEmBrasilia } from "@/lib/datas";
import {
  dataMenosAnos,
  mesEDia,
  mesmoSegundo,
  motivoBloqueioDisparo,
} from "./regras-disparo";

// Tipos de retorno das server actions: uniões discriminadas pelo literal
// `success`, para que os consumidores possam estreitar com `if (result.success)`
// antes de acessar `data`/`error`.
type ActionFailure = { success: false; error: string };
type ActionResult<T> = { success: true; data: T } | ActionFailure;
type CountResult =
  | { success: true; count: number }
  | { success: false; count: number; error: string };
type ConnectionTestResult =
  | { success: true; state: string; isConnected: boolean; raw: unknown }
  | ActionFailure;
type DispatchResult =
  | {
      success: true;
      successCount: number;
      failedCount: number;
      total: number;
      isBatchN8n?: boolean;
    }
  | (ActionFailure & {
      /** O envio chegou a começar (campanha reservada como "running"). */
      iniciado?: boolean;
      /** Recusado por não haver ninguém elegível — normal em "aniversariantes". */
      semPublico?: boolean;
    });

// Shapes dos registros do Directus usados por este módulo (as coleções
// 'campanhas', 'disparos' e 'configuracoes_site' não fazem parte do schema
// tipado do SDK, então os campos são declarados aqui conforme o banco).
type WhatsappConfigData = {
  id?: number;
  evolution_api_url?: string | null;
  evolution_api_token?: string | null;
  evolution_api_instance?: string | null;
  n8n_webhook_url?: string | null;
  /** Só informa SE há senha guardada; o valor nunca vai ao navegador. */
  token_configurado?: boolean;
};

/**
 * Versão da configuração que pode ir ao navegador: sem a senha do GoWA.
 * Quem precisa dela (disparo, cron, teste de conexão) lê no servidor.
 */
function semSegredos(cfg: WhatsappConfigData | null): WhatsappConfigData | null {
  if (!cfg) return null;
  const { evolution_api_token, ...resto } = cfg;
  return { ...resto, evolution_api_token: null, token_configurado: !!evolution_api_token?.trim() };
}

type WhatsappCampaignRecord = {
  id: string;
  nome: string;
  objetivo?: string | null;
  mensagem: string;
  imagem?: string | null;
  status: "draft" | "scheduled" | "running" | "paused" | "completed";
  data_envio?: string | null;
  date_created?: string | null;
  tipo?: "manual" | "automatica";
  ativa?: boolean;
  horario?: string | null;
  dias_semana?: number[] | null;
  filtro_json?: BeneficiariaFilter | null;
  ultima_execucao?: string | null;
};

type EligibleBeneficiaria = {
  id: string | number;
  nome_completo: string;
  nome_social?: string | null;
  telefone?: string | null;
  cpf?: string | null;
};

type FilterOptionItem = { id: number; nome: string };
type BeneficiariaFilterOptionsData = {
  racas: FilterOptionItem[];
  estadosCivis: FilterOptionItem[];
  escolaridades: FilterOptionItem[];
  situacoesTrabalho: FilterOptionItem[];
  bairros: FilterOptionItem[];
};

type DispatchLogRecord = {
  id: string | number;
  status?: string | null;
  data_envio?: string | null;
  date_created?: string | null;
  detalhes_erro?: string | null;
  campanha_id?: { id?: string; nome?: string | null } | null;
  beneficiaria_id?: {
    id?: number;
    nome_completo?: string | null;
    telefone?: string | null;
  } | null;
};

// Quem pediu para não receber mensagens da Secretaria fica fora de TODA
// campanha, inclusive da seleção manual. Nulo conta como "aceita": as fichas
// antigas não têm o campo preenchido.
const ACEITA_MENSAGENS = {
  _or: [
    { nao_receber_mensagens: { _null: true } },
    { nao_receber_mensagens: { _eq: false } },
  ],
};

// Filtro base de elegibilidade: telefone preenchido e sem pedido de não
// receber mensagens. Em `_and` para que um `_or` acrescentado ao lado (busca
// por nome/telefone) não substitua a regra.
// Observação: o Directus rejeita `_neq: ""`; usar `_nempty` (cobre nulo e vazio).
const ELIGIBLE_FILTER = {
  _and: [{ telefone: { _nempty: true } }, ACEITA_MENSAGENS],
};

// Considera elegível quem tem ao menos 8 dígitos no telefone.
function temTelefoneValido(b: { telefone?: string | null }): boolean {
  return !!b.telefone && b.telefone.replace(/\D/g, "").length >= 8;
}

// Helper for deep plain objects to avoid Next.js payload issues
function toPlainObject<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

/**
 * Autorização para operações privilegiadas de campanha (token admin):
 * aceita o segredo do cron (mesmo usado em /api/campanhas/automaticas/run,
 * comparado em tempo constante) OU um usuário com acesso ao módulo Marketing.
 */
async function assertCronOrMarketingAccess(): Promise<void> {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    try {
      const requestHeaders = await headers();
      const provided =
        requestHeaders.get("x-cron-secret") ||
        requestHeaders.get("authorization")?.replace(/^Bearer\s+/i, "") ||
        "";
      if (provided && secureCompare(provided, secret)) {
        return;
      }
    } catch {
      // Fora de contexto de requisição — cai para a checagem de sessão.
    }
  }
  await assertAccess("marketing");
}

// 1. WhatsApp Connection Configuration Settings

/**
 * Leitura da configuração com o cliente RECEBIDO, sem checagem de sessão.
 *
 * Interna (não exportada): o núcleo do disparo roda também pelo cron, que não
 * tem cookie. Chamar a action `getWhatsappConfig` de lá fazia `assertAccess`
 * redirecionar para o login (NEXT_REDIRECT), o erro era engolido e toda
 * campanha automática falhava em silêncio.
 */
async function lerConfigWhatsapp(
  client: DirectusRestClient,
): Promise<WhatsappConfigData | null> {
  const configItem = await client.request(
    readSingleton("configuracoes_site", {
      fields: [
        "id",
        "evolution_api_url",
        "evolution_api_token",
        "evolution_api_instance",
        "n8n_webhook_url",
      ],
    })
  );
  return configItem ? toPlainObject(configItem as WhatsappConfigData) : null;
}

export async function getWhatsappConfig(): Promise<
  ActionResult<WhatsappConfigData | null>
> {
  await assertAccess("marketing");
  try {
    return await safeDirectusCall(async () => {
      const client = await getDirectusClient({ requireAuth: true });
      return { success: true, data: semSegredos(await lerConfigWhatsapp(client)) };
    });
  } catch (error: any) {
    console.error("Erro em getWhatsappConfig:", error);
    return {
      success: false,
      error: "Sem permissão para acessar 'configuracoes_site' ou coleção não existe."
    };
  }
}

export async function saveWhatsappConfig(data: {
  id?: number;
  evolution_api_url: string | null;
  evolution_api_token: string | null;
  evolution_api_instance: string | null;
  n8n_webhook_url: string | null;
}): Promise<ActionResult<WhatsappConfigData>> {
  // Só administradoras: o disparo manda ao webhook do n8n o token do Directus
  // (o fluxo de lá atualiza o status de cada envio). Quem pudesse trocar a URL
  // receberia esse token num servidor próprio.
  await assertAdmin();
  try {
    return await safeDirectusCall(async () => {
      const client = await getDirectusClient({ requireAuth: true });
      const { id, ...payload } = data;
      // Senha em branco = manter a atual. O formulário não recebe a senha de
      // volta, então um campo vazio não pode apagar o que está guardado.
      const camposGravados: Record<string, unknown> = { ...payload };
      if (!payload.evolution_api_token?.trim()) delete camposGravados.evolution_api_token;

      const result = await client.request(
        updateSingleton("configuracoes_site", camposGravados)
      );

      revalidatePath("/marketing/whatsapp");
      return { success: true, data: semSegredos(toPlainObject(result) as WhatsappConfigData)! };
    });
  } catch (error: any) {
    console.error("Erro em saveWhatsappConfig:", error);
    return {
      success: false,
      error: "Você não tem permissão para salvar configurações ou a coleção não existe."
    };
  }
}


// Helper: monta o header Authorization Basic do GoWA a partir do token
// guardado no formato "usuario:senha".
function gowaAuthHeader(token: string): string {
  return "Basic " + Buffer.from(token).toString("base64");
}

// Resolve o JID canônico do número no WhatsApp via GoWA /user/check.
// Resolve o problema do "9º dígito" brasileiro: o número discável tem o 9 extra
// (5579999800850), mas a conta no WhatsApp pode estar registrada sem ele
// (557999800850). Enviar para o JID errado = mensagem não entregue.
// Retorna o JID canônico (ex.: "557999800850@s.whatsapp.net") ou null se o
// número não estiver no WhatsApp / a checagem falhar.
async function resolveGowaJid(
  cleanUrl: string,
  token: string,
  digits: string
): Promise<{ jid: string | null; onWhatsapp: boolean; checked: boolean }> {
  try {
    const res = await fetch(
      `${cleanUrl}/user/check?phone=${encodeURIComponent(digits)}`,
      {
        method: "GET",
        headers: { Authorization: gowaAuthHeader(token) },
        cache: "no-store",
      }
    );
    if (!res.ok) {
      return { jid: null, onWhatsapp: false, checked: false };
    }
    const data = await res.json().catch(() => null);
    const r = data?.results ?? data ?? {};
    const onWhatsapp = !!(r.is_on_whatsapp ?? r.isOnWhatsApp);
    let jid: string | null = r.jid || r.JID || null;
    if (jid && !jid.includes("@")) {
      jid = `${jid}@s.whatsapp.net`;
    }
    return { jid, onWhatsapp, checked: true };
  } catch {
    return { jid: null, onWhatsapp: false, checked: false };
  }
}

// 2. Test connection with GoWA (go-whatsapp-web-multidevice)
// Reaproveita os campos de config:
//   url   = URL base do GoWA (ex.: http://192.168.0.118:3000)
//   token = credenciais Basic Auth no formato "usuario:senha"
//   instance = ignorado (o GoWA mantém 1 sessão por container)
export async function testEvolutionConnection(config: {
  url: string;
  token: string;
  instance?: string;
}): Promise<ConnectionTestResult> {
  await assertAccess("marketing");
  // Senha em branco no formulário = usar a guardada (ela não vai ao navegador).
  let token = (config.token || "").trim();
  if (!token) {
    const client = await getDirectusClient({ requireAuth: true });
    token = ((await lerConfigWhatsapp(client))?.evolution_api_token || "").trim();
  }
  return testarConexaoGowa({ ...config, token });
}

// Teste de conexão sem checagem de sessão — usado pelo núcleo do disparo
// (inclusive no cron). A action exportada acima mantém o `assertAccess`.
async function testarConexaoGowa(config: {
  url: string;
  token: string;
}): Promise<ConnectionTestResult> {
  try {
    const { url, token } = config;
    if (!url || !token) {
      return { success: false, error: "Parâmetros de conexão incompletos." };
    }

    const cleanUrl = url.replace(/\/$/, "");
    const headers = {
      "Content-Type": "application/json",
      Authorization: gowaAuthHeader(token),
    };

    // Endpoint principal: /app/status retorna { results: { is_connected, is_logged_in, jid } }.
    // Fallback: /app/devices (versões mais antigas) retorna { results: [ { device } ] }.
    const statusRes = await fetch(`${cleanUrl}/app/status`, {
      method: "GET",
      headers,
      cache: "no-store",
    });

    if (statusRes.ok) {
      const data = await statusRes.json();
      const r = data?.results ?? {};
      const isConnected = !!(r.is_logged_in ?? r.is_connected);
      return {
        success: true,
        state: r.is_logged_in
          ? "open"
          : r.is_connected
            ? "connecting"
            : "disconnected",
        isConnected,
        raw: data,
      };
    }

    // /app/status indisponível → tenta /app/devices
    const devicesRes = await fetch(`${cleanUrl}/app/devices`, {
      method: "GET",
      headers,
      cache: "no-store",
    });

    if (devicesRes.ok) {
      const data = await devicesRes.json();
      const devices = Array.isArray(data?.results) ? data.results : [];
      const isConnected = devices.length > 0;
      return {
        success: true,
        state: isConnected ? "open" : "disconnected",
        isConnected,
        raw: data,
      };
    }

    const errorText = await statusRes.text().catch(() => "");
    return {
      success: false,
      error: `GoWA em ${cleanUrl} respondeu ${statusRes.status} em /app/status${
        errorText ? `: ${errorText}` : ""
      }. Verifique se a URL aponta para o GoWA (e não para um proxy/outro serviço).`,
    };
  } catch (error: any) {
    console.error("Erro ao testar conexão com o GoWA:", error);
    return {
      success: false,
      error: error?.message || "Não foi possível alcançar o GoWA.",
    };
  }
}

// 3. Campaigns CRUD
export async function getWhatsappCampaigns(): Promise<
  ActionResult<WhatsappCampaignRecord[]>
> {
  await assertAccess("marketing");
  try {
    return await safeDirectusCall(async () => {
      const client = await getDirectusClient({ requireAuth: true });
      const items = await client.request(
        readItems("campanhas", {
          filter: { canal: { _eq: "whatsapp" } },
          sort: ["-date_created"],
          limit: -1,
        })
      );
      // Cast: a coleção 'campanhas' não está no schema tipado do SDK.
      return { success: true, data: toPlainObject(items) as WhatsappCampaignRecord[] };
    });
  } catch (error: any) {
    console.error("Erro em getWhatsappCampaigns:", error);
    return {
      success: false,
      error: "Sem permissão para acessar a coleção 'campanhas' ou ela não existe."
    };
  }
}

export async function saveWhatsappCampaign(data: {
  id?: string;
  nome: string;
  objetivo?: string;
  mensagem: string;
  status: "draft" | "scheduled" | "running" | "paused" | "completed";
  data_envio?: string | null;
  imagem?: string | null; // UUID do arquivo (directus_files) anexado ao disparo
  // Agendamento (campanhas automáticas)
  tipo?: "manual" | "automatica";
  ativa?: boolean;
  horario?: string | null; // 'HH:MM'
  dias_semana?: number[] | null; // 0-6 (dom-sáb); vazio = todos os dias
  filtro_json?: BeneficiariaFilter | null;
}): Promise<ActionResult<WhatsappCampaignRecord>> {
  await assertAccess("marketing");
  try {
    return await safeDirectusCall(async () => {
      const client = await getDirectusClient({ requireAuth: true });
      const { id, ...payload } = data;

      const dataToSend = {
        ...payload,
        canal: "whatsapp",
      };

      let result;
      if (id) {
        result = await client.request(updateItem("campanhas", id, dataToSend));
      } else {
        result = await client.request(createItem("campanhas", dataToSend));
      }

      revalidatePath("/marketing/whatsapp");
      // Cast: a coleção 'campanhas' não está no schema tipado do SDK.
      return { success: true, data: toPlainObject(result) as WhatsappCampaignRecord };
    });
  } catch (error: any) {
    console.error("Erro em saveWhatsappCampaign:", error);
    return {
      success: false,
      error: "Você não tem permissão para salvar campanhas ou a coleção não existe."
    };
  }
}

// Sobe uma imagem para o Directus (directus_files) e devolve o UUID do arquivo,
// para ser anexado a uma campanha. Usa o cliente admin (uploads exigem privilégio).
export async function uploadCampaignImage(
  formData: FormData,
): Promise<{ success: true; id: string } | ActionFailure> {
  // Upload usa o cliente admin → exige acesso ao módulo Marketing.
  await assertAccess("marketing");
  try {
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return { success: false, error: "Nenhum arquivo enviado." };
    }
    // Lista fechada: "image/*" incluía SVG, que carrega script (XSS).
    if (!IMAGENS_ACEITAS.includes(file.type)) {
      return { success: false, error: "Envie a imagem em JPG, PNG, WebP ou GIF." };
    }
    // Limite defensivo (WhatsApp/GoWA não aceitam mídia muito grande).
    if (file.size > 5 * 1024 * 1024) {
      return { success: false, error: "Imagem muito grande (máx. 5 MB)." };
    }

    const admin = getDirectusAdmin();
    const payload = new FormData();
    payload.append("file", file, file.name);
    const result = await admin.request(uploadFiles(payload));
    const id = (result as { id?: string })?.id;
    if (!id) {
      return { success: false, error: "Falha ao salvar a imagem." };
    }
    return { success: true, id };
  } catch (error: any) {
    console.error("Erro em uploadCampaignImage:", error?.errors || error);
    return { success: false, error: "Não foi possível enviar a imagem." };
  }
}

export async function deleteWhatsappCampaign(
  id: string,
): Promise<{ success: true } | ActionFailure> {
  await assertAccess("marketing");
  try {
    return await safeDirectusCall(async () => {
      const client = await getDirectusClient({ requireAuth: true });
      await client.request(deleteItem("campanhas", id));
      revalidatePath("/marketing/whatsapp");
      return { success: true };
    });
  } catch (error: any) {
    console.error("Erro em deleteWhatsappCampaign:", error);
    return {
      success: false,
      error: "Você não tem permissão para excluir esta campanha ou a coleção não existe."
    };
  }
}

// 4. Público-alvo (audiência)

// 4a. Contagem leve de beneficiárias elegíveis (com telefone) — usada na UI
// sem precisar trafegar milhares de registros.
export async function getEligibleBeneficiariasCount(): Promise<CountResult> {
  await assertAccess("marketing");
  try {
    return await safeDirectusCall(async () => {
      const client = await getDirectusClient({ requireAuth: true });
      const res: any = await client.request(
        aggregate("beneficiarias", {
          aggregate: { count: "*" },
          query: { filter: ELIGIBLE_FILTER },
        })
      );
      const count =
        Array.isArray(res) && res[0]?.count ? Number(res[0].count) : 0;
      return { success: true, count };
    });
  } catch (error: any) {
    console.error("Erro em getEligibleBeneficiariasCount:", error);
    return {
      success: false,
      count: 0,
      error: "Não foi possível contar as beneficiárias elegíveis.",
    };
  }
}

// 4a-bis. Filtros estruturados de público-alvo
// Cada campo é opcional; quando ausente/vazio, não restringe o público.
export type BeneficiariaFilter = {
  busca?: string | null;
  status?: string | null; // 'ativa' | 'arquivada'
  raca_cor_id?: number[];
  estado_civil_id?: number[];
  escolaridade_id?: number[];
  situacao_trabalho_id?: number[];
  bairro?: number[];
  recebe_bolsa_familia?: boolean | null;
  recebe_bpc?: boolean | null;
  possui_medida_protetiva?: boolean | null;
  filhos_min?: number | null;
  filhos_max?: number | null;
  idade_min?: number | null;
  idade_max?: number | null;
  // Quando true, restringe a quem faz aniversário HOJE (mês+dia de data_nascimento).
  aniversariantes_hoje?: boolean | null;
};

// Subtrai N anos da data de HOJE EM BRASÍLIA e devolve no formato YYYY-MM-DD.
// (O `toISOString` anterior dava o dia em UTC: depois das 21h, "amanhã".)
function dateMinusYears(years: number): string {
  return dataMenosAnos(hojeEmBrasilia(), years);
}

// Monta o filtro do Directus a partir do filtro estruturado, sempre
// combinando com a elegibilidade base (telefone preenchido).
function buildBeneficiariaFilter(f?: BeneficiariaFilter): Record<string, any> {
  const and: any[] = [{ ...ELIGIBLE_FILTER }];
  if (!f) return { _and: and };

  const inList = (field: string, ids?: number[]) => {
    const clean = (ids || []).filter((v) => v !== null && v !== undefined);
    if (clean.length > 0) and.push({ [field]: { _in: clean } });
  };

  inList("raca_cor_id", f.raca_cor_id);
  inList("estado_civil_id", f.estado_civil_id);
  inList("escolaridade_id", f.escolaridade_id);
  inList("situacao_trabalho_id", f.situacao_trabalho_id);
  inList("bairro", f.bairro);

  if (f.status && f.status.trim() !== "") {
    and.push({ status: { _eq: f.status } });
  }

  const boolFilter = (field: string, val?: boolean | null) => {
    if (val === true || val === false) and.push({ [field]: { _eq: val } });
  };
  boolFilter("recebe_bolsa_familia", f.recebe_bolsa_familia);
  boolFilter("recebe_bpc", f.recebe_bpc);
  boolFilter("possui_medida_protetiva", f.possui_medida_protetiva);

  if (typeof f.filhos_min === "number")
    and.push({ quantidade_filhos: { _gte: f.filhos_min } });
  if (typeof f.filhos_max === "number")
    and.push({ quantidade_filhos: { _lte: f.filhos_max } });

  // Idade -> faixa de data_nascimento.
  // idade >= idade_min  => nasceu até (hoje - idade_min anos)
  if (typeof f.idade_min === "number")
    and.push({ data_nascimento: { _lte: dateMinusYears(f.idade_min) } });
  // idade <= idade_max  => nasceu depois de (hoje - (idade_max + 1) anos)
  if (typeof f.idade_max === "number")
    and.push({ data_nascimento: { _gte: dateMinusYears(f.idade_max + 1) } });

  // Aniversariantes de hoje: usa funções de data do Directus (month/day).
  // "Hoje" no calendário de Brasília — getMonth/getDate seguem o fuso do
  // processo, e num servidor em UTC a campanha das 21h ia para os de amanhã.
  if (f.aniversariantes_hoje) {
    const { mes, dia } = mesEDia(hojeEmBrasilia());
    and.push({ "month(data_nascimento)": { _eq: mes } });
    and.push({ "day(data_nascimento)": { _eq: dia } });
  }

  const q = (f.busca || "").trim();
  if (q) {
    // CPF é armazenado apenas com dígitos; telefone pode estar com ou sem
    // máscara. Comparamos também pela versão sem máscara para casar ambos os
    // formatos (busca por "123.456.789-01" e "12345678901" convergem).
    const qDigits = q.replace(/\D/g, "");
    const or: any[] = [
      { nome_completo: { _icontains: q } },
      { nome_social: { _icontains: q } },
      { telefone: { _contains: q } },
    ];
    if (qDigits) {
      or.push({ telefone: { _contains: qDigits } });
      or.push({ cpf: { _contains: qDigits } });
    }
    and.push({ _or: or });
  }

  return { _and: and };
}

// 4a-ter. Opções para os selects de filtro (tabelas de configuração).
export async function getBeneficiariaFilterOptions(): Promise<
  | { success: true; data: BeneficiariaFilterOptionsData }
  | { success: false; data: null; error: string }
> {
  await assertAccess("marketing");
  try {
    return await safeDirectusCall(async () => {
      const client = await getDirectusClient({ requireAuth: true });
      const [racas, estadosCivis, escolaridades, situacoesTrabalho, bairros] =
        await Promise.all([
          client.request(
            readItems("config_raca_cor", { fields: ["id", "nome"], sort: ["nome"] })
          ),
          client.request(
            readItems("config_estado_civil", { fields: ["id", "nome"], sort: ["nome"] })
          ),
          client.request(
            readItems("config_escolaridade", { fields: ["id", "nome"], sort: ["nome"] })
          ),
          client.request(
            readItems("config_situacao_trabalho", { fields: ["id", "nome"], sort: ["nome"] })
          ),
          client.request(
            readItems("config_bairros", { fields: ["id", "nome"], sort: ["nome"] })
          ),
        ]);
      return {
        success: true,
        // Cast: as coleções de configuração não estão no schema tipado do SDK.
        data: toPlainObject({
          racas,
          estadosCivis,
          escolaridades,
          situacoesTrabalho,
          bairros,
        }) as BeneficiariaFilterOptionsData,
      };
    });
  } catch (error: any) {
    console.error("Erro em getBeneficiariaFilterOptions:", error);
    return { success: false, data: null, error: "Não foi possível carregar as opções de filtro." };
  }
}

// 4a-quater. Contagem de beneficiárias que atendem ao filtro (preview ao vivo).
export async function getBeneficiariasCountForFilter(
  filter?: BeneficiariaFilter,
): Promise<CountResult> {
  await assertAccess("marketing");
  try {
    return await safeDirectusCall(async () => {
      const client = await getDirectusClient({ requireAuth: true });
      const res: any = await client.request(
        aggregate("beneficiarias", {
          aggregate: { count: "*" },
          query: { filter: buildBeneficiariaFilter(filter) },
        })
      );
      const count =
        Array.isArray(res) && res[0]?.count ? Number(res[0].count) : 0;
      return { success: true, count };
    });
  } catch (error: any) {
    console.error("Erro em getBeneficiariasCountForFilter:", error);
    return {
      success: false,
      count: 0,
      error: "Não foi possível contar as beneficiárias para este filtro.",
    };
  }
}

// 4b. Busca server-side, limitada a 50 resultados, para seleção manual.
// Evita carregar a lista completa (milhares) no navegador.
export async function searchBeneficiarias(
  query: string,
): Promise<ActionResult<EligibleBeneficiaria[]>> {
  await assertAccess("marketing");
  try {
    return await safeDirectusCall(async () => {
      const client = await getDirectusClient({ requireAuth: true });
      const q = (query || "").trim();

      const filter: any = { ...ELIGIBLE_FILTER };
      if (q) {
        // Telefone pode estar gravado com ou sem máscara; casa ambos.
        const qDigits = q.replace(/\D/g, "");
        filter._or = [
          { nome_completo: { _icontains: q } },
          { nome_social: { _icontains: q } },
          { telefone: { _contains: q } },
          ...(qDigits ? [{ telefone: { _contains: qDigits } }] : []),
        ];
      }

      const items: any = await client.request(
        readItems("beneficiarias", {
          fields: ["id", "nome_completo", "nome_social", "telefone", "cpf"],
          filter,
          sort: ["nome_completo"],
          limit: 50,
        })
      );

      const list = (Array.isArray(items) ? items : []).filter(
        temTelefoneValido
      );
      return { success: true, data: toPlainObject(list) };
    });
  } catch (error: any) {
    console.error("Erro em searchBeneficiarias:", error);
    return {
      success: false,
      error: "Não foi possível buscar as beneficiárias.",
    };
  }
}


// 5. Dispatch History Logs
export async function getDispatchLogs(): Promise<
  ActionResult<DispatchLogRecord[]>
> {
  await assertAccess("marketing");
  try {
    return await safeDirectusCall(async () => {
      const client = await getDirectusClient({ requireAuth: true });
      const items = await client.request(
        readItems("disparos", {
          fields: [
            "id",
            "status",
            "data_envio",
            "date_created",
            "detalhes_erro",
            "campanha_id.id",
            "campanha_id.nome",
            "beneficiaria_id.id",
            "beneficiaria_id.nome_completo",
            "beneficiaria_id.telefone",
          ],
          sort: ["-date_created"],
          limit: 100, // Show last 100 logs
        })
      );
      // Cast: a coleção 'disparos' não está no schema tipado do SDK.
      return { success: true, data: toPlainObject(items) as DispatchLogRecord[] };
    });
  } catch (error: any) {
    console.error("Erro em getDispatchLogs:", error);
    return {
      success: false,
      error: "Sem permissão para acessar a coleção 'disparos' ou ela não existe."
    };
  }
}

// Helper to format phone number for Brazilian WhatsApp
function formatWhatsappNumber(phone: string): string {
  let cleaned = phone.replace(/\D/g, "");

  // If no country code, prepend 55 (Brazil)
  if (cleaned.length === 10 || cleaned.length === 11) {
    cleaned = "55" + cleaned;
  }

  // Regra do 9º dígito brasileiro:
  // O número discável tem o 9 extra (55 + DDD + 9 + 8 dígitos = 13).
  // Porém, contas de WhatsApp em DDDs >= 31 (ex.: Sergipe = 79) normalmente
  // estão registradas SEM esse 9 (55 + DDD + 8 dígitos = 12). O GoWA NÃO
  // corrige isso sozinho — ele envia para o JID exato que recebe. Então
  // removemos o 9 nesses DDDs para acertar o JID canônico e a mensagem chegar.
  if (cleaned.startsWith("55") && cleaned.length === 13) {
    const ddd = parseInt(cleaned.substring(2, 4), 10);
    const ninthDigit = cleaned.charAt(4);
    if (ninthDigit === "9" && ddd >= 31) {
      cleaned = cleaned.substring(0, 4) + cleaned.substring(5);
    }
  }

  return cleaned;
}

// Valida se o número já normalizado tem o formato esperado de celular
// brasileiro: 55 + DDD (11–99) + 8 ou 9 dígitos => 12 ou 13 dígitos no total.
// Usado para marcar entradas malformadas como falha ANTES de chamar o GoWA.
function isValidBrazilianWhatsapp(digits: string): boolean {
  if (!/^55\d{10,11}$/.test(digits)) return false;
  const ddd = parseInt(digits.substring(2, 4), 10);
  return ddd >= 11 && ddd <= 99;
}

// 6. Trigger WhatsApp dispatch
// target:
//   { mode: "all" }                  → todas as beneficiárias elegíveis
//   { mode: "selected", ids: [...] }  → apenas as selecionadas
//   { mode: "filtered", filter }      → as que atendem ao filtro estruturado
export type DispatchTarget =
  | { mode: "all" }
  | { mode: "selected"; ids: string[] }
  | { mode: "filtered"; filter: BeneficiariaFilter };

// Cliente REST do Directus, seja o autenticado pelo cookie do usuário
// (getDirectusClient) ou o administrativo (getDirectusAdmin).
type DirectusRestClient = Awaited<ReturnType<typeof getDirectusClient>>;

export async function triggerCampaignDispatch(
  campaignId: string,
  target: DispatchTarget,
  opcoes: { reenvioConfirmado?: boolean } = {},
): Promise<DispatchResult> {
  await assertAccess("marketing");
  const client = await getDirectusClient({ requireAuth: true });
  return dispatchCampaignWithClient(client, campaignId, target, {
    reenvioConfirmado: opcoes.reenvioConfirmado === true,
  });
}

// Variante para execução automática (cron): usa o cliente admin estático,
// pois não há sessão/cookie de usuário no contexto do agendador.
export async function triggerCampaignDispatchAdmin(
  campaignId: string,
  target: DispatchTarget
): Promise<DispatchResult> {
  // Cliente admin → exige o segredo do cron ou acesso ao módulo Marketing.
  await assertCronOrMarketingAccess();
  const client = getDirectusAdmin();
  return dispatchCampaignWithClient(client, campaignId, target);
}

// Núcleo do disparo, independente de como o cliente Directus foi obtido.
async function dispatchCampaignWithClient(
  client: DirectusRestClient,
  campaignId: string,
  target: DispatchTarget,
  opcoes: { reenvioConfirmado?: boolean } = {},
): Promise<DispatchResult> {
  // Vira true quando a campanha é reservada como "running": a partir daí pode
  // ter havido envio, e quem chamou não deve tratar a falha como "não rodou".
  let iniciado = false;
  try {
    // 1. Fetch campaign message template
    const campaign = await client.request(readItem("campanhas", campaignId));
    if (!campaign || !campaign.mensagem) {
      return { success: false, error: "Campanha ou mensagem não encontrada." };
    }

    // Trava no servidor contra disparo duplicado (clique duplo, duas abas,
    // campanha já concluída). O botão da tela não é proteção suficiente.
    const bloqueio = motivoBloqueioDisparo(campaign, new Date(), opcoes);
    if (bloqueio) return { success: false, error: bloqueio };
    const statusAnterior: string =
      campaign.status && campaign.status !== "running" ? campaign.status : "draft";

    // 2. Fetch beneficiaries details conforme o modo de público
    let beneficiariesRaw: any[];
    if (target.mode === "selected") {
      if (!target.ids || target.ids.length === 0) {
        return {
          success: false,
          error: "Selecione pelo menos uma beneficiária para envio.",
        };
      }
      beneficiariesRaw = await client.request(
        readItems("beneficiarias", {
          fields: ["id", "nome_completo", "nome_social", "telefone"],
          filter: { _and: [{ id: { _in: target.ids } }, ACEITA_MENSAGENS] },
          limit: -1,
        })
      );
    } else if (target.mode === "filtered") {
      beneficiariesRaw = await client.request(
        readItems("beneficiarias", {
          fields: ["id", "nome_completo", "nome_social", "telefone"],
          filter: buildBeneficiariaFilter(target.filter),
          limit: -1,
        })
      );
    } else {
      beneficiariesRaw = await client.request(
        readItems("beneficiarias", {
          fields: ["id", "nome_completo", "nome_social", "telefone"],
          filter: ELIGIBLE_FILTER,
          limit: -1,
        })
      );
    }

    // Garante elegibilidade (telefone com ao menos 8 dígitos)
    const beneficiaries = (
      Array.isArray(beneficiariesRaw) ? beneficiariesRaw : []
    ).filter(temTelefoneValido);

    if (beneficiaries.length === 0) {
      return {
        success: false,
        semPublico: true,
        error: "Nenhuma beneficiária elegível (com telefone válido) encontrada.",
      };
    }

    // 3. Get WhatsApp Settings — com o cliente recebido (ver lerConfigWhatsapp).
    let config: WhatsappConfigData | null = null;
    try {
      config = await lerConfigWhatsapp(client);
    } catch (error) {
      console.error("Erro ao ler a configuração do WhatsApp:", error);
    }

    // GoWA precisa apenas de URL base + credenciais Basic Auth (usuario:senha).
    // Observação: quando `useGowa`/`useN8n` são true, os respectivos campos de
    // config são garantidamente não-nulos — as asserções `!` abaixo refletem isso.
    const useGowa = !!(config?.evolution_api_url && config?.evolution_api_token);
    const useN8n = !!config?.n8n_webhook_url;

    // `!config` cobre o caso de configuração ausente (e permite ao TypeScript
    // garantir `config` não-nulo daqui em diante); sem config, useGowa/useN8n
    // já seriam false de qualquer forma.
    if (!config || (!useGowa && !useN8n)) {
      return {
        success: false,
        error: "Configurações de disparo incompletas. Configure o GoWA ou o Webhook do n8n.",
      };
    }

    const isBatch = beneficiaries.length > 1;

    // --- CASE A: BATCH DISPATCH (MORE THAN 1 RECIPIENT) ---
    if (isBatch && useN8n) {
      const conflito = await reservarCampanha(client, campaignId);
      if (conflito) return { success: false, error: conflito };
      iniciado = true;

      // Create disparos logs in Directus as "scheduled"
      const dataToCreate = beneficiaries.map((b: any) => ({
        campanha_id: campaignId,
        beneficiaria_id: b.id,
        status: "scheduled",
      }));
      
      const createdDisparos: any = await client.request(createItems("disparos", dataToCreate));

      // Prepare payload for n8n
      const payload = {
        campaignId,
        campaignName: campaign.nome,
        messageTemplate: campaign.mensagem,
        directus: {
          url: process.env.DIRECTUS_API_URL,
          token: process.env.DIRECTUS_TOKEN
        },
        config: {
          gowa_url: config.evolution_api_url,
          // credenciais Basic Auth no formato "usuario:senha"
          gowa_basic_auth: config.evolution_api_token,
        },
        recipients: beneficiaries.map((b: any, index: number) => ({
          disparo_id: createdDisparos[index].id,
          beneficiaria_id: b.id,
          nome: b.nome_social || b.nome_completo,
          telefone: b.telefone,
          formattedPhone: formatWhatsappNumber(b.telefone),
        })),
      };

      try {
        const res = await fetch(config.n8n_webhook_url!, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });

        if (!res.ok) {
          throw new Error(`n8n webhook respondeu com ${res.status}`);
        }
      } catch (err: any) {
        console.error("Erro ao chamar n8n webhook:", err);
        // O n8n não recebeu nada: apaga os disparos criados (senão ficam
        // "scheduled" para sempre no histórico) e devolve a campanha ao status
        // de antes. Nenhuma mensagem saiu, então não conta como iniciado.
        const ids = (Array.isArray(createdDisparos) ? createdDisparos : [])
          .map((d: any) => d?.id)
          .filter((id: unknown) => id !== undefined && id !== null) as number[];
        try {
          if (ids.length > 0) await client.request(deleteItems("disparos", ids));
        } catch (delErr) {
          console.error("Falha ao apagar os disparos do lote não enviado:", delErr);
        }
        try {
          await client.request(
            updateItem("campanhas", campaignId, { status: statusAnterior }),
          );
        } catch (stErr) {
          console.error("Falha ao restaurar o status da campanha:", stErr);
        }
        return {
          success: false,
          error: `Falha ao acionar o n8n para disparo em lote: ${err.message || err}`,
        };
      }

      revalidatePath("/marketing/whatsapp");
      return {
        success: true,
        successCount: 0,
        failedCount: 0,
        total: beneficiaries.length,
        isBatchN8n: true,
      };
    }

    // --- CASE B: INDIVIDUAL DISPATCH OR FALLBACK BATCH ---
    // (If it is a single contact OR if it's a batch but n8n is not configured)

    // Pré-checagem: se vamos enviar diretamente pelo GoWA, garantir que há um
    // dispositivo logado (sessão ativa). Evita falhas confusas quando o WhatsApp
    // está desconectado/sem QR pareado.
    if (useGowa) {
      const conn = await testarConexaoGowa({
        url: config.evolution_api_url!,
        token: config.evolution_api_token!,
      });
      if (!conn.success || !conn.isConnected) {
        return {
          success: false,
          error: `O WhatsApp não está conectado no GoWA (estado: ${
            (conn as any).state || "desconhecido"
          }). Faça o login/QR Code no painel do GoWA e tente novamente.`,
        };
      }
    }

    const conflito = await reservarCampanha(client, campaignId);
    if (conflito) return { success: false, error: conflito };
    iniciado = true;

    let successCount = 0;
    let failedCount = 0;

    const cleanUrl = (config.evolution_api_url || "").replace(/\/$/, "");
    const sendUrl = `${cleanUrl}/send/message`;
    const sendImageUrl = `${cleanUrl}/send/image`;

    // Se a campanha tem imagem anexada, busca os bytes UMA vez (do Directus) e
    // reaproveita em cada envio via GoWA /send/image (multipart). A mensagem vira
    // a legenda (caption), com as mesmas variáveis dinâmicas.
    let campaignImage: { bytes: ArrayBuffer; type: string; name: string } | null = null;
    if (campaign.imagem) {
      try {
        const directusBase = (
          process.env.NEXT_PUBLIC_DIRECTUS_URL ||
          process.env.DIRECTUS_API_URL ||
          "http://192.168.0.118:8055"
        ).replace(/\/$/, "");
        const assetRes = await fetch(`${directusBase}/assets/${campaign.imagem}`, {
          headers: { Authorization: `Bearer ${process.env.DIRECTUS_TOKEN}` },
        });
        if (assetRes.ok) {
          const ab = await assetRes.arrayBuffer();
          campaignImage = {
            bytes: ab,
            type: assetRes.headers.get("content-type") || "image/jpeg",
            name: "imagem",
          };
        } else {
          console.error(
            `Não foi possível baixar a imagem da campanha (${assetRes.status}); enviando como texto.`
          );
        }
      } catch (imgErr) {
        console.error("Erro ao baixar imagem da campanha:", imgErr);
      }
    }

    for (const b of beneficiaries) {
      const phone = b.telefone;
      if (!phone) continue;

      const formattedPhone = formatWhatsappNumber(phone);
      const name = b.nome_social || b.nome_completo;
      const firstName = name.split(" ")[0];

      // Format message parameters
      const customizedMessage = campaign.mensagem
        .replace(/{nome_completo}/g, name)
        .replace(/{primeiro_nome}/g, firstName)
        .replace(/{whatsapp}/g, phone);

      let sentSuccess = false;
      let errorDetails = null;

      if (useGowa) {
        try {
          // Valida o formato antes de qualquer chamada ao GoWA.
          if (!isValidBrazilianWhatsapp(formattedPhone)) {
            errorDetails = `Número em formato inválido: ${phone}`;
            console.error(`Número inválido (formato): ${phone} -> ${formattedPhone}`);
            failedCount++;
            await client.request(
              createItem("disparos", {
                campanha_id: campaignId,
                beneficiaria_id: b.id,
                status: "failed",
                data_envio: new Date().toISOString(),
                detalhes_erro: errorDetails,
              })
            );
            continue;
          }

          // Resolve o JID canônico (corrige o 9º dígito brasileiro). Se o número
          // não estiver no WhatsApp, marca como falha sem tentar enviar.
          const resolved = await resolveGowaJid(
            cleanUrl,
            config.evolution_api_token!,
            formattedPhone
          );

          if (resolved.checked && !resolved.onWhatsapp) {
            // Número confirmadamente fora do WhatsApp: não tenta enviar.
            errorDetails = "Número não está no WhatsApp";
            console.error(`Número fora do WhatsApp: ${phone}`);
            failedCount++;
          } else {
            const targetJid =
              resolved.jid || `${formattedPhone}@s.whatsapp.net`;

            let apiRes: Response;
            if (campaignImage) {
              // Envio com mídia: multipart para /send/image, com a mensagem
              // personalizada como legenda.
              const form = new FormData();
              form.append("phone", targetJid);
              form.append("caption", customizedMessage);
              form.append(
                "image",
                new Blob([campaignImage.bytes], { type: campaignImage.type }),
                campaignImage.name
              );
              apiRes = await fetch(sendImageUrl, {
                method: "POST",
                headers: {
                  Authorization: gowaAuthHeader(config.evolution_api_token!),
                },
                body: form,
              });
            } else {
              apiRes = await fetch(sendUrl, {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  Authorization: gowaAuthHeader(config.evolution_api_token!),
                },
                body: JSON.stringify({
                  phone: targetJid,
                  message: customizedMessage,
                }),
              });
            }

            if (apiRes.ok) {
              sentSuccess = true;
              successCount++;
            } else {
              const errLog = await apiRes.text().catch(() => "");
              errorDetails = `GoWA ${apiRes.status}: ${errLog || "Sem resposta"}`;
              console.error(`Erro GoWA para ${phone}:`, errLog);
              failedCount++;
            }
          }
        } catch (apiErr: any) {
          errorDetails = `Falha de rede/conexão: ${apiErr?.message || apiErr}`;
          console.error(`Erro ao disparar GoWA para ${phone}:`, apiErr);
          failedCount++;
        }
      } else {
        // Only n8n configured but doing individual fallback (or similar)
        // We will mock/call n8n for this single recipient
        try {
          const res = await fetch(config.n8n_webhook_url!, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              campaignId,
              campaignName: campaign.nome,
              messageTemplate: campaign.mensagem,
              directus: {
                url: process.env.DIRECTUS_API_URL,
                token: process.env.DIRECTUS_TOKEN
              },
              config: {
                gowa_url: config.evolution_api_url,
                gowa_basic_auth: config.evolution_api_token,
              },
              recipients: [{
                disparo_id: null,
                beneficiaria_id: b.id,
                nome: name,
                telefone: phone,
                formattedPhone,
              }]
            }),
          });
          if (res.ok) {
            sentSuccess = true;
            successCount++;
          } else {
            errorDetails = `n8n webhook respondeu com ${res.status}`;
            failedCount++;
          }
        } catch (err: any) {
          errorDetails = `Falha ao acionar n8n: ${err?.message || err}`;
          failedCount++;
        }
      }

      // Log result in Directus
      await client.request(
        createItem("disparos", {
          campanha_id: campaignId,
          beneficiaria_id: b.id,
          status: sentSuccess ? "sent" : "failed",
          data_envio: new Date().toISOString(),
          detalhes_erro: errorDetails,
        })
      );
    }

    // Set campaign as completed
    await client.request(
      updateItem("campanhas", campaignId, { status: "completed" })
    );

    revalidatePath("/marketing/whatsapp");
    return {
      success: true,
      successCount,
      failedCount,
      total: beneficiaries.length,
    };
  } catch (error: any) {
    console.error("Erro no disparo da campanha:", error);
    return {
      success: false,
      iniciado,
      error: error?.message || "Erro desconhecido ao processar disparos.",
    };
  }
}

/**
 * Reserva a campanha para este disparo: grava "running" com uma marca de
 * tempo e relê. Se outra execução gravou depois (clique duplo, cron
 * sobreposto), a marca relida é a dela e esta desiste. Não elimina a corrida
 * por completo, mas reduz a janela de segundos para milissegundos — o
 * suficiente sem montar uma fila de jobs. Devolve a mensagem de conflito, ou
 * null quando a reserva é nossa.
 */
async function reservarCampanha(
  client: DirectusRestClient,
  campaignId: string,
): Promise<string | null> {
  const marca = new Date();
  marca.setMilliseconds(0);
  const marcaIso = marca.toISOString();
  await client.request(
    updateItem("campanhas", campaignId, { status: "running", data_envio: marcaIso }),
  );
  const relida = (await client.request(
    readItem("campanhas", campaignId, { fields: ["status", "data_envio"] }),
  )) as { status?: string | null; data_envio?: string | null };
  if (relida?.status !== "running" || !mesmoSegundo(relida.data_envio, marcaIso)) {
    return "Outro disparo desta campanha começou ao mesmo tempo; este foi interrompido para não duplicar mensagens.";
  }
  return null;
}

// 7. Execução de campanhas automáticas (agendadas) — chamada pelo cron.
// Critério de "devida agora": tipo=automatica, ativa=true, hora do `horario`
// igual à hora atual, dia da semana permitido e ainda não executada hoje.
// Fuso fixo America/Maceio (Sergipe). Idempotente via `ultima_execucao`.
const SCHEDULER_TZ = "America/Maceio";

function nowInScheduleTz(): { dateStr: string; hour: number; weekday: number } {
  const now = new Date();
  // YYYY-MM-DD no fuso alvo (en-CA produz exatamente esse formato)
  const dateStr = new Intl.DateTimeFormat("en-CA", {
    timeZone: SCHEDULER_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: SCHEDULER_TZ,
      hour: "2-digit",
      hour12: false,
    }).format(now)
  );
  // getDay() sobre a data "local" do fuso alvo
  const weekday = new Date(
    now.toLocaleString("en-US", { timeZone: SCHEDULER_TZ })
  ).getDay();
  return { dateStr, hour: hour % 24, weekday };
}

export async function runDueAutomaticCampaigns() {
  // Cliente admin → exige o segredo do cron ou acesso ao módulo Marketing.
  await assertCronOrMarketingAccess();
  try {
    const client = getDirectusAdmin();
    const { dateStr, hour, weekday } = nowInScheduleTz();

    const campaigns: any[] = await client.request(
      readItems("campanhas", {
        filter: {
          _and: [
            { canal: { _eq: "whatsapp" } },
            { tipo: { _eq: "automatica" } },
            { ativa: { _eq: true } },
          ],
        },
        limit: -1,
      })
    );

    const results: any[] = [];
    let falhas = 0;

    for (const c of Array.isArray(campaigns) ? campaigns : []) {
      const horario = String(c.horario || "").trim();
      const horarioHour = horario ? Number(horario.split(":")[0]) : NaN;
      const hourMatch = Number.isFinite(horarioHour) && horarioHour === hour;

      const dias: number[] = Array.isArray(c.dias_semana) ? c.dias_semana : [];
      const dayMatch = dias.length === 0 || dias.includes(weekday);

      const alreadyRan =
        c.ultima_execucao &&
        String(c.ultima_execucao).slice(0, 10) === dateStr;

      if (!hourMatch || !dayMatch || alreadyRan) {
        results.push({
          id: c.id,
          nome: c.nome,
          skipped: true,
          reason: !horario
            ? "sem horário definido"
            : !hourMatch
              ? "fora do horário"
              : !dayMatch
                ? "dia da semana não selecionado"
                : "já executada hoje",
        });
        continue;
      }

      // Marca ANTES de disparar para garantir idempotência (evita duplo envio
      // se o cron disparar mais de uma vez na mesma hora). Se o disparo for
      // recusado antes de começar, a marca é desfeita logo abaixo.
      await client.request(
        updateItem("campanhas", c.id, { ultima_execucao: dateStr })
      );

      let res: DispatchResult;
      try {
        let filter: BeneficiariaFilter = {};
        if (c.filtro_json) {
          filter =
            typeof c.filtro_json === "string"
              ? (JSON.parse(c.filtro_json) as BeneficiariaFilter)
              : (c.filtro_json as BeneficiariaFilter);
        }
        res = await dispatchCampaignWithClient(client, String(c.id), {
          mode: "filtered",
          filter,
        });
      } catch (error: any) {
        res = { success: false, error: error?.message || "Falha ao preparar o disparo." };
      }

      // Ninguém elegível hoje (ex.: nenhuma aniversariante) não é falha: a
      // campanha rodou e não tinha público. Fica registrada como executada.
      if (!res.success && res.semPublico) {
        results.push({ id: c.id, nome: c.nome, success: true, skipped: true, reason: res.error });
        continue;
      }

      if (!res.success) {
        falhas++;
        // `ultima_execucao` só fica gravada se o envio chegou a começar; se foi
        // recusado antes (GoWA desconectado, configuração ausente...), desfaz a
        // marca para não constar como "executada hoje" algo que não rodou.
        if (!res.iniciado) {
          try {
            await client.request(
              updateItem("campanhas", c.id, { ultima_execucao: c.ultima_execucao ?? null })
            );
          } catch (error) {
            console.error("Falha ao desfazer ultima_execucao:", error);
          }
        }
      }

      results.push({
        id: c.id,
        nome: c.nome,
        dispatched: true,
        success: res.success,
        result: res,
      });
    }

    return {
      // Falha de qualquer campanha devida aparece para o agendador (HTTP 500
      // na rota), em vez de um "success: true" que escondia o problema.
      success: falhas === 0,
      failed: falhas,
      executedAt: `${dateStr} ${String(hour).padStart(2, "0")}:00 ${SCHEDULER_TZ}`,
      considered: campaigns.length,
      results,
    };
  } catch (error: any) {
    console.error("Erro em runDueAutomaticCampaigns:", error);
    const detail =
      error?.message ||
      error?.errors?.[0]?.message ||
      (typeof error === "string" ? error : "") ||
      (() => {
        try {
          return JSON.stringify(error);
        } catch {
          return "";
        }
      })() ||
      "Falha ao executar campanhas automáticas.";
    return { success: false, error: detail };
  }
}
