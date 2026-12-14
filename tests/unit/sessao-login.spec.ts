import { test, expect } from "@playwright/test";
import { motivoDaFalhaDeLogin } from "../../src/lib/login-erro";
import {
  MAX_FALHAS_EMAIL,
  limparFalhas,
  perdoarUltimaFalha,
  registrarFalha,
  segundosParaLiberar,
} from "../../src/lib/rate-limit";
import {
  REFRESH_COOKIE_MAX_AGE,
  REFRESH_THRESHOLD_SECONDS,
  accessCookieOptions,
  getTokenExp,
  isAccessTokenUsable,
  isHttpsRequest,
  refreshCookieOptions,
  shouldRefresh,
} from "../../src/lib/session";

/**
 * Sessão e login (auditoria QUA-04 e INF-03): o que decide se alguém entra,
 * continua logada ou é bloqueada. Tudo offline.
 */

const agora = () => Math.floor(Date.now() / 1000);
/** JWT só com o payload que importa aqui (a assinatura não é verificada). */
const jwt = (payload: object) =>
  `cab.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.ass`;

test.describe("motivoDaFalhaDeLogin", () => {
  test("senha errada conta como tentativa", () => {
    expect(
      motivoDaFalhaDeLogin({ errors: [{ extensions: { code: "INVALID_CREDENTIALS" } }] }),
    ).toBe("credencial");
    expect(motivoDaFalhaDeLogin({ errors: [{ extensions: { code: "INVALID_OTP" } }] })).toBe(
      "credencial",
    );
    expect(motivoDaFalhaDeLogin({ response: { status: 401 } })).toBe("credencial");
  });

  test("Directus fora do ar não conta contra a conta", () => {
    expect(motivoDaFalhaDeLogin(new TypeError("fetch failed"))).toBe("indisponivel");
    expect(motivoDaFalhaDeLogin({ response: { status: 503 } })).toBe("indisponivel");
    expect(motivoDaFalhaDeLogin({ errors: [{ extensions: { code: "INTERNAL_SERVER_ERROR" } }] })).toBe(
      "indisponivel",
    );
    expect(motivoDaFalhaDeLogin(null)).toBe("indisponivel");
  });
});

test.describe("perdoarUltimaFalha", () => {
  test("queda do servidor não bloqueia quem tem a senha certa", () => {
    const chave = "email:queda@teste";
    limparFalhas(chave);
    // 10 cliques em "Entrar" com o Directus fora: cada um registra e é perdoado.
    for (let i = 0; i < 10; i++) {
      registrarFalha(chave);
      perdoarUltimaFalha(chave);
    }
    expect(segundosParaLiberar(chave, MAX_FALHAS_EMAIL)).toBe(0);
  });

  test("perdoa só uma: as senhas erradas anteriores continuam valendo", () => {
    const chave = "email:misto@teste";
    limparFalhas(chave);
    for (let i = 0; i < MAX_FALHAS_EMAIL; i++) registrarFalha(chave);
    registrarFalha(chave);
    perdoarUltimaFalha(chave);
    expect(segundosParaLiberar(chave, MAX_FALHAS_EMAIL)).toBeGreaterThan(0);
    limparFalhas(chave);
  });

  test("chave sem registro: não quebra", () => {
    expect(() => perdoarUltimaFalha("email:nunca@teste")).not.toThrow();
  });
});

test.describe("tokens da sessão", () => {
  test("lê o exp do JWT; token estático ou lixo → null", () => {
    expect(getTokenExp(jwt({ exp: 1234 }))).toBe(1234);
    expect(getTokenExp("token-estatico-sem-pontos")).toBeNull();
    expect(getTokenExp("a.%%%.c")).toBeNull();
    expect(getTokenExp(jwt({ sub: "x" }))).toBeNull();
  });

  test("token válido serve; vencido não", () => {
    expect(isAccessTokenUsable(jwt({ exp: agora() + 600 }))).toBe(true);
    expect(isAccessTokenUsable(jwt({ exp: agora() - 1 }))).toBe(false);
    // Sem exp: quem decide é o Directus.
    expect(isAccessTokenUsable("estatico")).toBe(true);
  });

  test("renova perto do fim, não antes", () => {
    expect(shouldRefresh(jwt({ exp: agora() + REFRESH_THRESHOLD_SECONDS + 120 }))).toBe(false);
    expect(shouldRefresh(jwt({ exp: agora() + REFRESH_THRESHOLD_SECONDS - 10 }))).toBe(true);
    expect(shouldRefresh(jwt({ exp: agora() - 30 }))).toBe(true);
    expect(shouldRefresh("estatico")).toBe(false);
  });
});

test.describe("cookies da sessão", () => {
  const req = (url: string, proto?: string) => ({
    url,
    headers: { get: (n: string) => (n === "x-forwarded-proto" ? (proto ?? null) : null) },
  });

  test("Secure segue o protocolo real (HTTPS no domínio, HTTP na :3002)", () => {
    expect(isHttpsRequest(req("http://interno:3000/", "https"))).toBe(true);
    expect(isHttpsRequest(req("http://192.168.0.118:3002/"))).toBe(false);
    expect(isHttpsRequest(req("https://sigma.local/"))).toBe(true);
    expect(isHttpsRequest(req("lixo"))).toBe(false);
  });

  test("sempre httpOnly e lax; refresh dura menos que os 7 dias do Directus", () => {
    const a = accessCookieOptions(true, 900);
    expect(a).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", maxAge: 900, path: "/" });
    const r = refreshCookieOptions(false);
    expect(r).toMatchObject({ httpOnly: true, secure: false, sameSite: "lax" });
    expect(REFRESH_COOKIE_MAX_AGE).toBeLessThan(7 * 24 * 3600);
  });
});
