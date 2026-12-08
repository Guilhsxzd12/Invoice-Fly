# Videira Vinhoteca · Gestão

Web app responsivo para catálogo, clientes, orçamentos e registro de pedidos. Os orçamentos podem ser impressos ou salvos como PDF pelo navegador.

## Executar localmente

Na raiz do repositório, execute:

```sh
python3 -m http.server 3000
```

Acesse http://localhost:3000. O site usa módulos JavaScript nativos e funciona em hospedagem estática. No Safari do iPhone, use Compartilhar → Adicionar à Tela de Início.

## Configuração inicial

Em Ajustes, informe os dados e a logo da empresa, as medidas da embalagem e o custo da fita. O cadastro de produtos usa um markup mínimo de 25% sobre o custo com embalagem e considera a taxa do meio de pagamento escolhido. As taxas iniciais da Stone correspondem às capturas fornecidas, por canal, bandeira e modalidade. A guia do DAS é registrada por competência.

Os dados ficam no armazenamento local do navegador. Supabase, autenticação e publicação na Vercel ficam para a próxima etapa. A cotação de frete e o link da Stone são preenchidos manualmente. O fluxo de pedidos registra vendas e o app não emite nota fiscal.
