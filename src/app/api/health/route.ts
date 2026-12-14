import { NextResponse } from "next/server";
import { verificarSaude } from "@/lib/saude";

/** Saúde do SIGMA — ver `src/lib/saude.ts`. `?completo=1` exige o Directus. */
export const dynamic = "force-dynamic";

const BASE_URL =
  process.env.DIRECTUS_API_URL ||
  process.env.NEXT_PUBLIC_DIRECTUS_URL ||
  process.env.DIRECTUS_URL ||
  "";

export async function GET(request: Request) {
  const completo = new URL(request.url).searchParams.get("completo") === "1";
  const { status, corpo } = await verificarSaude(BASE_URL, completo);
  return NextResponse.json(corpo, { status, headers: { "Cache-Control": "no-store" } });
}
