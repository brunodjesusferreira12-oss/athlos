# ATHLOS

**A ciência da evolução.**

Central privada de inteligência esportiva integrada. ATHLOS acompanha, Hypertro executa e ChatGPT analisa e planeja.

## Desenvolvimento

Use Node.js 22 e npm. Instale com `npm ci`. Copie `.env.example` para `.env.local` e configure a URL e a chave publicável do Supabase ATHLOS. O login usa contas já provisionadas no Supabase. As credenciais administrativas ficam fora do frontend e do Git.

Execute `npm test`, `npm audit`, `npm run build` e `npm run typecheck`. Os testes SQL transacionais em `supabase/tests/` usam dados sintéticos e devem rodar com papel administrativo em um banco com as migrations aplicadas.

Veja [STATUS.md](STATUS.md), [ROADMAP.md](ROADMAP.md) e [docs/DOCUMENTO_MESTRE.md](docs/DOCUMENTO_MESTRE.md).
