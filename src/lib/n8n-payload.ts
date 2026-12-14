/**
 * O que o n8n recebe para atualizar o status dos disparos no Directus.
 *
 * Nunca o DIRECTUS_TOKEN da aplicação: ele é admin, e o payload passa por um
 * webhook cuja URL fica no banco. Só segue um token PRÓPRIO do n8n — de um
 * usuário com permissão apenas em `disparos` — e só se estiver configurado
 * (N8N_DIRECTUS_TOKEN). Sem ele, o fluxo do n8n deve usar a própria credencial.
 */
export function directusParaN8n(
  env: Record<string, string | undefined> = process.env,
): { url: string | undefined; token?: string } {
  const token = env.N8N_DIRECTUS_TOKEN?.trim();
  return token ? { url: env.DIRECTUS_API_URL, token } : { url: env.DIRECTUS_API_URL };
}
