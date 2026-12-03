import { Suspense } from "react";
import { GestaoComercialPage } from "@/components/gestao-comercial/GestaoComercialPage";
import { PerfilRouteGuard } from "@/components/auth/PerfilRouteGuard";

export default function GestaoComercialRoute() {
  return (
    <PerfilRouteGuard>
      <Suspense fallback={null}>
        <GestaoComercialPage />
      </Suspense>
    </PerfilRouteGuard>
  );
}
