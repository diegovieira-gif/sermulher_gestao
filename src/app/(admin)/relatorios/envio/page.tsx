import { getTelaEnvio } from "./actions";
import { EnvioClient } from "./envio-client";
import { getCurrentAccess } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function EnvioIndicadoresPage() {
  const acesso = await getCurrentAccess();
  if (!acesso.isAdmin) {
    return (
      <div className="p-8 text-center text-muted-foreground">
        <h2 className="text-lg font-semibold text-foreground">Somente administradores</h2>
        <p>O envio automático dos indicadores é configurado pela administração.</p>
      </div>
    );
  }
  const r = await getTelaEnvio();
  if (!r.success) return <div className="p-8 text-center text-red-600 dark:text-red-400">{r.error}</div>;
  return <EnvioClient inicial={r.data} />;
}
