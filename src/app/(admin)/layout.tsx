import { cookies } from "next/headers";
import { Sidebar } from "@/components/layout/Sidebar";
import { LayoutClient } from "./layout-client";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { getDirectusClient, safeDirectusCall } from "@/lib/directus";
import { getCurrentAccess } from "@/lib/permissions";
import { readMe } from "@directus/sdk";

type AdminUser = {
  first_name?: string | null;
  last_name?: string | null;
  email?: string | null;
  role?: {
    name?: string | null;
  } | null;
};

const pageTitles: Record<string, string> = {
  "/dashboard": "Dashboard",
  "/beneficiarias": "Beneficiárias",
  "/atendimentos": "Atendimentos",
  "/tramitacoes": "Gestão de Demandas",
  "/mulheres": "Módulo Mulheres",
  "/cram": "CRAM — Instrumental de Atendimento",
  "/sala-azul": "Sala Azul",
  "/eventos": "Eventos e Campanhas",
  "/configuracoes": "Configurações",
  "/observatorio": "Observatório",
  "/auditoria": "Auditoria",
  "/perfil": "Meu Perfil",
  "/curso-sigma": "Curso Sigma",
  "/relatorios/painel": "Painel de Indicadores",
  "/relatorios/lancamentos": "Lançamento mensal de indicadores",
  "/relatorios/envio": "Envio dos indicadores por WhatsApp",
};

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const cookieStore = await cookies();
  const userRoleCookie = cookieStore.get("user_role")?.value || "visitante";

  let userData = {
    firstName: "Usuário",
    role: userRoleCookie,
    email: "",
  };

  const user = await safeDirectusCall<AdminUser>(async () => {
    const directus = await getDirectusClient({ requireAuth: true });

    return directus.request(
      readMe({
        fields: ["first_name", "last_name", "email", "role.name"],
      }),
    );
  });

  if (user) {
    const fullName = [user.first_name, user.last_name]
      .filter(Boolean)
      .join(" ")
      .trim();
    userData = {
      firstName: fullName || user.first_name || "Usuário",
      role: user.role?.name || userRoleCookie,
      email: user.email || "",
    };
  }

  // Permissões de menu por perfil (Configurações → Permissões).
  const access = await getCurrentAccess();

  return (
    <SidebarProvider>
      <Sidebar allowedKeys={access.allowedKeys} />
      <SidebarInset>
        <LayoutClient
          pageTitles={pageTitles}
          userName={userData.firstName}
          userRole={userData.role}
          userEmail={userData.email}
          allowedKeys={access.allowedKeys}
          isAdmin={access.isAdmin}
        >
          {children}
        </LayoutClient>
      </SidebarInset>
    </SidebarProvider>
  );
}
