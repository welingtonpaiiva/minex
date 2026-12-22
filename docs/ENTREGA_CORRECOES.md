# Entrega — fotos, NFC e desempenho

Base: `main`, commit `2b2fe65cc3daa3d9113534f7d04b3a4dd913abd7`. Data: 22/12/2026. O terminal não resolveu github.com; conferir eventuais commits posteriores antes de aplicar.

## Implementado

- Foto selecionada/capturada participa imediatamente do botão Salvar; o formulário aguarda o processamento. Colaborador e foto são gravados na mesma transação. Erro na imagem desfaz a alteração e preserva a foto anterior.
- Cache autenticado compartilhado de fotos; cancelamento sem consumidores, descarte de URLs e limpeza na troca de sessão.
- Catálogo serverless anuncia somente assets presentes: medidor de gás. Quatro referências antigas não possuem seus arquivos no projeto e não foram substituídas por imagens inventadas.
- Listas carregadas apenas na aba/modal necessária; fim das três consultas redundantes de Operações; histórico de acessos carregado somente na aba correspondente.
- Cancelamento de pesquisas obsoletas, atualizações sem sobreposição e recarga pendente após operações. Busca simples/paginada de colaboradores quando conformidade não é necessária.
- Estoque reduz de quatro para três consultas, além da autenticação; totais reaproveitam os contadores.
- Pesquisa NFC em Cadastros, Conformidade, Pessoas e materiais, Estoque, Acessos e Histórico, inclusive a aba de Operações. O ID exato identifica homônimos.
- Captura de Enter/Tab/pausa com prioridade do modal ativo. Administrador vê as operações que a API já autorizava; CONSULTA e CADASTRO continuam sem essas operações.
- Espera artificial de 850 ms removida; identificação com consultas independentes em paralelo. Fila limitada/ordenada para leituras de materiais, cancelamento ao sair e aviso em saturação.
- Consultas em lote de materiais/empréstimos/extravios nas operações individuais, preservando bloqueios ordenados, validação, auditoria, condições de recebimento, rollback e idempotência.
- Inicialização verifica migrations até 8 e campos de monitoramento. Rotas duplicadas de histórico/quantidades removidas.

## Validação e limites

O resultado final está em `VALIDACAO.txt` no pacote. Há testes de persistência com banco fechado/reaberto, JPEG real, falha com rollback, repetição de operações, filtros de homônimos e leitores simulados.

A montagem estática com pacotes externos não equivale ao build oficial. O ambiente não conseguiu instalar as dependências completas nem conectar ao MySQL/TiDB. O build oficial, o app completo no navegador, a concorrência TiDB, o leitor físico e a latência em produção precisam ser validados no destino.

O pacote não inclui banco SQLite, backups, fotos de colaboradores, credenciais, node_modules nem compilados antigos. Não há migrations novas; utiliza a estrutura existente. Não houve commit, push ou deploy.

## Aplicar

1. Atualizar o checkout e criar uma branch.
2. Executar git apply --check no patch. Se houver conflito, integrar manualmente; não forçar.
3. Aplicar e instalar as dependências pelos lockfiles.
4. Executar npm run build, npm run test:changes e as integrações pertinentes.
5. Revisar git diff, commitar e publicar pelo fluxo existente.

Os arquivos modificados também estão em arquivos/ no ZIP, com caminhos relativos preservados, para revisão/aplicação manual. Nunca substituir o banco do ambiente ao aplicar código.
