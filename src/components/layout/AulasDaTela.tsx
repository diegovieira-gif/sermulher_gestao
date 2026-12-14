"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { PlayCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { aulasDaTela } from "@/lib/aulas-por-tela";

const href = (codigo: string) => `/curso-sigma?aula=${encodeURIComponent(codigo)}`;

/** Ícone ao lado do título: abre no Curso Sigma a aula que ensina esta tela. */
export function AulasDaTela() {
  const aulas = aulasDaTela(usePathname());
  if (!aulas.length) return null;

  const icone = <PlayCircle className="h-5 w-5" />;
  const classe = "h-8 w-8 shrink-0 text-[#C2185B] hover:bg-[#C2185B]/10 hover:text-[#C2185B] dark:text-[#e39bd0]";

  if (aulas.length === 1) {
    const [a] = aulas;
    return (
      <Button asChild variant="ghost" size="icon" className={classe}>
        <Link href={href(a.codigo)} title={`Vídeo-aula ${a.codigo}: ${a.titulo}`} aria-label={`Ver a vídeo-aula: ${a.titulo}`}>
          {icone}
        </Link>
      </Button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className={classe} title="Vídeo-aulas desta tela" aria-label="Vídeo-aulas desta tela">
          {icone}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-80">
        <DropdownMenuLabel>Vídeo-aulas desta tela</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {aulas.map((a) => (
          <DropdownMenuItem key={a.codigo} asChild>
            <Link href={href(a.codigo)} className="flex cursor-pointer gap-2">
              <span className="w-7 shrink-0 font-semibold text-[#C2185B] dark:text-[#e39bd0]">{a.codigo}</span>
              <span>{a.titulo}</span>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
