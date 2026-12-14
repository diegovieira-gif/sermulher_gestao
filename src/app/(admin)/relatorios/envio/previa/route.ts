import { assertAdmin } from "@/lib/permissions";
import { montarResumo } from "@/lib/indicadores-envio-servidor";

/** Prévia da imagem que vai no WhatsApp (só administradores). */
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await assertAdmin();
  } catch {
    return new Response("Acesso negado", { status: 403 });
  }
  const { imagem } = await montarResumo();
  return new Response(new Uint8Array(imagem), {
    headers: { "Content-Type": "image/png", "Cache-Control": "private, no-store" },
  });
}
