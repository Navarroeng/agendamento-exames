import { Suspense } from "react";
import { ClientesPage } from "@/components/clientes/ClientesPage";

export default function Clientes() {
  return (
    <Suspense fallback={null}>
      <ClientesPage />
    </Suspense>
  );
}
