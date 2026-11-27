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

**Entregas VIP**

A tela `/vip-deliveries` substitui o comparador de Mods. Antes de publicar essa versão, aplique a migração `supabase/migrations/20261127_000040_vip_deliveries.sql` no Supabase. Ela preserva as tabelas VIP antigas e cria `vip_package_deliveries`, vinculando cada item ao histórico de envios existente. A API utiliza as mesmas variáveis Supabase e RCON do envio individual.

Selecione servidor, jogador e pacote e clique em **Enviar pacote**. Após uma única confirmação, o pacote é registrado e enviado automaticamente. Ragnarok exige exatamente uma montaria. O sistema gera a identificação da operação sem solicitar referência de compra. No histórico abaixo, use **Enviar pendentes** para retomar uma entrega: cada item usa `consoleCommand mpmail send <SteamID> <prefab> <quantidade>`. Itens entregues são ignorados nas próximas tentativas; resultados incertos exigem conferência no jogo. O administrador pode repetir itens com falha ou confirmados como não entregues. Não há soma de níveis nem lançamento financeiro automático.

Os códigos fornecidos ainda precisam ser validados no servidor real. Os testes automatizados utilizam RCON simulado e não enviam itens a jogadores reais.
