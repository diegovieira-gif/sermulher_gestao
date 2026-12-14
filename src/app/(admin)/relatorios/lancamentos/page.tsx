import { mesAtualEmBrasilia } from "@/lib/datas";
import { assertAccess } from "@/lib/permissions";
import { LancamentosClient } from "./lancamentos-client";

export const dynamic = "force-dynamic";

export default async function LancamentosPage() {
  await assertAccess("relatorios");
  const { ano, mes } = mesAtualEmBrasilia();
  return <LancamentosClient anoInicial={ano} mesInicial={mes} />;
}
