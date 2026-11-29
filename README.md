# VSCO Downloader

Projeto experimental de userscript para gerenciamento de arquivos de imagens acessíveis no VSCO, desenvolvido para uso autorizado pelo titular. Versão atual: 6.0-alpha.5. Não afiliado ao VSCO ou ao Tampermonkey.

## Estado
- Descoberta por API observada e alternativa DOM.
- Download individual, ZIP em memória (limite 512 MiB) e modo de gravação direta em disco.
- Deduplicação, histórico e checkpoint; confirmação do Chrome não equivale a auditoria física.
- Teste de integração pontual: 41 entradas JPEG, 19.309.131 bytes, CRC íntegro. Não representa homologação geral.
- APIs não documentadas podem mudar. Não contorna recusas de acesso; use somente com autorização dos titulares e respeite as condições da plataforma.

## Organização
src/: versão ativa; versions/: histórico a partir de 4.2; tests/: fixtures sintéticas; benchmarks/: teste local; docs/ e reports/: registros sanitizados.

## Testes
Node.js 22: npm test. Os testes usam dados sintéticos e não baixam fotografias reais nem acessam o VSCO.

## Licença
Copyright © 2026 Luis Barrelin. Todos os direitos reservados, observadas as condições e ressalvas de LICENSE e THIRD_PARTY_NOTICES.md. Visibilidade pública não equivale a licença de código aberto. Não há autorização geral de uso, instalação ou redistribuição.

EN: Experimental source-review repository. Proprietary notice applies only to wholly owned code, subject to platform terms and pre-existing rights. No general software-use license is granted.
