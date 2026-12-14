"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  FileText,
  Calendar,
  Settings,
  LogOut,
  HeartHandshake,
  ChevronRight,
  GitPullRequest,
  GraduationCap,
  ShieldAlert,
  Book,
  Megaphone,
  LayoutGrid,
  Briefcase,
  Activity,
  ClipboardList,
  MonitorPlay,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { logout } from "@/app/actions/auth";
import {
  Sidebar as ShadcnSidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
} from "@/components/ui/sidebar";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import type { LucideIcon } from "lucide-react";

interface MenuItemConfig {
  /** Chave estável (ver src/lib/menu-registry.ts) usada para permissões. */
  key: string;
  label: string;
  href: string;
  icon: LucideIcon;
  items?: { label: string; href: string; icon?: LucideIcon }[];
}

const MENU_ITEMS: MenuItemConfig[] = [
  {
    key: "dashboard",
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    key: "tramitacoes",
    label: "Gestão de Demandas",
    href: "/tramitacoes",
    icon: GitPullRequest,
  },
  {
    key: "eventos",
    label: "Agenda Institucional",
    href: "/eventos",
    icon: Calendar,
  },
  {
    key: "marketing",
    label: "Marketing e Comunicação",
    href: "/marketing",
    icon: Megaphone,
    items: [
      { label: "Mídias Sociais", href: "/marketing" },
      { label: "Campanhas WhatsApp", href: "/marketing/whatsapp" },
    ],
  },
  {
    key: "mulheres",
    label: "Gestão de Mulheres",
    href: "/mulheres",
    icon: HeartHandshake,
    items: [
      { label: "Indicadores", href: "/mulheres" },
      { label: "Beneficiárias", href: "/mulheres/beneficiarias" },
      { label: "Atendimentos", href: "/mulheres/atendimentos" },
    ],
  },
  {
    key: "cram",
    label: "CRAM",
    href: "/cram",
    icon: ClipboardList,
    items: [
      { label: "Instrumentais de Atendimento", href: "/cram" },
      { label: "Novo Atendimento", href: "/cram/novo" },
    ],
  },
  {
    key: "escola",
    label: "Escola da Mulher",
    href: "/escola",
    icon: GraduationCap,
    items: [
      { label: "Painel da Escola", href: "/escola" },
      { label: "Cursos", href: "/escola/cursos" },
      { label: "Turmas", href: "/escola/turmas" },
      { label: "Matrículas", href: "/escola/matriculas" },
    ],
  },
  {
    key: "sala-azul",
    label: "Sala Azul",
    href: "/sala-azul",
    icon: ShieldAlert,
    items: [
      { label: "Painel Sala Azul", href: "/sala-azul" },
      { label: "Ciclos Reflexivos", href: "/sala-azul/ciclos" },
      { label: "Autores", href: "/sala-azul/infratores" },
    ],
  },
  {
    key: "relatorios",
    label: "Relatórios",
    href: "/relatorios",
    icon: FileText,
    items: [
      { label: "Painel de Indicadores", href: "/relatorios/painel" },
      { label: "Lançamento mensal", href: "/relatorios/lancamentos" },
      { label: "Envio por WhatsApp", href: "/relatorios/envio" },
      { label: "Indicadores Gerais", href: "/relatorios/indicadores" },
      { label: "RMA (SUAS)", href: "/relatorios/rma" },
    ],
  },
  {
    key: "observatorio",
    label: "Observatório",
    href: "/observatorio",
    icon: LayoutDashboard,
  },
  {
    key: "app-amar",
    label: "App Amar",
    href: "/app-amar",
    icon: HeartHandshake,
    items: [
      { label: "Categorias", href: "/app-amar/categorias", icon: LayoutGrid },
      { label: "Serviços", href: "/app-amar/servicos", icon: Briefcase },
      { label: "Campanhas", href: "/app-amar/campanhas", icon: Megaphone },
      { label: "Sonhos", href: "/app-amar/sonhos", icon: HeartHandshake },
      { label: "Cursos", href: "/app-amar/cursos", icon: GraduationCap },
      { label: "Contatos", href: "/app-amar/contatos", icon: FileText },
      { label: "Projetos", href: "/app-amar/projetos", icon: Calendar },
    ],
  },
];

interface SidebarProps {
  /** Chaves de menu que o perfil atual pode acessar (ver menu-registry). */
  allowedKeys: string[];
}

export function Sidebar({ allowedKeys }: SidebarProps) {
  const pathname = usePathname();

  const handleLogout = async () => {
    await logout();
  };

  // Filtra os itens conforme as permissões do perfil (configuráveis em
  // Configurações → Permissões). Admins recebem todas as chaves.
  const can = (key: string) => allowedKeys.includes(key);
  const filteredMenuItems = MENU_ITEMS.filter((item) => can(item.key));

  return (
    <ShadcnSidebar variant="sidebar" collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <Link href="/dashboard" className="gap-3">
                <div className="flex aspect-square size-10 items-center justify-center shrink-0">
                  <Image
                    src="/logo.png"
                    alt="Logo Secretaria"
                    width={40}
                    height={40}
                    className="object-contain"
                  />
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-bold text-sidebar-foreground">
                    SERMULHER
                  </span>
                  <span className="text-[10px] text-muted-foreground leading-tight break-words whitespace-normal">
                    Secretaria Municipal do Respeito às Políticas para as
                    Mulheres
                  </span>
                </div>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupLabel>Menu Principal</SidebarGroupLabel>
          <SidebarMenu>
            {filteredMenuItems.map((item) => {
              const Icon = item.icon;
              const hasSubmenu = item.items && item.items.length > 0;
              const isActive =
                pathname === item.href ||
                (pathname.startsWith(item.href + "/") && item.href !== "/");

              if (hasSubmenu) {
                const isChildActive = item.items?.some((sub) =>
                  pathname.startsWith(sub.href),
                );
                return (
                  <Collapsible
                    key={item.label}
                    asChild
                    defaultOpen={isChildActive}
                    className="group/collapsible"
                  >
                    <SidebarMenuItem>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuButton
                          tooltip={item.label}
                          isActive={isActive || isChildActive}
                          className={cn(
                            (isActive || isChildActive) &&
                              "bg-sidebar-accent text-sidebar-accent-foreground font-semibold",
                          )}
                        >
                          <Icon className="size-5" />
                          <span>{item.label}</span>
                          <ChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                        </SidebarMenuButton>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <SidebarMenuSub>
                          {item.items?.map((subItem) => {
                            const SubIcon = subItem.icon;
                            return (
                              <SidebarMenuSubItem key={subItem.href}>
                                <SidebarMenuSubButton
                                  asChild
                                  isActive={pathname === subItem.href}
                                  className={cn(
                                    pathname === subItem.href &&
                                      "text-sidebar-accent-foreground font-medium",
                                  )}
                                >
                                  <Link
                                    href={subItem.href}
                                    className="flex items-center gap-2"
                                  >
                                    {SubIcon && <SubIcon className="size-4" />}
                                    <span>{subItem.label}</span>
                                  </Link>
                                </SidebarMenuSubButton>
                              </SidebarMenuSubItem>
                            );
                          })}
                        </SidebarMenuSub>
                      </CollapsibleContent>
                    </SidebarMenuItem>
                  </Collapsible>
                );
              }

              return (
                <SidebarMenuItem key={item.href}>
                  <SidebarMenuButton
                    asChild
                    tooltip={item.label}
                    isActive={isActive}
                    className={cn(
                      isActive &&
                        "bg-sidebar-accent text-sidebar-accent-foreground font-semibold",
                    )}
                  >
                    <Link href={item.href}>
                      <Icon className="size-5" />
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              );
            })}
          </SidebarMenu>
        </SidebarGroup>
        <SidebarGroup className="mt-auto pt-4">
          <SidebarGroupLabel>Sistema</SidebarGroupLabel>
          <SidebarMenu>
            {can("manual") && (
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  tooltip="Manual do Usuário"
                  isActive={pathname.startsWith("/manual")}
                  className={cn(
                    pathname.startsWith("/manual") &&
                      "bg-sidebar-accent text-sidebar-accent-foreground font-semibold",
                  )}
                >
                  <Link href="/manual">
                    <Book className="size-5" />
                    <span>Manual do Usuário</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}

            {can("curso-sigma") && (
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  tooltip="Curso Sigma"
                  isActive={pathname.startsWith("/curso-sigma")}
                  className={cn(
                    pathname.startsWith("/curso-sigma") &&
                      "bg-sidebar-accent text-sidebar-accent-foreground font-semibold",
                  )}
                >
                  <Link href="/curso-sigma">
                    <MonitorPlay className="size-5" />
                    <span>Curso Sigma</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}

            {can("configuracoes") && (
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  tooltip="Configurações"
                  isActive={
                    pathname.startsWith("/configuracoes") &&
                    !pathname.startsWith("/configuracoes/site")
                  }
                  className={cn(
                    pathname.startsWith("/configuracoes") &&
                      !pathname.startsWith("/configuracoes/site") &&
                      "bg-sidebar-accent text-sidebar-accent-foreground font-semibold",
                  )}
                >
                  <Link href="/configuracoes">
                    <Settings className="size-5" />
                    <span>Configurações</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}

            {can("auditoria") && (
              <SidebarMenuItem>
                <SidebarMenuButton
                  asChild
                  tooltip="Auditoria"
                  isActive={pathname.startsWith("/auditoria")}
                  className={cn(
                    pathname.startsWith("/auditoria") &&
                      "bg-sidebar-accent text-sidebar-accent-foreground font-semibold",
                  )}
                >
                  <Link href="/auditoria">
                    <Activity className="size-5" />
                    <span>Auditoria</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )}

            <SidebarMenuItem>
              <form action={handleLogout} className="w-full">
                <SidebarMenuButton type="submit" tooltip="Sair">
                  <LogOut className="size-5" />
                  <span>Sair</span>
                </SidebarMenuButton>
              </form>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter>
        <div className="mt-2 text-center pb-2 opacity-30">
          <span className="text-[10px] font-mono">v1.1</span>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </ShadcnSidebar>
  );
}
