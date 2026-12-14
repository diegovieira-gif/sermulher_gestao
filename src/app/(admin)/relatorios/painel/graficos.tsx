"use client";

/**
 * Gráficos do Painel de Indicadores — SVG e CSS puros, no desenho do painel
 * de monitoramento da secretaria (barras clicáveis, linhas com dica ao passar
 * o mouse, rosca e ranking). Sem biblioteca: leves, imprimíveis e no tema.
 */

import { useEffect, useRef, useState } from "react";

export const COR = {
  roxo: "#6B2D5B",
  magenta: "#C2185B",
  laranja: "#E67E22",
  azul: "#1A5276",
  verde: "#27AE60",
  vermelho: "#E74C3C",
};
export const PALETA = [COR.roxo, COR.magenta, COR.laranja, COR.azul, COR.verde, COR.vermelho, "#8E44AD", "#16A085"];

export const fmt = (v: number, d = 0) =>
  v.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

/** Número que sobe até o valor ao aparecer (respeita "reduzir movimento"). */
export function NumeroAnimado({ valor, decimais = 0 }: { valor: number; decimais?: number }) {
  const [atual, setAtual] = useState(valor);
  const anterior = useRef(0);
  useEffect(() => {
    const reduzir = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const duracao = reduzir ? 0 : 800;
    const de = anterior.current;
    const t0 = performance.now();
    let raf = 0;
    const passo = (t: number) => {
      const k = duracao ? Math.min(1, (t - t0) / duracao) : 1;
      setAtual(de + (valor - de) * (1 - Math.pow(1 - k, 3)));
      if (k < 1) raf = requestAnimationFrame(passo);
      else anterior.current = valor;
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [valor]);
  return <>{fmt(atual, decimais)}</>;
}

export function CartaoKpi({
  rotulo,
  valor,
  sub,
  cor,
  icone,
  decimais = 0,
}: {
  rotulo: string;
  valor: number | null;
  sub?: string;
  cor: string;
  icone: string;
  decimais?: number;
}) {
  return (
    <article
      className="relative rounded-2xl border-t-4 bg-card p-4 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
      style={{ borderTopColor: cor }}
    >
      <span className="absolute right-3 top-2.5 text-xl" aria-hidden>
        {icone}
      </span>
      <small className="block pr-7 text-xs font-semibold text-muted-foreground">{rotulo}</small>
      <strong className="my-1 block text-3xl font-extrabold leading-tight tabular-nums" style={{ color: cor }}>
        {valor === null ? "—" : <NumeroAnimado valor={valor} decimais={decimais} />}
      </strong>
      {sub && <em className="text-xs not-italic text-muted-foreground">{sub}</em>}
    </article>
  );
}

export function Cartao({ titulo, sub, children, className = "" }: { titulo: string; sub?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`min-w-0 rounded-2xl bg-card p-5 shadow-sm ${className}`}>
      <h3 className="mb-3 font-semibold text-[#6B2D5B] dark:text-[#e39bd0]">
        {titulo}
        {sub && <small className="block text-xs font-normal text-muted-foreground">{sub}</small>}
      </h3>
      {children}
    </section>
  );
}

/** Barras verticais; clicar numa barra filtra o mês. */
export function Colunas({
  rotulos,
  valores,
  cor,
  ativo,
  pico,
  decimais = 0,
  onClique,
}: {
  rotulos: string[];
  valores: number[];
  cor: string;
  ativo: (i: number) => boolean;
  pico?: number;
  decimais?: number;
  onClique: (i: number) => void;
}) {
  const max = Math.max(1, ...valores);
  const algumAtivo = valores.some((_, i) => ativo(i));
  return (
    <div className="overflow-x-auto">
      <div className="flex h-56 items-end gap-1.5" style={{ minWidth: valores.length * 30 }}>
        {valores.map((v, i) => {
          const on = ativo(i);
          return (
            <button
              key={i}
              type="button"
              onClick={() => onClique(i)}
              title={`${rotulos[i]}: ${fmt(v, decimais)}`}
              className="group flex h-full min-w-0 flex-1 flex-col items-center justify-end"
            >
              <i className="mb-0.5 text-[10px] not-italic text-foreground">{v ? fmt(v, decimais) : ""}</i>
              <b
                className="block w-full origin-bottom animate-[cresce_.7s_both] rounded-t-md transition group-hover:brightness-110"
                style={{
                  height: `${(v / max) * 100}%`,
                  minHeight: 3,
                  background: pico === i ? COR.laranja : cor,
                  opacity: algumAtivo && !on ? 0.35 : 1,
                  boxShadow: on ? `0 0 0 2px ${COR.magenta}` : undefined,
                  animationDelay: `${i * 25}ms`,
                }}
              />
              {/* "Nov/25" vira "Nov" em cima de "25": cabe na largura da barra. */}
              <span className="mt-1 flex flex-col items-center text-[10px] leading-tight text-muted-foreground">
                {rotulos[i].split("/").map((parte, k) => (
                  <span key={k} className={k ? "opacity-70" : undefined}>
                    {parte}
                  </span>
                ))}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** Linhas com faixa do mês selecionado e dica ao passar o mouse. */
export function Linhas({
  rotulos,
  series,
  ativo,
  onClique,
}: {
  rotulos: string[];
  series: { nome: string; cor: string; dados: number[] }[];
  ativo: (i: number) => boolean;
  onClique: (i: number) => void;
}) {
  const W = 620, H = 230, P = 30, n = rotulos.length;
  const max = Math.max(1, ...series.flatMap((s) => s.dados));
  const X = (i: number) => P + (i * (W - 2 * P)) / Math.max(1, n - 1);
  const Y = (v: number) => H - 26 - (v / max) * (H - 50);
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const indice = (clientX: number) => {
    const b = ref.current!.getBoundingClientRect();
    const x = ((clientX - b.left) / b.width) * W;
    return Math.max(0, Math.min(n - 1, Math.round((x - P) / ((W - 2 * P) / Math.max(1, n - 1)))));
  };
  return (
    <div>
      <div className="relative">
        <svg
          ref={ref}
          viewBox={`0 0 ${W} ${H}`}
          className="block h-auto w-full cursor-pointer"
          onPointerMove={(e) => setHover(indice(e.clientX))}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => onClique(indice(e.clientX))}
          role="img"
          aria-label={`Gráfico de linhas: ${series.map((s) => s.nome).join(", ")}`}
        >
          {[0, 0.5, 1].map((k) => (
            <g key={k}>
              <line x1={P} x2={W - P} y1={Y(max * k)} y2={Y(max * k)} className="stroke-border" />
              <text x={0} y={Y(max * k) + 3} className="fill-muted-foreground text-[10px]">
                {fmt(max * k)}
              </text>
            </g>
          ))}
          {rotulos.map((_, i) =>
            ativo(i) ? (
              <rect key={i} x={X(i) - 14} y={10} width={28} height={H - 36} rx={8} fill="rgba(194,24,91,.1)" />
            ) : null,
          )}
          {series.map((s) => (
            <g key={s.nome}>
              <path
                d={s.dados.map((v, i) => `${i ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join("")}
                fill="none"
                stroke={s.cor}
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
                pathLength={1}
                strokeDasharray={1}
                className="animate-[traca_1.3s_forwards]"
                style={{ strokeDashoffset: 1 }}
              />
              {s.dados.map((v, i) => (
                <circle key={i} cx={X(i)} cy={Y(v)} r={3.5} fill={s.cor} />
              ))}
            </g>
          ))}
          {rotulos.map((r, i) => (
            <text key={i} x={X(i)} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[10px]">
              {r}
            </text>
          ))}
          {hover !== null && <line x1={X(hover)} x2={X(hover)} y1={10} y2={H - 26} stroke={COR.magenta} />}
        </svg>
        {hover !== null && (
          <div
            className="pointer-events-none absolute top-0 -translate-x-1/2 whitespace-nowrap rounded-lg border bg-card px-2.5 py-1.5 text-xs shadow"
            style={{ left: `${Math.max(14, Math.min(86, (X(hover) / W) * 100))}%` }}
          >
            <b>{rotulos[hover]}</b>
            {series.map((s) => (
              <div key={s.nome}>
                <span style={{ color: s.cor }}>●</span> {s.nome}: <b>{fmt(s.dados[hover])}</b>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="mt-2 flex flex-wrap gap-3.5 text-xs">
        {series.map((s) => (
          <span key={s.nome}>
            <i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: s.cor }} />
            {s.nome}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Rosca com destaque ao passar o mouse pela legenda. */
export function Rosca({ itens, total, rotuloTotal }: { itens: [string, number, string][]; total: number; rotuloTotal: string }) {
  const [destaque, setDestaque] = useState(-1);
  const R = 70, C = 2 * Math.PI * R;
  const comprimentos = itens.map(([, v]) => (v / total) * C);
  const inicios = comprimentos.map((_, i) => comprimentos.slice(0, i).reduce((a, b) => a + b, 0));
  return (
    <div className="flex flex-wrap items-center justify-center gap-5">
      <svg viewBox="0 0 200 200" className="w-48 flex-none" role="img" aria-label={`${rotuloTotal}: ${fmt(total)}`}>
        {itens.map(([, , cor], i) => {
          const l = comprimentos[i];
          return (
            <circle
              key={i}
              r={R}
              cx={100}
              cy={100}
              fill="none"
              stroke={cor}
              strokeWidth={destaque === i ? 32 : 26}
              strokeDasharray={`${l} ${C - l}`}
              strokeDashoffset={-inicios[i]}
              transform="rotate(-90 100 100)"
              style={{ opacity: destaque >= 0 && destaque !== i ? 0.25 : 1, transition: ".2s" }}
            />
          );
        })}
        <text x={100} y={104} textAnchor="middle" className="fill-foreground text-2xl font-bold">
          {destaque < 0 ? fmt(total) : `${fmt((itens[destaque][1] / total) * 100, 1)}%`}
        </text>
        <text x={100} y={122} textAnchor="middle" className="fill-muted-foreground text-[10px]">
          {destaque < 0 ? rotuloTotal : itens[destaque][0]}
        </text>
      </svg>
      <div className="min-w-52 flex-1">
        {itens.map(([nome, v, cor], i) => (
          <div
            key={nome}
            onMouseEnter={() => setDestaque(i)}
            onMouseLeave={() => setDestaque(-1)}
            className="flex justify-between gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted"
          >
            <span>
              <i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: cor }} />
              {nome}
            </span>
            <b>
              {fmt((v / total) * 100, 1)}% <small className="font-normal text-muted-foreground">({fmt(v)})</small>
            </b>
          </div>
        ))}
      </div>
    </div>
  );
}

export function Ranking({ itens }: { itens: [string, number, string][] }) {
  if (!itens.length) return <p className="text-sm text-muted-foreground">Sem registros.</p>;
  const max = Math.max(1, ...itens.map((x) => x[1]));
  return (
    <div>
      {itens.map(([nome, v, cor], i) => (
        <div key={nome + i} className="mb-3 flex items-center gap-2.5" title={`${nome}: ${fmt(v)}`}>
          <em className="grid h-6 w-6 flex-none place-items-center rounded-full bg-muted text-xs font-bold not-italic text-[#6B2D5B] dark:text-[#e39bd0]">
            {i + 1}
          </em>
          <div className="min-w-0 flex-1">
            <div className="flex justify-between gap-2 text-sm">
              <span className="truncate">{nome}</span>
              <b className="tabular-nums">{fmt(v)}</b>
            </div>
            <div className="mt-1 h-2.5 overflow-hidden rounded-md bg-muted">
              <u
                className="block h-full origin-left animate-[estica_.9s_both] rounded-md"
                style={{ width: `${(v / max) * 100}%`, background: cor, animationDelay: `${i * 70}ms` }}
              />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/** Anel de 0 a 2 (procedimentos por mulher). */
export function Anel({ valor, cor }: { valor: number | null; cor: string }) {
  const L = 339;
  return (
    <svg viewBox="0 0 130 130" className="w-32 flex-none" role="img" aria-label={valor === null ? "sem dado" : fmt(valor, 2)}>
      <circle cx={65} cy={65} r={54} fill="none" className="stroke-muted" strokeWidth={14} />
      <circle
        cx={65}
        cy={65}
        r={54}
        fill="none"
        stroke={cor}
        strokeWidth={14}
        strokeLinecap="round"
        strokeDasharray={`${valor ? Math.min(1, valor / 2) * L : 0} ${L}`}
        transform="rotate(-90 65 65)"
        style={{ transition: "1s" }}
      />
      <text x={65} y={73} textAnchor="middle" className="fill-foreground text-[26px] font-extrabold">
        {valor === null ? "—" : fmt(valor, 2)}
      </text>
    </svg>
  );
}
