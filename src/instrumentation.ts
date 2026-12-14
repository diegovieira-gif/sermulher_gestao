/**
 * Executado uma vez quando o servidor Next.js sobe.
 * Liga o agendador interno (envio automático dos indicadores) só no servidor
 * Node de produção — não no `next dev`, não durante o build e não no Edge.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NODE_ENV !== "production") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { iniciarAgendadorInterno } = await import("@/lib/agendador-interno");
  iniciarAgendadorInterno();
}
