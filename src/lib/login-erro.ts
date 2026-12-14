/**
 * O que deu errado num login que falhou (auditoria INF-03, parte do login).
 *
 * Antes, qualquer exceção virava "credenciais inválidas" e CONTAVA como
 * tentativa errada: com o Directus fora do ar, cinco cliques em "Entrar"
 * bloqueavam a conta por 15 min — com a senha certa.
 *
 * - "credencial": o Directus respondeu e recusou (senha errada, usuária
 *   suspensa, 2FA) → conta como tentativa;
 * - "indisponivel": sem resposta, timeout, 5xx ou resposta ilegível → não é
 *   culpa de quem digitou; a tentativa é perdoada.
 */
export type MotivoFalhaLogin = "credencial" | "indisponivel";

const CODIGOS_DE_CREDENCIAL = new Set([
  "INVALID_CREDENTIALS",
  "INVALID_OTP",
  "INVALID_PAYLOAD",
  "USER_SUSPENDED",
]);

export function motivoDaFalhaDeLogin(erro: unknown): MotivoFalhaLogin {
  const e = erro as {
    errors?: { extensions?: { code?: string } }[];
    response?: { status?: number };
  } | null;
  const codigo = e?.errors?.[0]?.extensions?.code;
  if (codigo && CODIGOS_DE_CREDENCIAL.has(codigo)) return "credencial";
  const status = e?.response?.status;
  if (typeof status === "number" && status >= 400 && status < 500) return "credencial";
  return "indisponivel";
}
