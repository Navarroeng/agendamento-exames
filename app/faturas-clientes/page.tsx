import { Suspense } from "react";
import { FaturasPage } from "@/components/faturas/FaturasPage";

export default function FaturasClientes() {
  return (
    <Suspense fallback={null}>
      <FaturasPage tipo="cliente" />
    </Suspense>
  );
}
