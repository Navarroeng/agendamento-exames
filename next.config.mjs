/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: [
      "@sparticuz/chromium",
      "playwright-core",
    ],
    // O gerador do certificado NR lê logo e fontes de `public/` em tempo de execução
    // (process.cwd()/public). O file tracing do Next não os detecta sozinho, então sem
    // esta lista a função serverless da Vercel não recebe esses arquivos.
    outputFileTracingIncludes: {
      "/api/gestao-plataformas/treinamentos": [
        "./public/logo-navarro-relatorio-riscos.png",
        "./public/apple-touch-icon.png",
        "./public/fonts/Montserrat-Regular.ttf",
        "./public/fonts/Montserrat-SemiBold.ttf",
        "./assets/certificados/assinatura-pedro-navarro.png",
      ],
    },
  },
};

export default nextConfig;
