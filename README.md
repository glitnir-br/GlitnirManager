**Welcome to your Base44 project** 

**About**

View and Edit  your app on [Base44.com](http://Base44.com) 

This project contains everything you need to run your app locally.

**Edit the code in your local development environment**

Any change pushed to the repo will also be reflected in the Base44 Builder.

**Prerequisites:** 

1. Clone the repository using the project's Git URL 
2. Navigate to the project directory
3. Install dependencies: `npm install`
4. Create an `.env.local` file and set the right environment variables

```
VITE_BASE44_APP_ID=your_app_id
VITE_BASE44_APP_BASE_URL=your_backend_url

e.g.
VITE_BASE44_APP_ID=cbef744a8545c389ef439ea6
VITE_BASE44_APP_BASE_URL=https://my-to-do-list-81bfaad7.base44.app
```

Run the app: `npm run dev`

**Publish your changes**

Open [Base44.com](http://Base44.com) and click on Publish.

**Docs & Support**

Documentation: [https://docs.base44.com/Integrations/Using-GitHub](https://docs.base44.com/Integrations/Using-GitHub)

Support: [https://app.base44.com/support](https://app.base44.com/support)

**Doações e entregas**

A tela `/doacoes` reúne doações normais e VIP; `/vip-deliveries` redireciona para ela. Aplique no Supabase, em ordem, as migrações `20261127_000040_vip_deliveries.sql`, `20261128_000041_remove_test_rcon.sql` e `20261128_000042_donation_deliveries.sql` antes de publicar essa versão. As tabelas VIP antigas são preservadas. A API utiliza as mesmas variáveis Supabase e RCON do envio individual.

Selecione servidor, jogador e uma opção da tabela de moedas ou um pacote VIP. Os valores são fixos: Midgard R$ 19,90; Asgard R$ 39,90; Valhalla R$ 59,90; Ragnarok R$ 100,00. Ragnarok exige exatamente uma montaria. Após uma confirmação, o servidor registra a doação e o lançamento financeiro em uma transação, antes de iniciar o envio. Uma repetição da mesma operação não cria um segundo lançamento. A doação normal entrega somente GlitnirCoin, com valor e quantidade obtidos da tabela global de doações (`gc_tabelas`, `server_1`). Quando a tabela está vazia, utiliza os mesmos valores padrão do Financeiro.

No histórico abaixo, use **Enviar pendentes** para retomar uma entrega: cada item usa `consoleCommand mpmail send <SteamID> <prefab> <quantidade>`. Itens entregues são ignorados nas próximas tentativas; resultados incertos exigem conferência no jogo. O administrador pode repetir itens com falha ou confirmados como não entregues. O Financeiro marca a entrega como concluída somente quando todos os itens tiverem sido entregues ou conferidos como entregues. Falhas mantêm o recebimento registrado e o envio pendente. No Financeiro, **Doação avulsa** registra apenas o recebimento, sem enviar itens.

Os códigos fornecidos ainda precisam ser validados no servidor real. Os testes automatizados utilizam RCON simulado e não enviam itens a jogadores reais.
