import { Suspense } from "react";
import { FaturasPage } from "@/components/faturas/FaturasPage";

export default function CustosClinicas() {
  return (
    <Suspense fallback={null}>
      <FaturasPage tipo="clinica" />
    </Suspense>
  );
}
