import { NextResponse } from "next/server";
import { executarEnvioIndicadores } from "@/lib/indicadores-envio-servidor";
import { secureCompare } from "@/lib/secure-compare";

/**
 * Envio automático dos indicadores por WhatsApp — acionado pelo agendador
 * (n8n) de hora em hora. A própria rota decide se é hora de enviar (frequência
 * e horário da tela Relatórios › Envio por WhatsApp) e não repete no mesmo dia.
 *
 * Mesma proteção das outras rotas de agendador: `x-cron-secret` = CRON_SECRET.
 */
export const dynamic = "force-dynamic";

function autorizado(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const informado =
    request.headers.get("x-cron-secret") ||
    request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ||
    "";
  return secureCompare(informado, secret);
}

async function handle(request: Request) {
  if (!process.env.CRON_SECRET) {
    return NextResponse.json({ success: false, error: "CRON_SECRET não configurado no servidor." }, { status: 503 });
  }
  if (!autorizado(request)) {
    return NextResponse.json({ success: false, error: "Não autorizado." }, { status: 401 });
  }
  try {
    const r = await executarEnvioIndicadores();
    // Sem nomes de pessoas na resposta: o log do agendador não precisa deles.
    return NextResponse.json({
      success: true,
      enviado: r.enviado,
      motivo: r.motivo,
      entregues: r.entregues,
      falhas: r.falhas.length,
      semNumero: r.pulados.length,
    });
  } catch (error) {
    console.error("[indicadores] envio automático falhou:", error);
    return NextResponse.json({ success: false, error: "Falha no envio dos indicadores." }, { status: 500 });
  }
}

export const POST = handle;
export const GET = handle;
