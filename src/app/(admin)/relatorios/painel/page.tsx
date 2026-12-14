import { getPainelIndicadores } from "./actions";
import { PainelClient } from "./painel-client";
import { mesAtualEmBrasilia } from "@/lib/datas";

export const dynamic = "force-dynamic";

export default async function PainelIndicadoresPage() {
  const resultado = await getPainelIndicadores();
  if (!resultado.success) {
    return (
      <div className="p-8 text-center text-red-600 dark:text-red-400">
        <h2 className="text-xl font-bold">Erro ao carregar o painel</h2>
        <p>{resultado.error}</p>
      </div>
    );
  }
  return <PainelClient dados={resultado.data} anoAtual={mesAtualEmBrasilia().ano} />;
}
