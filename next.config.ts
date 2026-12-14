import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",

  // Otimização do Next.js 16
  reactCompiler: true,

  // 👇 CORREÇÃO: Liberação do proxy Traefik para as Server Actions 👇
  experimental: {
    serverActions: {
      allowedOrigins: [
        "https://fluxo-sermulher.aracaju.se.gov.br",
        "fluxo-sermulher.aracaju.se.gov.br",
        "https://sigma-sermulher.aracaju.se.gov.br",
        "sigma-sermulher.aracaju.se.gov.br",
        // Sem curinga "*.aracaju.se.gov.br": qualquer página de outro
        // subdomínio da prefeitura poderia disparar server actions com a
        // sessão de quem estivesse logada no SIGMA.
        "localhost:3000",
        "localhost:3002",
        "192.168.0.118:3002"
      ],
    },
  },

  // Não manda "X-Powered-By: Next.js" (entrega a stack de graça).
  poweredByHeader: false,

  // Cabeçalhos de segurança (auditoria SEG-07). Escolhidos para NÃO quebrar
  // nada: a CSP só restringe quem embute o SIGMA, plugins, <base> e destino
  // de formulários — scripts, estilos e imagens seguem livres. O HSTS é
  // ignorado pelo navegador em HTTP puro (:3002), então só vale no domínio;
  // sem includeSubDomains para não afetar outros sistemas da prefeitura.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'",
          },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
          { key: "Strict-Transport-Security", value: "max-age=15552000" },
        ],
      },
    ];
  },

  images: {
    remotePatterns: [
      {
        protocol: "http",
        hostname: "192.168.0.118",
        port: "8055",
      },
      {
        protocol: "https",
        hostname: "sigma-sermulher.aracaju.se.gov.br",
      },
    ],
  },
};

export default nextConfig;