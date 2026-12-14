"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minimize2, Pause, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { PainelDados } from "@/lib/indicadores-painel";
import {
  Anel,
  Cartao,
  CartaoKpi,
  COR,
  Colunas,
  fmt,
  Linhas,
  PALETA,
  Ranking,
  Rosca,
} from "./graficos";

const MN = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MF = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];

type Aba = "exec" | "at" | "ou" | "pv";
const ABAS: [Aba, string][] = [
  ["exec", "Visão Executiva"],
  ["at", "Atendimento Especializado"],
  ["ou", "Ouvidoria da Mulher"],
  ["pv", "Prevenção e Ações Territoriais"],
];
const OUVIDORIA: [string, string, string][] = [
  ["Informação", "oi", COR.azul],
  ["Solicitação", "os", COR.laranja],
  ["Denúncia", "od", COR.vermelho],
  ["Reclamação", "orc", COR.magenta],
  ["Elogio", "oe", COR.verde],
  ["Sugestão", "osg", COR.roxo],
];
const PREVENCAO = ["ev", "esp", "pal", "tj", "cur", "ri", "esc"];
/** Valor do filtro de ano para "todos os anos". */
const TODOS = -1;
/** No telão, as abas se alternam sozinhas neste intervalo. */
const GIRO_TELAO_MS = 20_000;

export function PainelClient({ dados, anoAtual }: { dados: PainelDados; anoAtual: number }) {
  const anos = useMemo(() => (dados.anos.length ? dados.anos : [anoAtual]), [dados.anos, anoAtual]);
  const [ano, setAno] = useState<number>(anos.includes(anoAtual) ? anoAtual : anos[anos.length - 1]);
  const [mes, setMes] = useState(-1); // -1 = todos; 0..11
  const [aba, setAba] = useState<Aba>("exec");
  const [tocando, setTocando] = useState(false);
  const raiz = useRef<HTMLDivElement>(null);
  const [telao, setTelao] = useState(false);
  const [girando, setGirando] = useState(true);
  const [zoom, setZoom] = useState(1);

  // Telão: tela cheia do navegador, sem o menu do SIGMA, ampliado para a
  // largura da tela e com as abas se alternando. Esc (ou o botão) sai.
  const entrarNoTelao = () => {
    setTelao(true);
    setGirando(true);
    raiz.current?.requestFullscreen?.().catch(() => {
      /* navegador sem tela cheia: segue no modo ampliado dentro da janela */
    });
  };
  const sairDoTelao = () => {
    setTelao(false);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  useEffect(() => {
    const aoMudar = () => {
      if (!document.fullscreenElement) setTelao(false);
    };
    document.addEventListener("fullscreenchange", aoMudar);
    return () => document.removeEventListener("fullscreenchange", aoMudar);
  }, []);
  useEffect(() => {
    if (!telao) return;
    const medir = () => setZoom(Math.min(2.2, Math.max(1, window.innerWidth / 1240)));
    medir();
    const sair = (e: KeyboardEvent) => e.key === "Escape" && setTelao(false);
    window.addEventListener("resize", medir);
    window.addEventListener("keydown", sair);
    return () => {
      window.removeEventListener("resize", medir);
      window.removeEventListener("keydown", sair);
    };
  }, [telao]);
  useEffect(() => {
    if (!telao || !girando) return;
    const t = setInterval(() => {
      setAba((a) => ABAS[(ABAS.findIndex(([k]) => k === a) + 1) % ABAS.length][0]);
    }, GIRO_TELAO_MS);
    return () => clearInterval(t);
  }, [telao, girando]);

  // "Reproduzir meses": avança um mês a cada 1,6 s.
  useEffect(() => {
    if (!tocando) return;
    const t = setInterval(() => setMes((m) => (m + 1) % 12), 1600);
    return () => clearInterval(t);
  }, [tocando]);

  const anosSel = useMemo(() => (ano === TODOS ? anos : [ano]), [ano, anos]);
  const multi = anosSel.length > 1;

  const api = useMemo(() => {
    const serie = (id: string): number[] =>
      anosSel.flatMap((a) => dados.series[id]?.[a] ?? Array(12).fill(0));
    const V = (id: string) => serie(id).reduce((s, x, i) => s + (mes < 0 || i % 12 === mes ? x : 0), 0);
    const soma = (ids: string[]) => ids.reduce((s, id) => s + V(id), 0);
    const agrupa = (ids: string[]) => serie(ids[0]).map((_, i) => ids.reduce((s, id) => s + serie(id)[i], 0));
    const rotulos = multi
      ? anosSel.flatMap((a) => MN.map((m) => `${m}/${String(a).slice(2)}`))
      : MN;
    const sel = (i: number) => mes >= 0 && i % 12 === mes;
    // Atendimento CRAM: mulheres atendidas quando há; senão (2025, COPDIM) a soma
    // dos atendimentos técnicos, como no painel original.
    const alcanceAtend = serie("mul").map((m, i) =>
      (m > 0 ? m : serie("psi")[i] + serie("soc")[i] + serie("jur")[i]) + serie("rcp")[i],
    );
    const ouvidoria = agrupa(OUVIDORIA.map((o) => o[1]));
    const prevencao = agrupa(PREVENCAO);
    const filtraMes = (arr: number[]) => arr.reduce((s, x, i) => s + (mes < 0 || i % 12 === mes ? x : 0), 0);
    return { serie, V, soma, agrupa, rotulos, sel, alcanceAtend, ouvidoria, prevencao, filtraMes };
  }, [dados, anosSel, mes, multi]);

  const periodo =
    (mes < 0 ? "Todos os meses" : MF[mes]) + " · " + (ano === TODOS ? anos.join(" e ") : String(ano));
  const cliqueMes = (i: number) => {
    setTocando(false);
    setMes((m) => (m === i % 12 ? -1 : i % 12));
  };

  const acoesPeriodo = useMemo(() => {
    const g = new Map<string, number>();
    for (const a of dados.acoes) {
      if (!anosSel.includes(a.ano) || (mes >= 0 && a.mes - 1 !== mes)) continue;
      g.set(a.nome, (g.get(a.nome) ?? 0) + a.publico);
    }
    return [...g.entries()].sort((a, b) => b[1] - a[1]);
  }, [dados.acoes, anosSel, mes]);

  const Insight = ({ children }: { children: React.ReactNode }) => (
    <div className="mb-3.5 rounded-xl border-l-4 border-[#C2185B] bg-[#C2185B]/10 px-3.5 py-2.5 text-sm">💡 {children}</div>
  );
  const SEM = "Sem registros para este período. Tente outro mês ou outro ano.";

  /* ---------------- Visão executiva ---------------- */
  const renderExec = () => {
    const at = api.filtraMes(api.alcanceAtend);
    const ou = api.filtraMes(api.ouvidoria);
    const pr = api.filtraMes(api.prevencao);
    const tot = at + ou + pr;
    const arr = api.alcanceAtend.map((x, i) => x + api.ouvidoria[i] + api.prevencao[i]);
    const mi = arr.indexOf(Math.max(...arr));
    const mul = api.V("mul");
    const tec = api.soma(["psi", "soc", "jur"]);
    return (
      <>
        <Insight>
          {tot ? (
            <>
              Mês de maior alcance: <b>{api.rotulos[mi]}</b> com <b>{fmt(arr[mi])}</b> registros. Clique numa barra para
              filtrar por mês.
            </>
          ) : (
            SEM
          )}
        </Insight>
        <section className="grid grid-cols-[repeat(auto-fit,minmax(165px,1fr))] gap-3">
          <CartaoKpi rotulo="Pessoas alcançadas" valor={tot} sub="Participações + atendimentos + manifestações" cor={COR.roxo} icone="👥" />
          <CartaoKpi rotulo="Mulheres atendidas no CRAM" valor={mul || null} sub={mul ? "CRAM" : "Sem registro no período"} cor={COR.magenta} icone="💜" />
          <CartaoKpi rotulo="Manifestações na Ouvidoria" valor={ou} sub="Ouvidoria da Mulher" cor={COR.azul} icone="📣" />
          <CartaoKpi rotulo="Participantes em ações e eventos" valor={api.V("ev")} sub="Eventos, feiras e mobilizações" cor={COR.laranja} icone="🎪" />
          <CartaoKpi rotulo="Procedimentos por mulher no CRAM" valor={mul ? tec / mul : null} sub="Psicológico + social + jurídico" cor={COR.verde} icone="📊" decimais={2} />
        </section>
        <section className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
          <Cartao titulo="Volume por macroeixo">
            <Ranking
              itens={[
                ["Atendimento Especializado", at, COR.magenta],
                ["Ouvidoria da Mulher", ou, COR.azul],
                ["Prevenção e Mobilização", pr, COR.laranja],
              ]}
            />
          </Cartao>
          <Cartao titulo="Maiores eventos" sub={periodo}>
            <Ranking itens={acoesPeriodo.slice(0, 6).map(([n, v], i) => [n, v, PALETA[i]])} />
          </Cartao>
        </section>
        <Cartao className="mt-3.5" titulo="Evolução mensal de pessoas alcançadas" sub="Clique na barra para ver o mês nas outras abas">
          <Colunas rotulos={api.rotulos} valores={arr} cor={COR.roxo} ativo={api.sel} onClique={cliqueMes} />
        </Cartao>
      </>
    );
  };

  /* ---------------- Atendimento especializado ---------------- */
  const renderAt = () => {
    const tt = api.soma(["psi", "soc", "jur"]);
    const mul = api.V("mul");
    const anoRef = ano === TODOS ? anos[anos.length - 1] : ano;
    const s = (id: string) => dados.series[id]?.[anoRef] ?? Array(12).fill(0);
    const razao = s("mul").map((m, i) => (m ? (s("psi")[i] + s("soc")[i] + s("jur")[i]) / m : 0));
    return (
      <>
        <Insight>
          {tt ? (
            <>
              Total de <b>{fmt(tt)}</b> atendimentos técnicos no período. Passe o mouse sobre o gráfico para ver cada mês.
              {!mul && " Sem contagem de mulheres atendidas neste período (em 2025 os dados são do COPDIM)."}
            </>
          ) : (
            SEM
          )}
        </Insight>
        <section className="grid grid-cols-[repeat(auto-fit,minmax(165px,1fr))] gap-3">
          <CartaoKpi rotulo="Mulheres atendidas" valor={mul || null} sub="CRAM" cor={COR.magenta} icone="💜" />
          <CartaoKpi rotulo="Atend. psicológicos" valor={api.V("psi")} cor={COR.roxo} icone="🧠" />
          <CartaoKpi rotulo="Atend. sociais" valor={api.V("soc")} cor={COR.azul} icone="🤝" />
          <CartaoKpi rotulo="Atend. jurídicos" valor={api.V("jur")} cor={COR.laranja} icone="⚖️" />
          <CartaoKpi rotulo="Buscas ativas" valor={api.V("bus")} cor={COR.verde} icone="🔎" />
          <CartaoKpi rotulo="Participantes em rodas" valor={api.V("rcp")} sub={`${fmt(api.V("rc"))} rodas realizadas`} cor={COR.vermelho} icone="💬" />
        </section>
        <Cartao className="mt-3.5" titulo="Evolução mensal dos atendimentos" sub="Psicológico, social e jurídico">
          <Linhas
            rotulos={api.rotulos}
            ativo={api.sel}
            onClique={cliqueMes}
            series={[
              { nome: "Psicológicos", cor: COR.roxo, dados: api.serie("psi") },
              { nome: "Sociais", cor: COR.azul, dados: api.serie("soc") },
              { nome: "Jurídicos", cor: COR.laranja, dados: api.serie("jur") },
            ]}
          />
        </Cartao>
        <section className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
          <Cartao titulo="Procedimentos por mulher" sub={periodo}>
            <div className="flex flex-wrap items-center gap-4">
              <Anel valor={mul ? tt / mul : null} cor={COR.magenta} />
              <p className="min-w-40 flex-1 text-sm text-muted-foreground">
                Média de atendimentos técnicos (psicológico + social + jurídico) por mulher atendida no CRAM.
              </p>
            </div>
          </Cartao>
          <Cartao titulo="Procedimentos por mulher, mês a mês" sub={`CRAM ${anoRef} · clique para filtrar`}>
            <Colunas rotulos={MN} valores={razao} cor={COR.magenta} ativo={(i) => mes === i} decimais={2} onClique={cliqueMes} />
          </Cartao>
        </section>
      </>
    );
  };

  /* ---------------- Ouvidoria ---------------- */
  const renderOu = () => {
    const tot = api.filtraMes(api.ouvidoria);
    // Série histórica: todos os anos, do primeiro ao último mês com registro.
    const completa = anos.flatMap((a) => MN.map((m, i) => ({ a, i, r: `${m}/${String(a).slice(2)}`, v: OUVIDORIA.reduce((s, o) => s + (dados.series[o[1]]?.[a]?.[i] ?? 0), 0) })));
    const ini = completa.findIndex((x) => x.v > 0);
    const fim = completa.length - 1 - [...completa].reverse().findIndex((x) => x.v > 0);
    const hist = ini >= 0 ? completa.slice(ini, fim + 1) : [];
    const valores = hist.map((x) => x.v);
    const pk = valores.indexOf(Math.max(0, ...valores));
    const pc = (v: number) => (tot ? `${fmt((v / tot) * 100, 1)}% do total` : "");
    return (
      <>
        <Insight>
          {tot ? (
            <>
              {hist[pk] && (
                <>
                  Pico histórico: <b>{MF[hist[pk].i]}/{hist[pk].a}</b> com <b>{fmt(valores[pk])}</b> manifestações.{" "}
                </>
              )}
              Passe o mouse sobre a legenda para destacar cada tipo.
            </>
          ) : (
            SEM
          )}
        </Insight>
        <section className="grid grid-cols-[repeat(auto-fit,minmax(165px,1fr))] gap-3">
          <CartaoKpi rotulo="Total de manifestações" valor={tot} sub={periodo} cor={COR.azul} icone="📣" />
          <CartaoKpi rotulo="Informações" valor={api.V("oi")} sub={pc(api.V("oi"))} cor={COR.azul} icone="ℹ️" />
          <CartaoKpi rotulo="Solicitações" valor={api.V("os")} sub={pc(api.V("os"))} cor={COR.laranja} icone="📝" />
          <CartaoKpi rotulo="Denúncias" valor={api.V("od")} sub={pc(api.V("od"))} cor={COR.vermelho} icone="🚨" />
          <CartaoKpi
            rotulo={hist[pk] ? `Pico (${hist[pk].r})` : "Pico mensal"}
            valor={valores.length ? valores[pk] : null}
            sub="Maior volume mensal"
            cor={COR.magenta}
            icone="📈"
          />
        </section>
        <section className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
          <Cartao titulo="Distribuição por tipo" sub={periodo}>
            {tot ? (
              <Rosca
                total={tot}
                rotuloTotal="manifestações"
                itens={OUVIDORIA.map(([n, id, c]) => [n, api.V(id), c] as [string, number, string]).filter((x) => x[1] > 0)}
              />
            ) : (
              <p className="text-sm text-muted-foreground">Sem registros.</p>
            )}
          </Cartao>
          <Cartao titulo="Série histórica" sub="Clique para filtrar o mês · barra laranja = pico">
            <Colunas
              rotulos={hist.map((x) => x.r)}
              valores={valores}
              cor={COR.azul}
              pico={pk}
              ativo={(i) => mes >= 0 && hist[i].i === mes && (ano === TODOS || ano === hist[i].a)}
              onClique={(i) => {
                setTocando(false);
                const alvo = hist[i];
                if (mes === alvo.i && ano === alvo.a) setMes(-1);
                else {
                  setAno(alvo.a);
                  setMes(alvo.i);
                }
              }}
            />
          </Cartao>
        </section>
      </>
    );
  };

  /* ---------------- Prevenção ---------------- */
  const renderPv = () => {
    const total = api.soma(PREVENCAO);
    const destaques = acoesPeriodo.slice(0, 2);
    return (
      <>
        <Insight>{total ? <><b>{fmt(total)}</b> participações em ações de prevenção e mobilização ({periodo}).</> : SEM}</Insight>
        <section className="grid grid-cols-[repeat(auto-fit,minmax(165px,1fr))] gap-3">
          <CartaoKpi rotulo="Ações nas escolas" valor={api.V("esp")} sub={`${fmt(api.V("esn"))} escolas · ${fmt(api.V("esl"))} palestras`} cor={COR.magenta} icone="🏫" />
          <CartaoKpi rotulo="Palestras institucionais" valor={api.V("pal")} sub={`${fmt(api.V("pn"))} palestras · empresas e órgãos`} cor={COR.roxo} icone="🎤" />
          <CartaoKpi rotulo="Tamo Junto" valor={api.V("tj")} sub={`${fmt(api.V("tjn"))} edições`} cor={COR.azul} icone="🤝" />
          <CartaoKpi rotulo="Cursos e oficinas" valor={api.V("cur")} sub={`${fmt(api.V("cun"))} turmas · participantes`} cor={COR.laranja} icone="🧵" />
          <CartaoKpi rotulo="Escutas e rodas" valor={api.V("esc") + api.V("ri")} sub={`${fmt(api.V("esc"))} escutas · ${fmt(api.V("ri"))} em rodas`} cor={COR.verde} icone="👂" />
          <CartaoKpi rotulo="Ações e eventos" valor={api.V("ev")} sub={`${fmt(api.V("evn"))} ações · feiras, festas e mobilizações`} cor={COR.vermelho} icone="🎪" />
        </section>
        {destaques.length > 0 && (
          <div className="mt-3.5 grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
            {destaques.map(([nome, v], i) => (
              <div
                key={nome}
                className="rounded-2xl p-4 text-white"
                style={{ background: `linear-gradient(120deg, ${i ? COR.azul : COR.magenta}, ${i ? COR.roxo : COR.laranja})` }}
              >
                <small className="opacity-90">{i ? "🏅" : "🔥"} {nome}</small>
                <b className="block text-3xl">{fmt(v)}</b>
                <small className="opacity-90">participantes no período</small>
              </div>
            ))}
          </div>
        )}
        <section className="mt-3.5 grid gap-3.5 lg:grid-cols-2">
          <Cartao titulo="Ranking das ações de maior alcance" sub={periodo}>
            <Ranking itens={acoesPeriodo.slice(0, 8).map(([n, v], i) => [n, v, PALETA[i % 8]])} />
          </Cartao>
          <Cartao titulo="Evolução mensal da mobilização" sub="Clique na barra para filtrar o mês">
            <Colunas rotulos={api.rotulos} valores={api.prevencao} cor={COR.laranja} ativo={api.sel} onClique={cliqueMes} />
          </Cartao>
        </section>
      </>
    );
  };

  return (
    <div
      ref={raiz}
      className={
        telao
          ? "fixed inset-0 z-[100] overflow-auto bg-background"
          : "mx-auto max-w-6xl p-4 md:p-6"
      }
    >
      <div
        className={telao ? "mx-auto max-w-6xl space-y-3.5 p-4" : "space-y-3.5"}
        style={telao ? { zoom } : undefined}
      >
      <header className="overflow-hidden rounded-2xl bg-gradient-to-r from-[#6B2D5B] to-[#C2185B] p-4 text-white shadow">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1">
            <h1 className="text-lg font-bold">Painel de Indicadores</h1>
            <p className="text-xs opacity-90">Políticas públicas para mulheres · Exibindo: {periodo}</p>
          </div>
          {telao ? (
            <>
              <Button size="sm" variant="secondary" onClick={() => setGirando((g) => !g)}>
                {girando ? <Pause className="mr-1 h-4 w-4" /> : <Play className="mr-1 h-4 w-4" />}
                {girando ? "Parar giro das abas" : "Girar abas"}
              </Button>
              <Button size="sm" variant="secondary" onClick={sairDoTelao} title="Sair do telão (Esc)">
                <Minimize2 className="mr-1 h-4 w-4" />
                Sair
              </Button>
            </>
          ) : (
            <>
              <Button asChild size="sm" variant="secondary">
                <Link href="/relatorios/lancamentos">Lançar mês</Link>
              </Button>
              <Button
                size="sm"
                variant="secondary"
                onClick={entrarNoTelao}
                title="Exibir em tela cheia, para telão ou TV"
                aria-label="Modo telão (tela cheia)"
              >
                <Maximize2 className="mr-1 h-4 w-4" />
                Telão
              </Button>
            </>
          )}
        </div>
        <nav className="mt-3 flex gap-1.5 overflow-x-auto" aria-label="Abas do painel">
          {ABAS.map(([k, rotulo]) => (
            <button
              key={k}
              type="button"
              onClick={() => setAba(k)}
              aria-pressed={aba === k}
              className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm transition ${
                aba === k ? "bg-white font-bold text-[#6B2D5B]" : "bg-white/15 hover:bg-white/25"
              }`}
            >
              {rotulo}
            </button>
          ))}
        </nav>
      </header>

      <section className="grid gap-2.5 rounded-2xl bg-card p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center gap-2">
          <b className="min-w-14 text-xs text-muted-foreground">Período</b>
          <div className="flex rounded-xl bg-[#C2185B]/10 p-0.5">
            {[...anos.map((a) => [a, String(a)] as [number, string]), ...(anos.length > 1 ? [[TODOS, "Todos"] as [number, string]] : [])].map(
              ([v, r]) => (
                <button
                  key={v}
                  type="button"
                  onClick={() => setAno(v)}
                  aria-pressed={ano === v}
                  className={`rounded-lg px-3.5 py-1.5 text-sm transition ${ano === v ? "bg-[#6B2D5B] font-bold text-white" : ""}`}
                >
                  {r}
                </button>
              ),
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <b className="min-w-14 text-xs text-muted-foreground">Mês</b>
          <div className="flex flex-1 gap-1.5 overflow-x-auto p-0.5">
            {["Todos", ...MN].map((m, i) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setTocando(false);
                  setMes(i - 1);
                }}
                aria-pressed={mes === i - 1}
                className={`whitespace-nowrap rounded-lg px-3 py-1 text-sm transition hover:-translate-y-0.5 ${
                  mes === i - 1 ? "bg-[#C2185B] font-bold text-white shadow" : "bg-[#C2185B]/10"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              if (tocando) setTocando(false);
              else {
                setMes(0);
                setTocando(true);
              }
            }}
            className="rounded-lg bg-[#E67E22] px-3.5 py-1.5 text-sm font-semibold text-white"
          >
            {tocando ? "⏸ Pausar" : "▶ Reproduzir meses"}
          </button>
        </div>
      </section>

      <div key={aba}>
        {aba === "exec" && renderExec()}
        {aba === "at" && renderAt()}
        {aba === "ou" && renderOu()}
        {aba === "pv" && renderPv()}
      </div>

      <footer className="pb-4 text-center text-xs text-muted-foreground">
        Fontes: lançamentos mensais (CRAM, Ouvidoria e histórico das planilhas 2025–2026) e Agenda Institucional.
        Meses sem lançamento são calculados pela Agenda. &ldquo;Pessoas alcançadas&rdquo; soma participações,
        atendimentos e manifestações — não são pessoas únicas.
      </footer>
      </div>
    </div>
  );
}
