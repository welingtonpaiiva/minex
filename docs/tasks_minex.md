# Minex — diagnóstico e tasks de melhoria

Data: 22/12/2026. Base consultada: branch `main`, commit `2b2fe65cc3daa3d9113534f7d04b3a4dd913abd7` (23/11/2026).

## Objetivo solicitado

Resolver problemas nas fotos, reduzir a demora para carregar estoque e colaboradores, localizar pessoas aproximando o crachá NFC nos campos de pesquisa, corrigir leitores NFC ausentes e acelerar a leitura e a conclusão de retiradas/devoluções. Executar as tasks separadamente, validando cada uma antes da seguinte.

## Estado inicial do acesso e da validação (antes da implementação)

- A branch mais recente foi conferida na página de branches: `main`. As outras branches são `fix/tidb-cloud`, `Minex-Paiva`, `feat/nfc-verde-tipografia` e `dev-wel`.
- O código completo foi obtido pelo ZIP oficial do GitHub e extraído localmente. É uma cópia do projeto, sem diretório `.git`.
- Duas tentativas de `git clone` falharam por resolução de DNS de `github.com` neste ambiente. Não houve clone bem-sucedido nem configuração de um remoto local.
- Inventário: 129 arquivos de código, SQL e CSS, com aproximadamente 9.681 linhas; 17 arquivos auxiliares/testes no backend e 16 no frontend. A investigação se aprofundou nos fluxos relacionados aos problemas solicitados; o inventário não equivale a uma auditoria linha por linha de todo o produto.
- Os 3 testes de `backend/tests/vercel-entry.test.cjs` passaram durante a análise inicial.
- Build e demais testes não executados: dependências não estão instaladas; acesso de rede do terminal está indisponível. Node local é 24.18.0, enquanto o projeto declara Node 22.x.
- SQLite do repositório consultado somente em leitura: 2.185 colaboradores, 1.000 materiais e migrations numeradas de 1 a 8. Fotos de pessoas e fotos enviadas de materiais têm zero registros nessa cópia. Esses números não representam necessariamente o banco online atual.
- Consultas representativas locais, 20 repetições: itens do estoque ~0,64 ms; página de colaboradores com conformidade ~0,19 ms; NFC exato sem correspondência ~0,02 ms. São consultas SQLite de diagnóstico, não medições dos endpoints completos nem da produção TiDB/Vercel.
- Não houve alteração de código funcional, migração, escrita no banco da aplicação, commit, push ou publicação. Este documento é o resultado desta etapa.

## Evidências encontradas

| Área | Evidência no código | Consequência ou hipótese |
| --- | --- | --- |
| Cadastros | `frontend/src/pages/Cadastro.tsx:27–30` instancia recursos de colaboradores, estoque, categorias e catálogo de fotos, independentemente da aba ativa. | Requisições e atualizações para conteúdo oculto. |
| Atualizações | `frontend/src/hooks/useResource.ts` faz debounce de 200 ms, polling e recarrega em todo aviso global. O contador serial impede respostas antigas na tela, mas não cancela requisições nem impede sobreposição. | Tráfego repetido e competição por conexões. Não há espera fixa de 30 s para toda atualização: existe aviso imediato após gravações. |
| Estoque | `backend/src/routes/stockRoutes.ts:20–28` executa itens, total, contadores e categorias em sequência, após a autenticação consultar o usuário. | Pelo menos cinco consultas ao banco por requisição normal do estoque; impacto depende da latência online. |
| Pessoas | Cadastros e seletores simples usam `/operacao/conformidade`, com subconsultas de treinamentos em vez de uma busca básica de colaboradores. | Trabalho adicional mesmo quando a tela só precisa identificar uma pessoa. Separar usos que realmente precisam da conformidade. |
| Conexão | `backend/src/config/db.ts` usa pool MySQL e a configuração da Vercel sugere duas conexões. `authMiddleware.ts` consulta o usuário em cada chamada autenticada, inclusive fotos. | Possível fila quando listagens, alertas e fotos chegam juntos. Medir antes de aumentar o pool ou alterar autenticação. |
| Fotos de pessoas | `Avatar` em `frontend/src/components/ui.tsx` baixa cada foto autenticada a cada montagem; não compartilha cache de requisições e ignora falhas no download. | A mesma pessoa em vários componentes pode gerar downloads repetidos; falhas aparecem somente como avatar padrão. |
| Fotos de materiais | `MaterialPhoto.tsx` também baixa blobs por componente, sem cache compartilhado nem cancelamento HTTP. | Itens repetidos podem baixar a mesma imagem novamente. O `loading="lazy"` da tag de imagem não adia a chamada Axios que já foi iniciada. |
| Fotos antigas | `PhotoStorage.ts` tenta ler arquivo local quando não há conteúdo persistido no banco. O pacote Vercel exclui uploads locais. | Se houver fotos legadas não importadas no banco online, poderão faltar em produção. Hipótese a confirmar com metadados do ambiente correto. |
| Catálogo de fotos | `MaterialPhotos.ts` verifica a existência das imagens com `fs.existsSync` em `frontend/public` ou `frontend/dist`, enquanto a função da Vercel inclui `backend/dist/**`. | Conferir o pacote real: o catálogo pode ficar vazio se os arquivos estiverem somente na hospedagem estática. Ainda não reproduzido no deploy. |
| NFC nas buscas | Existe `/colaboradores/nfc/:nfcId`; a busca principal de cadastros e a listagem de conformidade pesquisam nome/matrícula e não possuem integração direta com o leitor. | Aproximar o crachá em um campo textual não garante identificação do colaborador. |
| Protocolo NFC | `NfcReaderModal.tsx` instala captura de teclado apenas enquanto aberto e conclui o buffer com Enter. `useBarcodeScanner.ts` aceita Enter, Tab e pausa. | Um leitor configurado com Tab/sem sufixo pode funcionar em materiais e falhar no NFC. Precisa de teste no leitor utilizado. |
| Atraso fixo | `NfcReaderModal.tsx:43` espera 850 ms após encontrar a pessoa antes de chamar a operação seguinte. | Atraso confirmado pelo código, além do tempo de rede. O modal mostra sucesso antes de a ação seguinte terminar. |
| Identificação em sequência | `MaterialOperation.tsx` consulta conformidade e depois empréstimos na devolução; `QuickReturn.tsx` consulta pendências depois da identificação NFC. | Várias etapas de rede até abrir os materiais da pessoa. |
| Descarte de leitura | Em `MaterialOperation.tsx`, o scanner fica desabilitado quando `busy`; `lookupMaterial` também retorna imediatamente se houver operação pendente. | Leituras consecutivas durante uma consulta podem ser perdidas; reproduzir com rajadas antes da correção. |
| Troca automática de tela | `OperationSwitch.tsx:13–15` recebe leitura de materiais no modo Pessoas e muda para Código; o scanner não atua dentro de campos de texto comuns. | O significado da aproximação depende do foco/modal. Não é seguro inferir que todo código numérico seja material ou crachá. |
| Permissões | `canAccessMaterialOperations` em `ui.tsx` exclui ADMINISTRADOR das rotas `/entrada` e `/saida`, embora `canOperate` inclua esse perfil. | Possível explicação para telas/leitores não aparecerem com determinada conta; não mudar a regra sem confirmar o comportamento desejado. |
| Confirmação de devolução | `ReturnNfcConfirmation.tsx` resolve novamente a pessoa e chama o POST; o servidor também confere o vínculo NFC. | Há etapas adicionais, mas validação de identidade e confirmação do recebimento devem ser preservadas. |
| Gravação | `ReturnService.ts` verifica cada empréstimo e chama serviços que executam várias consultas por material dentro da transação. | Número de consultas cresce com os itens. Medir chamadas e duração antes de agrupar operações. |

## Ordem e acompanhamento

Atualização de implementação em 22/12/2026: há correções locais e testes direcionados concluídos. A tabela original de dependências abaixo registra a ordem planejada; não significa que todas as validações online foram realizadas. Veja o acompanhamento atualizado ao final deste documento.

| ID | Task | Depende de |
| --- | --- | --- |
| T01 | Medir o carregamento e a conexão ponta a ponta | Acesso ao ambiente de teste e dependências |
| T02 | Acelerar estoque e colaboradores | T01 |
| T03 | Corrigir carregamento e persistência das fotos | T02; detalhamento do problema percebido |
| T04 | Localizar colaborador pelo crachá nos campos de pesquisa | T02 |
| T05 | Padronizar presença e funcionamento dos leitores NFC | T04 |
| T06 | Acelerar reconhecimento e transição da leitura na interface | T05 |
| T07 | Acelerar a confirmação de retiradas e devoluções | T06 |

### T01 — Medir carregamento e conexão

Objetivo: distinguir espera na interface, requisição HTTP, inicialização da função, aquisição da conexão, consultas SQL, gravação e renderização.

- Preparar checkout Git real quando a resolução de DNS estiver disponível e conferir novamente o HEAD remoto antes de editar.
- Usar Node 22.x e instalar as dependências pelos lockfiles.
- Criar base de teste isolada e registrar baseline dos testes existentes.
- Medir primeira abertura e chamadas subsequentes de estoque, colaboradores, NFC e devoluções, com quantidade de requisições, payloads e consultas. Registrar mediana e p95, tamanho da amostra e ambiente.
- Verificar a fila do pool e a latência entre API e banco; conferir região e configuração efetivas do ambiente, sem supor que a documentação corresponda à produção atual.
- Instrumentar somente o necessário e evitar registrar nomes, NFC, fotos, tokens ou credenciais nos dados de diagnóstico.

Conclusão: relatório comparável com gargalos classificados e metas definidas a partir do baseline. A análise estática e os tempos SQLite deste documento não substituem essa etapa.

### T02 — Acelerar estoque e colaboradores

Arquivos principais: `useResource.ts`, `Cadastro.tsx`, `Estoque.tsx`, `MaterialOperation.tsx`, `QuantityOperation.tsx`, `stockRoutes.ts`, `operationalRoutes.ts`, `ColaboradorService.ts`, `operationUpdates.ts`.

- Habilitar carregamento apenas para a aba/modal/contexto ativo e para a pessoa já selecionada.
- Cancelar consultas substituídas e impedir sobreposição; se uma atualização chegar durante a consulta, executar uma atualização pendente ao final.
- Evitar recarregar categorias e catálogos em toda digitação ou movimentação sem relação com eles.
- Separar busca simples de pessoa do cálculo de conformidade, mantendo a conformidade onde for requisito operacional.
- Medir as consultas do estoque e avaliar reduzir viagens ao banco, cache de metadados e paralelismo limitado. Não aplicar `Promise.all` indiscriminadamente com pool de duas conexões.
- Rever filtros, contadores e planos de consulta; adicionar índices apenas quando sustentados pelas medições e compatíveis com SQLite/TiDB.

Conclusão: abrir uma aba não consulta a outra; a última pesquisa prevalece; atualização após operação funciona na mesma aba e em outras; filtros, paginação, totais e perfis continuam corretos; tempos antes/depois documentados.

### T03 — Fotos de colaboradores e materiais

Arquivos principais: `ui.tsx` (Avatar), `MaterialPhoto.tsx`, `PhotoCapture.tsx`, `useMineMonitoring.ts`, `photoRoutes.ts`, `PhotoStorage.ts`, `MaterialPhotos.ts`, `Cadastro.tsx`, `vercel.json`.

- Esclarecer se o problema relatado é ausência, lentidão, salvamento, câmera ou apresentação. A pergunta foi enviada durante a análise; registrar a resposta antes de fechar o escopo funcional.
- Conferir referências e conteúdos no banco correto, com relatório de ausências por identificador, sem exportar fotos reais desnecessariamente.
- Verificar importação de fotos antigas e disponibilidade do catálogo no pacote Vercel.
- Compartilhar cache autenticado limitado e requisições em andamento para a mesma imagem; cancelar solicitações desnecessárias e liberar URLs de objetos.
- Garantir atualização da foto após salvar e limpeza do cache ao trocar de sessão. Tratar explicitamente falha e permitir nova tentativa.
- Não trocar `no-store` por cache público nem retirar autenticação como solução de desempenho.

Conclusão: enviar, editar, exibir e reabrir uma foto funciona; a mesma imagem não dispara downloads simultâneos duplicados; ausência legítima tem fallback; foto de uma pessoa nunca é associada a outra; modo TV e cadastro funcionam com imagens de teste.

### T04 — Busca de colaborador por aproximação do crachá

Arquivos principais: `Cadastro.tsx`, `Conformidade.tsx`, `QuickReturn.tsx`, `Acessos.tsx`, seletores de operações, `NfcReaderModal.tsx`, `colaboradorRoutes.ts`, `ColaboradorService.ts`.

- Criar controle reutilizável de pesquisa com texto e ação visível de aproximação NFC, reaproveitando a API existente.
- Priorizar Cadastros/Colaboradores e seleção de pessoa em retirada/devolução; aplicar em Conformidade e nas consultas de acesso/histórico em que a pessoa seja filtro.
- Ao ler o crachá, resolver por NFC e selecionar/filtrar por ID da pessoa; não usar o nome como chave e não depender de a pessoa estar na página atual.
- Manter busca textual, limpeza do filtro, paginação, avisos de crachá não vinculado e situação do colaborador.
- Permitir identificar pessoa inativa em consultas; preservar os bloqueios operacionais para retirada e as devoluções permitidas.

Conclusão: aproximar o crachá de uma pessoa cadastrada encontra exatamente seu registro, inclusive com nomes iguais e zeros à esquerda conforme a regra existente; limpar volta à lista; crachá desconhecido não seleciona outra pessoa; pesquisar não grava movimentação.

### T05 — Leitores NFC ausentes e captura consistente

Arquivos principais: `NfcReaderModal.tsx`, `useNfcReader.ts`, `useBarcodeScanner.ts`, `OperationSwitch.tsx`, `App.tsx`, `ui.tsx`, páginas consumidoras.

- Montar matriz tela × perfil × finalidade: identificar, vincular ou confirmar devolução.
- Reproduzir abertura automática, reabertura após fechar, retorno de erros, troca de pessoa, troca de abas e navegação.
- Unificar captura de leitores HID com Enter, Tab e pausa configurada, preservando digitação manual e atalhos.
- Definir prioridade de captura entre modal NFC, busca de pessoa e material. O mesmo evento não pode identificar pessoa e também trocar para devolução por código.
- Investigar a exclusão do administrador nas rotas operacionais como regra existente; não ampliar permissões por suposição.
- Validar com o leitor físico do usuário depois dos testes de teclado simulados.

Conclusão: o leitor aparece nas telas e perfis previstos, um crachá produz uma identificação, o foco correto retorna após erro e nenhuma captura invade formulários fora do contexto.

### T06 — Reconhecimento rápido e transição da leitura

Arquivos principais: `NfcReaderModal.tsx`, `MaterialOperation.tsx`, `QuickReturn.tsx`, `CodeReturn.tsx`, `QuantityOperation.tsx`, `ReturnNfcConfirmation.tsx`, `useBarcodeScanner.ts`.

- Retirar a espera fixa de 850 ms do caminho crítico; preservar retorno visual sem bloquear a continuação.
- Exibir estados distintos: código recebido, identificando, carregando materiais, registrando e concluído. Sucesso de identificação não significa devolução concluída.
- Executar consultas independentes em paralelo quando apropriado ou fornecer resposta de identificação suficiente em uma chamada.
- Tratar leituras consecutivas com fila limitada/ordenação ou retorno explícito, evitando descartar silenciosamente leituras durante `busy`.
- Não reutilizar resposta antiga depois de trocar pessoa, tela ou sessão; cancelar trabalho obsoleto.

Conclusão: não existe a espera artificial; leituras rápidas têm resultado determinístico; não há pessoa/item trocado; erro permite tentar de novo; o operador pode iniciar o próximo atendimento após a confirmação efetiva, sem depender de fotos ou atualização de listas auxiliares.

### T07 — Confirmação rápida de retiradas e devoluções

Arquivos principais: `EmprestimoService.ts`, `ReturnService.ts`, `QuantityService.ts`, `CodeReturnService.ts`, `EmprestimoController.ts`, `ReturnReadings.ts`, `db.ts` e interfaces de confirmação.

- Medir duração da transação e número de consultas por 1, 5 e 20 itens em base isolada; ampliar amostra se o uso real exigir.
- Reduzir leituras redundantes e avaliar operações em lote, mantendo ordem de bloqueio consistente e atomicidade.
- Preservar conferência de NFC, identidade da pessoa, condições APTO/CONFERENCIA/DANIFICADO, auditoria, estoque e controle por quantidade.
- Preservar idempotência: clique duplicado, repetição depois de timeout e concorrência não podem registrar duas baixas ou devolver empréstimo posterior.
- Atualizar o resultado principal assim que o servidor confirmar; atualizar listas auxiliares em seguida com estados corretos.
- Verificar que a devolução da última máscara altera a presença no monitoramento e respeita eventual acesso manual ainda aberto.

Conclusão: a operação grava exatamente uma vez; estoque, histórico, presença e pendências ficam consistentes; falha parcial não deixa baixa incompleta; melhora de tempo comprovada no mesmo ambiente/amostra do baseline.

## Verificação em cada task

Executar os testes existentes relevantes e acrescentar somente cenários necessários para o comportamento corrigido. Usar bases temporárias isoladas. Fazer build de frontend/backend antes de considerar uma alteração pronta e registrar resultado e limitações. Manter um conjunto de mudanças revisável por task; publicar somente quando solicitado.

Cobertura existente a reaproveitar: `operations`, `returns`, `code-returns`, `collaborator-search`, `mask-mine-presence`, `monitoring`, `material-photos`, `vercel-entry`, `nfc-return-tracking`, `scanner-error-recovery`, `quick-returns` e `barcode-functional`.

## Fora deste escopo imediato

Rotas duplicadas, organização de componentes grandes e documentação de deploy foram anotadas na análise inicial. Só devem entrar nestas tasks quando forem causa direta dos comportamentos solicitados, para evitar misturar correções independentes.


## Atualização de implementação e validação — 22/12/2026

As correções estão na cópia local do projeto. Não houve commit, push, deploy, migração nem alteração do banco real. O GitHub continua inacessível por DNS no terminal; o checkout segue sendo a cópia ZIP da `main` consultada inicialmente. Antes de integrar, conferir novamente a branch remota e os possíveis commits posteriores.

| Task | Correção local | Validação ainda pendente |
| --- | --- | --- |
| T01 | Baseline local, contagem de consultas e testes isolados disponíveis. | Mediana/p95 da API e do banco online; build com dependências oficiais. |
| T02 | Recursos desativados em abas e modais ocultos; cancelamento e atualização pendente sem sobreposição; busca simples/paginada de colaboradores; estoque usa três consultas em vez de quatro, além da autenticação. | Comparação de latência em Vercel/TiDB e navegação no app completo. |
| T03 | Cache compartilhado autenticado; catálogo compatível com assets estáticos separados; foto selecionada/capturada participa imediatamente do salvamento; gravação conjunta de colaborador e foto na mesma transação. | Conferir fotos legadas/dados atuais do banco online e validar a publicação. Quatro imagens referenciadas no catálogo não estão presentes no projeto e não foram inventadas/substituídas. |
| T04 | Pesquisa por crachá em Cadastros, Conformidade e Pessoas e materiais, filtrando por ID. | Ampliar para consultas adicionais, se necessário, e validar no leitor do usuário. |
| T05 | Captura compartilhada respeita o modal ativo e aceita Enter, Tab e pausa; cancela identificação ao fechar. | Matriz visual de perfis/telas e leitor físico; a regra existente do administrador não foi alterada. |
| T06 | Removida espera de 850 ms; consultas independentes de identificação em paralelo; fila limitada e ordenada para materiais durante consultas, com cancelamento e erro explícito em saturação. | Teste de uso no balcão e transições no app completo. |
| T07 | Leitura em lote dos materiais, empréstimos e extravios nas operações individuais; bloqueios em ordem estável, auditoria e idempotência mantidos. | Concorrência real no TiDB e lotes mistos/grandes em ambiente de teste. |

### Falha específica do salvamento da foto

A seleção e a captura antes só atualizavam a prévia interna de `PhotoCapture`. A imagem só chegava ao formulário após um segundo clique em “Usar esta foto”. Portanto, era possível clicar em “Salvar cadastro” e gravar somente o colaborador. Esse cenário foi reproduzido pela análise do fluxo e recebeu teste de regressão.

Agora a seleção/captura já fornece a imagem ao formulário. O botão de salvar aguarda o processamento da foto. Para colaboradores, o campo `imagem` segue na mesma requisição de criar/editar: o controlador grava metadados, conteúdo da imagem e vínculo `foto_url` em uma única transação. Se a imagem for inválida ou sua gravação falhar, a transação desfaz também a criação/edição e a interface recebe erro. Uma foto anterior permanece preservada.

A rota `/api/fotos/:colaboradorId` permanece compatível e reutiliza o mesmo serviço de persistência. Os bytes continuam no banco em `foto_conteudos`; novos uploads não dependem de arquivos no disco temporário da Vercel. Fotografias legadas que estejam somente em disco continuam exigindo a importação já prevista pelo projeto; essa condição não foi verificada em produção.

### Resultado dos checks

- **34 testes passaram, zero falhas**, na execução conjunta. Incluem os testes novos, os três da entrada Vercel e seis testes existentes de modelos de monitoramento/tempo de posse.
- Os testes novos usam bases SQLite temporárias isoladas, processamento real de JPEG com Sharp e dependências de infraestrutura substituídas nos testes. Isso não equivale à validação HTTP completa nem à concorrência MySQL/TiDB.
- O teste de persistência fecha/reabre o arquivo do banco e recupera os bytes sem usar uploads locais. Também cobre substituição, tentativas repetidas, criação conjunta, erro de conteúdo e rollback.
- Uma retirada de 20 itens usa seis consultas de leitura na camada de empréstimos; a devolução usa sete. São contagens de consultas dessa camada, não duração total do endpoint nem ganho de tempo medido em produção.
- **117 arquivos TypeScript/TSX sem erros sintáticos** no exame por transpile.
- Montagem das dependências locais de frontend e backend com esbuild passou, tratando pacotes externos e assets públicos como externos. Não é o build oficial com Vite/TypeScript completo, nem uma checagem de todos os tipos.
- Build completo, suíte de integração HTTP existente, MySQL/TiDB, navegador e leitor físico continuam pendentes: o terminal não resolve os hosts externos e as dependências completas do projeto não estão instaladas. Os checks locais usaram TypeScript/Sharp/esbuild já existentes no computador, sem instalar pacotes nem alterar dependências do produto.

Com as dependências de backend/frontend instaladas no ambiente correto, executar `npm run test:changes` pela raiz. A suíte requer Node com `node:sqlite`, disponível nas versões recentes da linha 22. Depois, executar `npm run build` e os testes de integração pertinentes antes de publicar.


## Fechamento do pacote para commit

A entrega também inclui NFC em Estoque, Acessos e Histórico, remoção das consultas redundantes de Operações e carregamento do histórico de acessos sob demanda. O administrador vê agora as operações já autorizadas pela API, corrigindo uma causa de leitor ausente nesse perfil. A inicialização verifica versão 8 e campos necessários. Ver ENTREGA_CORRECOES.md e VALIDACAO.txt para o resultado final e os limites. As pendências restantes exigem ambiente real, leitor físico, fotos estáticas não fornecidas ou importação de fotos legadas.
