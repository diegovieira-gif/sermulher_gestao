"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2, AlertCircle, Send } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { DIAS_SEMANA, FREQUENCIAS, type Frequencia } from "@/lib/indicadores-envio";
import { enviarTeste, salvarEnvio, type TelaEnvio } from "./actions";

const select = "h-9 rounded-md border bg-background px-2 text-sm";

export function EnvioClient({ inicial }: { inicial: TelaEnvio }) {
  const c = inicial.config;
  const [ativo, setAtivo] = useState(c.ativo);
  const [frequencia, setFrequencia] = useState<Frequencia>(c.frequencia);
  const [hora, setHora] = useState(c.hora);
  const [diaSemana, setDiaSemana] = useState(c.dia_semana);
  const [diaMes, setDiaMes] = useState(c.dia_mes);
  const [salvando, startSalvar] = useTransition();
  const [testando, startTeste] = useTransition();

  const salvar = () =>
    startSalvar(async () => {
      const r = await salvarEnvio({ ativo, frequencia, hora, dia_semana: diaSemana, dia_mes: diaMes });
      if (r.success) toast.success(ativo ? "Envio automático salvo e ligado." : "Configuração salva (envio desligado).");
      else toast.error(r.error);
    });
  const teste = () =>
    startTeste(async () => {
      const r = await enviarTeste();
      if (r.success) toast.success(r.data);
      else toast.error(r.error);
    });

  const quando =
    frequencia === "diaria" ? "todo dia"
    : frequencia === "semanal" ? `toda ${DIAS_SEMANA[diaSemana].toLowerCase()}`
    : frequencia === "quinzenal" ? "nos dias 1 e 16"
    : `todo dia ${diaMes}`;
  const recebem = inicial.destinatarios.filter((d) => !d.pendencia).length;

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-4 md:p-6">
      <header>
        <h1 className="text-xl font-bold text-[#6B2D5B] dark:text-[#e39bd0]">Envio dos indicadores por WhatsApp</h1>
        <p className="text-sm text-muted-foreground">
          Os administradores recebem o resumo do último mês fechado, com a imagem do painel. A frequência vale para todos.
        </p>
      </header>

      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <section className="space-y-4 rounded-2xl bg-card p-5 shadow-sm">
            <label className="flex items-center justify-between gap-3">
              <span>
                <b>Envio automático</b>
                <small className="block text-muted-foreground">
                  {ativo ? `Ligado: ${quando}, a partir das ${hora}h.` : "Desligado: nada é enviado sozinho."}
                </small>
              </span>
              <Switch checked={ativo} onCheckedChange={setAtivo} aria-label="Ligar o envio automático" />
            </label>

            <div className="flex flex-wrap items-end gap-4">
              <label className="grid gap-1 text-sm">
                Frequência
                <select className={select} value={frequencia} onChange={(e) => setFrequencia(e.target.value as Frequencia)}>
                  {FREQUENCIAS.map((f) => (
                    <option key={f.valor} value={f.valor}>{f.rotulo}</option>
                  ))}
                </select>
              </label>
              {frequencia === "semanal" && (
                <label className="grid gap-1 text-sm">
                  Dia da semana
                  <select className={select} value={diaSemana} onChange={(e) => setDiaSemana(Number(e.target.value))}>
                    {DIAS_SEMANA.map((d, i) => (
                      <option key={d} value={i}>{d}</option>
                    ))}
                  </select>
                </label>
              )}
              {frequencia === "mensal" && (
                <label className="grid gap-1 text-sm">
                  Dia do mês
                  <select className={select} value={diaMes} onChange={(e) => setDiaMes(Number(e.target.value))}>
                    {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </label>
              )}
              <label className="grid gap-1 text-sm">
                Horário
                <select className={select} value={hora} onChange={(e) => setHora(Number(e.target.value))}>
                  {Array.from({ length: 24 }, (_, i) => i).map((h) => (
                    <option key={h} value={h}>{String(h).padStart(2, "0")}:00</option>
                  ))}
                </select>
              </label>
              <Button onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</Button>
            </div>
            <p className="text-xs text-muted-foreground">
              O conteúdo é sempre o último mês fechado — no envio mensal, escolha um dia que dê tempo de lançar o CRAM e a
              Ouvidoria em Lançamento mensal.
            </p>
            {c.ultimo_resultado && (
              <p className="rounded-lg bg-muted p-2 text-xs">
                <b>Último envio automático:</b> {c.ultimo_resultado}
              </p>
            )}
          </section>

          <section className="rounded-2xl bg-card p-5 shadow-sm">
            <h2 className="mb-1 font-semibold text-[#6B2D5B] dark:text-[#e39bd0]">Quem recebe ({recebem} de {inicial.destinatarios.length})</h2>
            <p className="mb-3 text-xs text-muted-foreground">
              Administradores ativos com o WhatsApp cadastrado e autorizado em Meu Perfil.
            </p>
            <ul className="divide-y text-sm">
              {inicial.destinatarios.map((d) => (
                <li key={d.id} className="flex items-center justify-between gap-2 py-2">
                  <span className="flex items-center gap-2">
                    {d.pendencia ? <AlertCircle className="h-4 w-4 text-amber-500" /> : <CheckCircle2 className="h-4 w-4 text-green-600" />}
                    {d.nome}
                  </span>
                  <span className="text-xs text-muted-foreground">{d.pendencia ?? "recebe"}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="rounded-2xl bg-card p-5 shadow-sm">
            <h2 className="mb-2 font-semibold text-[#6B2D5B] dark:text-[#e39bd0]">Texto da mensagem</h2>
            <pre className="whitespace-pre-wrap rounded-lg bg-muted p-3 font-sans text-sm">{inicial.texto}</pre>
          </section>
        </div>

        <aside className="space-y-3">
          <div className="rounded-2xl bg-card p-3 shadow-sm">
            {/* eslint-disable-next-line @next/next/no-img-element -- PNG gerado na hora pela rota de prévia */}
            <img src="/relatorios/envio/previa" alt="Prévia da imagem enviada no WhatsApp" className="w-full rounded-lg" />
          </div>
          <Button onClick={teste} disabled={testando} variant="secondary" className="w-full">
            <Send className="mr-2 h-4 w-4" />
            {testando ? "Enviando…" : "Enviar teste para o meu WhatsApp"}
          </Button>
        </aside>
      </div>
    </div>
  );
}
