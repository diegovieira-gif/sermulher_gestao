"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { INDICADORES, type DefIndicador } from "@/lib/indicadores-painel";
import { getLancamentosDoAno, salvarLancamentosDoMes, type GradeLancamentos } from "../painel/actions";

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const MN = MESES.map((m) => m.slice(0, 3));

const GRUPOS: { id: DefIndicador["grupo"]; titulo: string; ajuda: string }[] = [
  {
    id: "cram",
    titulo: "Atendimento especializado (CRAM)",
    ajuda: "Totais do mês, como saem da planilha do CRAM.",
  },
  {
    id: "ouvidoria",
    titulo: "Ouvidoria da Mulher",
    ajuda: "Manifestações recebidas no mês, por tipo.",
  },
  {
    id: "prevencao",
    titulo: "Prevenção e ações (opcional)",
    ajuda:
      "Normalmente vem sozinho da Agenda (tipo do evento + campo Público). Preencha só para corrigir um mês: aí o grupo inteiro passa a usar estes números.",
  },
];

/** Só o que foi digitado no mês aberto; o resto mostra o que está gravado. */
type Rascunho = Record<string, string>;

export function LancamentosClient({ anoInicial, mesInicial }: { anoInicial: number; mesInicial: number }) {
  const [ano, setAno] = useState(anoInicial);
  const [mes, setMes] = useState(mesInicial); // 1..12
  const [grade, setGrade] = useState<GradeLancamentos | null>(null);
  const [rascunho, setRascunho] = useState<Rascunho>({});
  const [carregando, startCarregar] = useTransition();
  const [salvando, startSalvar] = useTransition();

  const carregar = useCallback(
    (a: number) =>
      startCarregar(async () => {
        const r = await getLancamentosDoAno(a);
        if (r.success) {
          setGrade(r.data);
          setRascunho({});
        } else toast.error(r.error);
      }),
    [],
  );
  useEffect(() => carregar(ano), [ano, carregar]);

  const gravado = (chave: string) => {
    const v = grade?.[chave]?.[mes - 1];
    return v === null || v === undefined ? "" : String(v);
  };
  const exibido = (chave: string) => rascunho[chave] ?? gravado(chave);
  const alterado = (chave: string) => exibido(chave) !== gravado(chave);
  const trocarMes = (m: number) => {
    setMes(m);
    setRascunho({});
  };
  const houveAlteracao = INDICADORES.some((d) => alterado(d.chave));

  const salvar = () => {
    const valores: Record<string, number | null> = {};
    for (const d of INDICADORES) {
      if (!alterado(d.chave)) continue;
      const t = exibido(d.chave).trim();
      if (t === "") {
        valores[d.chave] = null;
        continue;
      }
      const n = Number(t);
      if (!Number.isInteger(n) || n < 0) {
        toast.error(`"${d.nome}": use um número inteiro, sem pontos ou vírgulas.`);
        return;
      }
      valores[d.chave] = n;
    }
    startSalvar(async () => {
      const r = await salvarLancamentosDoMes(ano, mes, valores);
      if (r.success) {
        toast.success(`${MESES[mes - 1]}/${ano} salvo.`);
        carregar(ano);
      } else toast.error(r.error);
    });
  };

  const anos = Array.from({ length: anoInicial - 2025 + 2 }, (_, i) => 2025 + i);

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <header className="flex flex-wrap items-end gap-3">
        <div className="flex-1">
          <h1 className="text-xl font-bold text-[#6B2D5B] dark:text-[#e39bd0]">Lançamento mensal de indicadores</h1>
          <p className="text-sm text-muted-foreground">
            Para o que não tem registro um a um no SIGMA. Campo em branco = sem lançamento.
          </p>
        </div>
        <Button asChild variant="outline" size="sm">
          <Link href="/relatorios/painel">Ver o painel</Link>
        </Button>
      </header>

      <section className="flex flex-wrap items-center gap-2 rounded-2xl bg-card p-3.5 shadow-sm">
        <label className="text-xs font-semibold text-muted-foreground" htmlFor="ano-lanc">
          Ano
        </label>
        <select
          id="ano-lanc"
          value={ano}
          onChange={(e) => setAno(Number(e.target.value))}
          className="h-9 rounded-md border bg-background px-2 text-sm"
        >
          {anos.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <div className="flex flex-1 gap-1.5 overflow-x-auto p-0.5">
          {MN.map((m, i) => (
            <button
              key={m}
              type="button"
              onClick={() => trocarMes(i + 1)}
              aria-pressed={mes === i + 1}
              className={`whitespace-nowrap rounded-lg px-3 py-1 text-sm ${
                mes === i + 1 ? "bg-[#C2185B] font-bold text-white" : "bg-[#C2185B]/10"
              }`}
            >
              {m}
            </button>
          ))}
        </div>
      </section>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          salvar();
        }}
        className="space-y-4"
      >
        <div className="grid gap-4 lg:grid-cols-3">
          {GRUPOS.map((g) => (
            <fieldset key={g.id} className="rounded-2xl bg-card p-4 shadow-sm" disabled={carregando || !grade}>
              <legend className="sr-only">{g.titulo}</legend>
              <h2 className="font-semibold text-[#6B2D5B] dark:text-[#e39bd0]">{g.titulo}</h2>
              <p className="mb-3 text-xs text-muted-foreground">{g.ajuda}</p>
              <div className="space-y-2">
                {INDICADORES.filter((d) => d.grupo === g.id).map((d) => (
                  <label key={d.chave} className="flex items-center justify-between gap-2 text-sm">
                    <span className={alterado(d.chave) ? "font-semibold text-[#C2185B]" : ""}>{d.nome}</span>
                    <Input
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      className="h-8 w-24 text-right"
                      value={exibido(d.chave)}
                      onChange={(e) => setRascunho((r) => ({ ...r, [d.chave]: e.target.value }))}
                    />
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
        <div className="flex items-center justify-end gap-3">
          {houveAlteracao && <span className="text-sm text-muted-foreground">Alterações não salvas</span>}
          <Button type="submit" disabled={!houveAlteracao || salvando || carregando}>
            {salvando ? "Salvando…" : `Salvar ${MESES[mes - 1]}/${ano}`}
          </Button>
        </div>
      </form>

      <section className="overflow-x-auto rounded-2xl bg-card p-4 shadow-sm">
        <h2 className="mb-2 font-semibold text-[#6B2D5B] dark:text-[#e39bd0]">Lançado em {ano}</h2>
        {!grade ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : (
          <table className="w-full min-w-[760px] text-xs">
            <thead>
              <tr className="text-muted-foreground">
                <th className="py-1 text-left font-medium">Indicador</th>
                {MN.map((m, i) => (
                  <th key={m} className={`px-1 text-right font-medium ${mes === i + 1 ? "text-[#C2185B]" : ""}`}>
                    {m}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {INDICADORES.map((d) => (
                <tr key={d.chave} className="border-t">
                  <td className="py-1 pr-2">{d.nome}</td>
                  {grade[d.chave].map((v, i) => (
                    <td key={i} className={`px-1 text-right tabular-nums ${mes === i + 1 ? "bg-[#C2185B]/5" : ""}`}>
                      {v === null ? <span className="text-muted-foreground/50">·</span> : v.toLocaleString("pt-BR")}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
