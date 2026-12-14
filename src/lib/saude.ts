/**
 * Lógica do /api/health (auditoria INF-04), separada da rota para ser testada
 * sem o Next.
 *
 * - modo básico → 200 sempre que o Next responde, com o estado do Directus no
 *   corpo. É o que o HEALTHCHECK do container usa: um Directus fora NÃO pode
 *   fazer o Coolify reiniciar o SIGMA em loop.
 * - `completo` → 503 quando o Directus não responde. É o que o monitor
 *   externo usa para avisar "SIGMA sem dados".
 *
 * Público e sem segredo: usa só `/server/ping` (não autenticado) e não
 * devolve URL, versão nem mensagem de erro.
 */
export interface Saude {
  status: 200 | 503;
  corpo: { app: "ok"; directus: "ok" | "fora" };
}

export async function verificarSaude(baseUrl: string, completo: boolean): Promise<Saude> {
  let ok = false;
  if (baseUrl) {
    try {
      const res = await fetch(`${baseUrl}/server/ping`, {
        cache: "no-store",
        signal: AbortSignal.timeout(5_000),
      });
      ok = res.ok;
    } catch {
      ok = false;
    }
  }
  const directus = ok ? "ok" : "fora";
  return { status: completo && !ok ? 503 : 200, corpo: { app: "ok", directus } };
}
