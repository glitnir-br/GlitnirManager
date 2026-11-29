# Glitnir Manager

Painel de administração dos servidores Glitnir de Valheim: jogadores, doações, entregas de itens, financeiro, territórios, comandos RCON e administração de acessos.

O frontend utiliza React 18, Vite, Tailwind CSS e React Query. A autenticação e os dados ficam no Supabase. As funções Node.js em `api/` integram Supabase, RCON e Pterodactyl. O repositório contém configuração de publicação para Vercel.

## Desenvolvimento local

É necessário ter Node.js e npm instalados. O projeto não fixa uma versão de Node.js em `package.json`; utilize uma versão compatível com Vite 6 e as dependências instaladas.

1. Clone o repositório e entre na pasta do projeto.
2. Instale as dependências com `npm ci`.
3. Crie `.env.local` na raiz com a configuração pública do Supabase:

```dotenv
VITE_SUPABASE_URL=https://seu-projeto.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sua_chave_publica
```

Também é aceita `VITE_SUPABASE_ANON_KEY` no lugar de `VITE_SUPABASE_PUBLISHABLE_KEY`.

4. Prepare o banco conforme a seção de migrações e configure os usuários e suas permissões.
5. Execute `npm run dev` e abra o endereço informado pelo Vite.

`npm run dev` inicia somente o frontend. Para utilizar as integrações localmente, é necessário um ambiente que também execute as funções de `api/`, como o ambiente de desenvolvimento da Vercel, com as variáveis de backend configuradas.

O cliente de dados possui um fallback em `localStorage` quando o Supabase não está configurado. Esse fallback não substitui a autenticação nem as integrações de backend.

## Variáveis de ambiente

As variáveis com prefixo `VITE_` são expostas ao navegador. Credenciais administrativas, RCON e Pterodactyl devem ficar exclusivamente no ambiente das funções de backend. Os arquivos `.env*` são ignorados pelo Git.

| Variável | Uso |
| --- | --- |
| `VITE_SUPABASE_URL` | URL pública do projeto Supabase no frontend. |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Chave pública do frontend; alternativa: `VITE_SUPABASE_ANON_KEY`. |
| `SUPABASE_URL` | URL usada pelas APIs; aceita `VITE_SUPABASE_URL` como fallback. |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave administrativa das APIs; alternativa: `SUPABASE_SECRET_KEY`. Nunca expor no frontend. |
| `RCON_SERVER_1_HOST` | Endereço RCON do `server_1`. |
| `RCON_SERVER_1_PORT` | Porta RCON do `server_1`. |
| `RCON_SERVER_1_PASSWORD` | Senha RCON do `server_1`. |
| `RCON_SERVER_2_HOST` | Endereço RCON do `server_2`. |
| `RCON_SERVER_2_PORT` | Porta RCON do `server_2`. |
| `RCON_SERVER_2_PASSWORD` | Senha RCON do `server_2`. |
| `PTERODACTYL_URL` | URL do painel Pterodactyl. |
| `PTERODACTYL_API_KEY` | Chave para as operações da API do Pterodactyl. |
| `PTERODACTYL_SERVER_1_ID` | Identificador do primeiro servidor no Pterodactyl. |
| `PTERODACTYL_SERVER_2_ID` | Identificador do segundo servidor no Pterodactyl. |
| `PTERODACTYL_CHARACTER_PATHS` | Opcional: diretórios de personagens separados por vírgulas, além dos caminhos padrão de `api/character-files.js`. |

Configure RCON para comandos, consulta de jogadores online e entregas. Configure Pterodactyl para os recursos de arquivos, personagens, manutenção e sincronização de listas. As APIs verificam a sessão Supabase e as permissões do usuário.

As dependências e alguns arquivos legados ainda fazem referência ao Base44. As variáveis `VITE_BASE44_*` do README original não configuram o cliente Supabase atual.

## Banco de dados e migrações

Os scripts SQL estão em [`supabase/migrations/`](supabase/migrations/). Em um banco novo, aplique os arquivos na ordem dos nomes completos. Em um banco existente, confira o histórico e aplique apenas os scripts pendentes; não execute novamente todos os arquivos indiscriminadamente. Há arquivos com sufixos numéricos repetidos em datas diferentes.

As migrações dependem dos recursos do Supabase, incluindo autenticação e Storage. Além das tabelas, elas configuram políticas de acesso, funções e auditoria.

As migrações mais recentes são:

| Arquivo | Finalidade |
| --- | --- |
| `20261127_000040_vip_deliveries.sql` | Estrutura de entregas de pacotes VIP. |
| `20261128_000041_remove_test_rcon.sql` | Remoção da permissão de teste RCON. |
| `20261128_000042_donation_deliveries.sql` | Registro integrado de doações e entregas. |
| `20261128_000043_finance_delete_legacy.sql` | Preservação do histórico de entregas antigas ao excluir o lançamento financeiro relacionado. |
| `20261129_000044_vip_replacements.sql` | Estrutura e função de reposições VIP. O fluxo de criação foi removido da interface e da API atuais; os registros existentes continuam no histórico. |
| `20261129_000045_character_levels_job.sql` | Tarefa de sincronização dos níveis PoV no servidor, com progresso persistente e cancelamento. |

Essas migrações complementam as anteriores, sem substituí-las. Aplique as pendências antes de publicar uma versão que dependa delas.

## Personagens e níveis do PoV

Em `/personagem`, a aba **Níveis do PoV** sincroniza os arquivos atuais dos dois servidores, ignorando backups. A tabela e o Excel contêm nick do personagem, Steam ID, nível e nível de ofício. O Excel respeita os filtros da tela e mantém o Steam ID como texto.

A sincronização roda na API com `waitUntil`, salva fila, progresso e resultado no Supabase e continua mesmo com a página fechada. Execuções longas passam a fila persistida para uma nova execução do servidor antes do limite de duração da função. O botão **Cancelar sincronização** revoga a execução atual e preserva o último resultado concluído; uma leitura já iniciada pode terminar, mas não poderá publicar resultados depois do cancelamento. A API impede execuções simultâneas e permite iniciar outra após cancelar ou detectar uma execução sem progresso por seis minutos.

Na Vercel, `api/character-files.js` usa duração máxima de 300 segundos. A continuação utiliza `VERCEL_PROJECT_PRODUCTION_URL` em produção ou `VERCEL_URL` nos demais ambientes. Se a implantação estiver protegida, configure `VERCEL_AUTOMATION_BYPASS_SECRET` para permitir a chamada interna. A interface apenas inicia, cancela e consulta a tarefa; não baixa nem interpreta os arquivos para montar essa tabela.

## Doações e entregas

A tela `/doacoes` reúne doações normais e VIP; `/vip-deliveries` redireciona para ela. Selecione servidor, jogador e uma opção da tabela de moedas ou um pacote VIP.

| Pacote | Valor | GlitnirCoin |
| --- | --- | --- |
| Midgard | R$ 19,90 | 3 |
| Asgard | R$ 39,90 | 6 |
| Valhalla | R$ 59,90 | 10 |
| Ragnarok | R$ 100,00 | 15 |

Os pacotes também incluem os itens definidos em [`src/lib/vipPackages.js`](src/lib/vipPackages.js). Asgard, Valhalla e Ragnarok incluem materiais no lugar dos antigos itens embalados. Ragnarok exige a escolha de exatamente uma montaria.

A doação normal entrega somente GlitnirCoin. O valor e a quantidade vêm da tabela global `gc_tabelas`, em `server_1`. Quando ela está vazia, são utilizadas as opções padrão de [`src/lib/donationOptions.js`](src/lib/donationOptions.js), compartilhadas com o Financeiro.

Após a confirmação, o servidor registra a doação e o lançamento financeiro em uma transação, antes de iniciar o envio. Repetir a mesma operação não cria um segundo lançamento.

No histórico, use **Enviar pendentes** para retomar uma entrega. Cada item é enviado por RCON com:

```text
consoleCommand mpmail send <SteamID> <prefab> <quantidade>
```

Itens entregues são ignorados nas próximas tentativas. Resultados incertos exigem conferência no jogo; itens com falha ou conferidos como não entregues podem ser reenviados. O Financeiro marca a entrega como concluída quando todos os itens estiverem entregues ou conferidos como entregues. Uma falha mantém o recebimento registrado e o envio pendente.

No Financeiro, **Doação avulsa** registra apenas o recebimento, sem enviar itens. Reposições antigas permanecem identificadas no histórico, mas não há opção para criar novas reposições.

Os códigos de itens precisam ser validados no servidor real. Os testes automatizados de entrega utilizam RCON simulado e não enviam itens a jogadores reais.

## Comandos

| Comando | Finalidade |
| --- | --- |
| `npm run dev` | Iniciar o frontend com Vite. |
| `npm run build` | Gerar o frontend de produção em `dist/`. |
| `npm run preview` | Visualizar o build do frontend localmente; não executa as APIs. |
| `npm test` | Executar os testes em `tests/` com o runner do Node.js. |
| `npm run lint` | Verificar erros com ESLint. |
| `npm run lint:fix` | Aplicar correções automáticas do ESLint. |
| `npm run typecheck` | Verificar os tipos conforme `jsconfig.json`. |

## Publicação

Para publicar na Vercel, configure o projeto com build `npm run build` e diretório de saída `dist`. Mantenha as funções de `api/` no mesmo projeto e configure as variáveis públicas no ambiente de build e as credenciais privadas no ambiente das funções.

O arquivo `vercel.json` contém a regra de fallback para as rotas do frontend. A hospedagem precisa atender também às rotas `/api/*`; publicar somente `dist/` em uma hospedagem estática não disponibiliza as integrações.

Antes da publicação, aplique as migrações pendentes, confira a configuração de autenticação do Supabase e execute as verificações de build, testes, lint e tipos. No ambiente publicado, valide login, permissões e acesso às APIs; entregas reais exigem conferência no servidor de jogo.

## Estrutura

- `src/pages/`: telas do painel.
- `src/components/`: componentes e controles de acesso.
- `src/api/dbClient.js`: cliente Supabase e acesso aos dados.
- `src/lib/`: autenticação, permissões e regras de negócio.
- `api/`: funções de backend e integrações.
- `supabase/migrations/`: evolução do banco de dados.
- `tests/`: testes de permissões, segurança, paginação, doações e entregas.
- `scripts/`: utilitários, incluindo a geração do catálogo de itens.
- [`docs/prefabs-glitnir-awakening.md`](docs/prefabs-glitnir-awakening.md): documentação dos prefabs de itens.
