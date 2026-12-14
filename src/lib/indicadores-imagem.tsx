import "server-only";
import { ImageResponse } from "next/og";
import { MESES, type ResumoMes } from "@/lib/indicadores-envio";

/*
 * Imagem do resumo mensal para o WhatsApp (1080×1350, retrato — ocupa a tela
 * do celular). Gerada no servidor pelo next/og (Satori): cada <div> com mais
 * de um filho precisa de display:flex, e só há CSS inline.
 */

const COR = { roxo: "#6B2D5B", magenta: "#C2185B", laranja: "#E67E22", azul: "#1A5276", verde: "#27AE60", vermelho: "#E74C3C" };
const fmt = (n: number, d = 0) => n.toLocaleString("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });

function Kpi({ rotulo, valor, cor, sub }: { rotulo: string; valor: string; cor: string; sub?: string }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, background: "#fff", borderRadius: 24, padding: "22px 24px", borderTop: `8px solid ${cor}` }}>
      <div style={{ display: "flex", fontSize: 24, color: "#6b6170" }}>{rotulo}</div>
      <div style={{ display: "flex", fontSize: 58, fontWeight: 800, color: cor, marginTop: 4 }}>{valor}</div>
      {sub ? <div style={{ display: "flex", fontSize: 20, color: "#8a8190" }}>{sub}</div> : null}
    </div>
  );
}

function Barras({ titulo, itens, cor }: { titulo: string; itens: { nome: string; valor: number }[]; cor: string }) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  return (
    <div style={{ display: "flex", flexDirection: "column", flex: 1, background: "#fff", borderRadius: 24, padding: "22px 24px" }}>
      <div style={{ display: "flex", fontSize: 26, fontWeight: 700, color: COR.roxo, marginBottom: 12 }}>{titulo}</div>
      {itens.length === 0 ? <div style={{ display: "flex", fontSize: 22, color: "#8a8190" }}>Sem registros</div> : null}
      {itens.map((i) => (
        <div key={i.nome} style={{ display: "flex", flexDirection: "column", marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 22, color: "#2d2530" }}>
            <span>{i.nome.length > 28 ? i.nome.slice(0, 27) + "…" : i.nome}</span>
            <span style={{ fontWeight: 700 }}>{fmt(i.valor)}</span>
          </div>
          <div style={{ display: "flex", height: 14, background: "#f1e6ee", borderRadius: 8, marginTop: 6 }}>
            <div style={{ display: "flex", width: `${Math.max(2, (i.valor / max) * 100)}%`, background: cor, borderRadius: 8 }} />
          </div>
        </div>
      ))}
    </div>
  );
}

/** PNG do resumo do mês. */
export async function imagemDoResumo(r: ResumoMes): Promise<Buffer> {
  const titulo = `${MESES[r.mes - 1][0].toUpperCase()}${MESES[r.mes - 1].slice(1)} de ${r.ano}`;
  const imagem = new ImageResponse(
    (
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", background: "#f7f2f6", padding: 44, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", flexDirection: "column", borderRadius: 28, padding: "30px 36px", color: "#fff", backgroundImage: `linear-gradient(90deg, ${COR.roxo}, ${COR.magenta})` }}>
          <div style={{ display: "flex", fontSize: 26, opacity: 0.9 }}>SERMULHER · Painel de Indicadores</div>
          <div style={{ display: "flex", fontSize: 56, fontWeight: 800, marginTop: 6 }}>{titulo}</div>
        </div>

        {r.vazio ? (
          <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "center", fontSize: 36, color: COR.roxo, textAlign: "center" }}>
            Ainda não há números lançados para este mês.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", flex: 1 }}>
            <div style={{ display: "flex", gap: 20, marginTop: 26 }}>
              <Kpi rotulo="Pessoas alcançadas" valor={fmt(r.pessoas)} cor={COR.roxo} sub="participações + atendimentos" />
              <Kpi rotulo="Mulheres no CRAM" valor={r.mulheres ? fmt(r.mulheres) : "—"} cor={COR.magenta} sub={r.mulheres ? `${fmt(r.tecnicos / r.mulheres, 2)} procedimentos/mulher` : "sem lançamento"} />
            </div>
            <div style={{ display: "flex", gap: 20, marginTop: 20 }}>
              <Kpi rotulo="Ouvidoria" valor={fmt(r.ouvidoria)} cor={COR.azul} sub="manifestações" />
              <Kpi rotulo="Prevenção e ações" valor={fmt(r.prevencao)} cor={COR.laranja} sub="participações" />
            </div>
            <div style={{ display: "flex", gap: 20, marginTop: 20 }}>
              <Barras titulo="Atendimentos do CRAM" cor={COR.magenta} itens={[
                { nome: "Psicológicos", valor: r.psi }, { nome: "Sociais", valor: r.soc },
                { nome: "Jurídicos", valor: r.jur }, { nome: "Buscas ativas", valor: r.buscas },
              ]} />
              <Barras titulo="Ouvidoria por tipo" cor={COR.azul} itens={r.ouvidoriaPorTipo.filter((t) => t.valor > 0)} />
            </div>
            <div style={{ display: "flex", marginTop: 20 }}>
              <Barras titulo="Maiores ações do mês" cor={COR.laranja} itens={r.acoes.map((a) => ({ nome: a.nome, valor: a.publico }))} />
            </div>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "center", fontSize: 20, color: "#8a8190", marginTop: 18 }}>
          Secretaria Municipal do Respeito às Políticas para as Mulheres · SIGMA
        </div>
      </div>
    ),
    { width: 1080, height: 1350 },
  );
  return Buffer.from(await imagem.arrayBuffer());
}
