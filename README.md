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

Entre com a mesma conta em todos os dispositivos para sincronizar os dados pelo projeto Supabase Invoice. Os dados antigos deste navegador são importados no primeiro acesso com uma conta. Alterações pendentes ficam armazenadas no navegador até o envio. O menu da conta também permite baixar uma cópia dos dados em JSON. A definição da tabela e das políticas de acesso está em `supabase-schema.sql`. A cotação de frete e o link da Stone são preenchidos manualmente. O fluxo de pedidos registra vendas e o app não emite nota fiscal.

## Acesso privado

A página inicial exige uma sessão autorizada. O formulário de e-mail e senha fica em `/acesso` e no app instalado. A Vercel serve essa rota pelo rewrite em `vercel.json`.

Em um projeto novo, aplique `supabase-schema.sql` e depois `supabase-private-access.sql` seguido de `supabase-owner-email-login.sql`, `supabase-owner-password.sql` e `supabase-password-only.sql`. No Supabase Auth, desative o cadastro público e crie a conta com senha pelo painel administrativo. Autorize exclusivamente o UUID do titular:

```sql
insert into public.invoice_owner (user_id, password_ready) values ('UUID_DA_CONTA_AUTORIZADA', true);
```

Enquanto não houver titular autorizado, o app permanece bloqueado. A sessão é exigida tanto para exibir o painel quanto para ler ou gravar no banco.

O titular pode trocar sua senha em Configurações → Conta.
