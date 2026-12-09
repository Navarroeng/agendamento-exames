"use client";

import type { ReactNode } from "react";
import { PortalAgroviasPage } from "@/components/portal-agrovias/PortalAgroviasPage";

/** Mantém a página do portal montada entre as rotas irmãs, preservando menu, cabeçalho e cache. */
export default function PortalAgroviasLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <PortalAgroviasPage />
      {children}
    </>
  );
}
