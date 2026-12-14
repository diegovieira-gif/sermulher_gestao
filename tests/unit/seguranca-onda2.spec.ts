import { test, expect } from "@playwright/test";
import { directusParaN8n } from "../../src/lib/n8n-payload";
import { refreshSession } from "../../src/lib/session";
import { verificarSaude } from "../../src/lib/saude";

/**
 * Correções da auditoria de dezembro/2026, onda 2 (AUDITORIA-3: SEG-03,
 * INF-03 e INF-04). Tudo offline: o `fetch` é substituído em cada teste.
 */

const fetchOriginal = globalThis.fetch;
test.afterEach(() => {
  globalThis.fetch = fetchOriginal;
});

function fetchQue(resposta: () => Response | Promise<Response>) {
  globalThis.fetch = (async () => resposta()) as typeof fetch;
}

test.describe("SEG-03 — payload do n8n", () => {
  test("nunca leva o DIRECTUS_TOKEN da aplicação", () => {
    const r = directusParaN8n({ DIRECTUS_API_URL: "http://d", DIRECTUS_TOKEN: "admin-secreto" });
    expect(r).toEqual({ url: "http://d" });
    expect(JSON.stringify(r)).not.toContain("admin-secreto");
  });

  test("leva só o token próprio do n8n, quando configurado", () => {
    const r = directusParaN8n({
      DIRECTUS_API_URL: "http://d",
      DIRECTUS_TOKEN: "admin-secreto",
      N8N_DIRECTUS_TOKEN: "  so-disparos  ",
    });
    expect(r).toEqual({ url: "http://d", token: "so-disparos" });
  });

  test("token do n8n em branco conta como ausente", () => {
    expect(directusParaN8n({ DIRECTUS_API_URL: "http://d", N8N_DIRECTUS_TOKEN: "   " })).toEqual({
      url: "http://d",
    });
  });
});

test.describe("INF-03 — renovação da sessão", () => {
  test("refresh recusado (401) encerra a sessão", async () => {
    fetchQue(() => new Response("{}", { status: 401 }));
    expect(await refreshSession("rt")).toBeNull();
  });

  test("Directus com 5xx NÃO encerra a sessão", async () => {
    fetchQue(() => new Response("", { status: 503 }));
    expect(await refreshSession("rt")).toBe("indisponivel");
  });

  test("Directus sem resposta NÃO encerra a sessão", async () => {
    fetchQue(() => {
      throw new TypeError("fetch failed");
    });
    expect(await refreshSession("rt")).toBe("indisponivel");
  });

  test("refresh aceito devolve o par novo, com expiração em segundos", async () => {
    fetchQue(
      () =>
        new Response(
          JSON.stringify({ data: { access_token: "a", refresh_token: "r", expires: 900000 } }),
          { status: 200 },
        ),
    );
    expect(await refreshSession("rt")).toEqual({ accessToken: "a", refreshToken: "r", expiresIn: 900 });
  });
});

test.describe("INF-04 — /api/health", () => {
  const D = "http://directus.teste";

  test("Directus no ar: 200 nos dois modos", async () => {
    fetchQue(() => new Response("pong", { status: 200 }));
    for (const completo of [false, true]) {
      expect(await verificarSaude(D, completo)).toEqual({
        status: 200,
        corpo: { app: "ok", directus: "ok" },
      });
    }
  });

  test("Directus fora: 200 no básico (container não reinicia), 503 no completo", async () => {
    fetchQue(() => {
      throw new TypeError("fetch failed");
    });
    expect(await verificarSaude(D, false)).toEqual({ status: 200, corpo: { app: "ok", directus: "fora" } });
    expect((await verificarSaude(D, true)).status).toBe(503);
  });

  test("Directus com 5xx conta como fora", async () => {
    fetchQue(() => new Response("", { status: 502 }));
    expect((await verificarSaude(D, true)).corpo.directus).toBe("fora");
  });

  test("sem URL configurada: fora, sem nem tentar", async () => {
    let chamou = false;
    fetchQue(() => {
      chamou = true;
      return new Response("pong");
    });
    expect((await verificarSaude("", true)).status).toBe(503);
    expect(chamou).toBe(false);
  });

  test("não devolve URL nem detalhe de erro", async () => {
    fetchQue(() => {
      throw new TypeError("connect ECONNREFUSED 192.168.0.118:8055");
    });
    const corpo = JSON.stringify(await verificarSaude(D, true));
    expect(corpo).not.toContain("192.168");
    expect(corpo).not.toContain("ECONNREFUSED");
  });
});
