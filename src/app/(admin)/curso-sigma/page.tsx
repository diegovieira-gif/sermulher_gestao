import { getCurrentAccess } from "@/lib/permissions";
import { getCurso, getProgressoEquipe } from "./actions";
import { CursoClient } from "./curso-client";

export const dynamic = "force-dynamic";

export default async function CursoSigmaPage({
  searchParams,
}: {
  searchParams: Promise<{ aula?: string }>;
}) {
  const [{ aula }, curso, access] = await Promise.all([searchParams, getCurso(), getCurrentAccess()]);
  const equipe = access.isAdmin ? await getProgressoEquipe() : null;

  if (!curso.success) {
    return (
      <div className="p-6">
        <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive">
          {curso.error}
        </div>
      </div>
    );
  }

  return (
    <CursoClient
      aulas={curso.aulas}
      progressoInicial={curso.progresso}
      aulaInicial={resolverAula(aula, curso.aulas)}
      equipe={equipe?.success ? equipe.data : null}
      erroEquipe={equipe && !equipe.success ? equipe.error : null}
    />
  );
}

/** `?aula=` aceita o id da aula ou o código do roteiro ("8.7", vindo do ícone das telas). */
function resolverAula(aula: string | undefined, aulas: { id: number; codigo: string }[]): number | null {
  if (!aula) return null;
  const porCodigo = aulas.find((a) => a.codigo === aula);
  if (porCodigo) return porCodigo.id;
  return /^\d+$/.test(aula) ? Number(aula) : null;
}
