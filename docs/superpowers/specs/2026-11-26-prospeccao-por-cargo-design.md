# Prospecção por cargo — design

Data: 2026-11-26 · Repositórios: backend (`server CRUD`) e frontend (`frontend-crm`)

## Intenção

A cliente faz levantamento de contatos por cargo: escolhe um cargo (ex.: Secretária da
Fazenda) e percorre as prefeituras para descobrir quem ocupa esse cargo e como falar com ele.
Ela precisa de uma lista de trabalho que mostre, prefeitura a prefeitura, se aquele cargo já
tem contato completo, parcial ou nenhum, e que permita completar o dado ali mesmo.

Hoje o dado existe (contato tem `empresa_id` e `cargos_json`), mas não há visão por cargo. Ex.:
no banco local, "Secretária da Fazenda" cobre 22 das 2.600 prefeituras.

## Objetivos

- Escolher **um cargo** e ver todas as prefeituras com uma cor de cobertura:
  - 🟢 **verde**: tem o e-mail do contato do cargo **e** o telefone da prefeitura
  - 🟠 **laranja**: tem só um dos dois
  - ⚪ **cinza**: nenhum dos dois
- Filtrar por UF (várias), status (cor) e nome da cidade; ordenar por UF, cidade ou status.
- Resumo no topo: quantas verdes, laranjas e cinzas no filtro atual.
- Abrir uma prefeitura, ver e corrigir o telefone dela, ver os contatos daquele cargo,
  **editar** um existente (nome e e-mail) ou **cadastrar um novo** já com prefeitura e cargo
  preenchidos.

> **Revisão (Daniel, 2026-11-26, depois da 1ª publicação):** do contato só se controla o
> e-mail — a equipe liga para o número da prefeitura. O telefone que conta passou a ser
> `empresas.telefones`; telefone e WhatsApp do contato deixaram de contar e saíram do
> formulário (o que já está gravado é preservado). Daniel escolheu esta regra (laranja = só um
> dos dois) em vez de "o e-mail decide", sabendo que prefeitura com telefone e sem e-mail do
> cargo fica laranja.
- Depois de salvar, a cor da linha atualiza sem perder filtros nem posição.

## Não-objetivos

- Registrar "pesquisei e não achei" — o status vem só dos contatos cadastrados.
- Criar negociações ou mexer no funil.
- Alterar o banco (nenhuma tabela ou coluna nova).
- Item novo no menu lateral; exportação da lista (dá para somar depois com o `BotaoExportar`).

## Anti-objetivos

- Poluir funil, métricas ou dashboard com registros de levantamento.
- Quebrar ou inchar a tela de Órgãos Públicos (`Empresas.jsx`, 1.558 linhas).

## Abordagens consideradas

| | Abordagem | Troca |
|---|---|---|
| A | Modal grande dentro de Órgãos Públicos | Sem tela nova, mas cadastro vira modal sobre modal, lista de 2.600 linhas apertada, filtros se perdem ao recarregar, código entra no `Empresas.jsx` |
| **B** | **Tela própria `/empresas/prospeccao`, aberta por botão em Órgãos Públicos** | Tela cheia, um modal só para o cadastro, filtros na URL, arquivo separado |
| C | Grade prefeitura × todos os cargos | 26 colunas; ela trabalha um cargo por vez |

**Escolhida: B** (Daniel, 2026-11-26). Levantamento é trabalho de horas: filtros precisam
sobreviver a um recarregamento, e a lista precisa de espaço.

## Decisões de como

**Tomadas com o Daniel**
- Tela própria em `/empresas/prospeccao`, acessada por botão "Prospecção" no cabeçalho de
  Órgãos Públicos, com "← Órgãos Públicos" para voltar. Fora do menu lateral.
- As três cores e suas regras, como acima.

**Minhas — conferir**
1. **Vários contatos do mesmo cargo na mesma prefeitura** (219 casos no banco local): basta
   um deles ter e-mail válido.
2. **Telefone que conta**: `empresas.telefones` preenchido (ver Revisão acima). Gravado pelo
   modal via `PATCH /empresas/:id/telefones`, que mexe só nessa coluna.
3. **E-mail que conta**: e-mail em `emails_json` que **não** esteja em `emails_falhos`
   (comparação sem diferenciar maiúsculas). Um e-mail que voltou com erro não é contato
   útil; a prefeitura cai de cor e sinaliza que precisa pesquisar de novo.
4. **"Não quero e-mail", "não quero ligação" e congelamento não mudam a cor.** É um
   levantamento de dado, não de permissão de contato.
5. **Tipo de órgão**: filtro com padrão "Prefeitura" (há câmaras, autarquia e consórcio na base).
6. **Cargo** é escolhido da lista de `GET /cargos` e comparado pelo nome exato em `cargos_json`.
7. Sem cargo escolhido, a tela pede para escolher um — não carrega nada.

## Peças

**Backend** — `GET /empresas/prospeccao?cargo=<nome>&tipo_orgao=<tipo>` (com `verificarToken`).
Devolve todas as empresas do tipo (`id, nome, cidade, estado, tipo_orgao, telefones`), cada
uma com os contatos daquele cargo e seus `emails_com_erro`. A cor é calculada no frontend
(`coberturaDoCargo`). Somente leitura. `PATCH /empresas/:id/telefones` grava só o telefone do
órgão.

**Frontend**
- `src/pages/Prospeccao.jsx` — a tela; filtros e ordenação no endereço (`useSearchParams`),
  filtro/ordenação/paginação no cliente (2.600 linhas é leve).
- Rota em `App.jsx`. A permissão vem sozinha: `pathParaModulo` casa `/empresas/...` com o
  módulo `empresas`.
- Função pura `coberturaDoCargo(contatos, telefonesOrgao)` que dá a cor, com teste (vitest).
- Modal da prefeitura: mostra e edita o telefone do órgão, lista contatos do cargo, edita nome
  e e-mail via `PUT /contatos/:id` (reenviando o resto como estava), cria via `POST /contatos`
  com `empresa_id` e o cargo já marcados. Depois de salvar, recarrega os dados e mantém filtros
  e página.

## Restrições

- **Cadastrar ou editar contato aqui tem o mesmo efeito de fazer isso em Contatos**: com
  e-mail e cargo, o backend inscreve o contato nas campanhas rodando que miram aquele cargo
  (`enrollContatoEmCampanhasAtivas`). Comportamento existente, mantido.
- O backend recusa e-mail que já pertence a outro contato; a tela mostra essa mensagem.
- Publicação: **backend primeiro, frontend depois**. Tudo testado local antes, push só com
  aprovação.

## Fica para quem constrói

Layout exato da tabela e do modal (seguindo o padrão visual de `Empresas.jsx`), tamanho da
página, formato do SQL e se o modal de contato reaproveita algo de `Contatos.jsx`/`Empresas.jsx`
ou nasce enxuto.
