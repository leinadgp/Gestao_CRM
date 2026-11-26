# Prospecção por Cargo — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tela `/empresas/prospeccao` que, para um cargo escolhido, lista os órgãos com cor de cobertura (verde/laranja/cinza) e permite cadastrar ou completar o contato daquele cargo ali mesmo.

**Architecture:** O backend ganha uma rota só de leitura que devolve os órgãos com os contatos do cargo (sem calcular cor). As regras de cor, filtro, ordenação e montagem dos corpos de POST/PUT ficam em funções puras no frontend, testadas com vitest. A tela e o modal só ligam essas funções à API.

**Tech Stack:** Node/Express + `pg` (backend, sem framework de teste); React 19 + Vite + styled-components + axios + react-router-dom + vitest (frontend).

**Spec:** `docs/superpowers/specs/2026-11-26-prospeccao-por-cargo-design.md`

**Desvio do spec (decidido no plano):** o spec previa a rota devolvendo `tem_email`/`tem_telefone` calculados em SQL. O plano move esse cálculo para `coberturaDoCargo` no frontend, porque o backend não tem framework de teste e as 5 regras de cor são o que mais importa testar. A rota devolve os contatos crus (com `emails_com_erro`).

## Global Constraints

- **Nenhuma mudança de banco.** Nenhum DDL novo no `server.js`.
- Desenvolver e testar só contra o backend local `http://localhost:3001` e o banco `crm_dev` em `localhost:5433` (sempre com `-h localhost -p 5433`). Nunca apontar para produção.
- Branch `feat/prospeccao-por-cargo` nos dois repositórios. Frontend: já existe. Backend: criar a partir de `origin/main` (a `main` local está atrasada; o branch atual `fix/pergunta-origem` já foi mergeado em `origin/main`). Não levar `_docs/` nem `undefined/` (não rastreados) para o commit.
- Commits Conventional (`feat:`, `fix:`, `test:`, `refactor:`), corpo em português, terminando com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. **Nenhum push** — Daniel aprova antes; na publicação, backend primeiro.
- Repositório do frontend é público: nada de segredo em arquivo versionado.
- Texto de UI em português com acentos. Rótulos de status exatos: **"Completo"** (verde), **"Parcial"** (laranja), **"Sem contato"** (cinza).
- Rota `/empresas/prospeccao`, título do Header **"Prospecção por Cargo"**. Sem item no menu lateral.
- Padrões existentes: `const API_URL = import.meta.env?.VITE_API_URL || 'https://server-js-gestao.onrender.com';`, cabeçalho `Authorization: Bearer <token do localStorage>`, `useToast()` de `src/componentes/Toast.jsx` para mensagens, Font Awesome `fa-solid`, visual seguindo `src/pages/Empresas.jsx`.
- 50 linhas por página na tabela.

## Review Focus

1. **Editar um contato pela prospecção não pode apagar o que o modal não mostra.** `PUT /contatos/:id` sobrescreve todas as colunas; se o corpo omitir `observacoes`, `formacao`, `nao_quero_email`, `nao_quero_ligacao`, `congelado_ate` ou cargos, eles são zerados. → teste em Task 2.
2. **`cargos_json` em formato objeto `{ "cargos": [...] }`** (541 contatos no banco local) precisa casar com o cargo igual ao formato array. → verificação por `psql` em Task 1.
3. **Contato legado com e-mail só na coluna texto `emails`** (10 no banco local) ou telefone só em `telefones` conta como tendo o dado. → teste em Task 2.
4. **E-mail com erro com caixa/espaço diferente** (`" Joao@X.gov.br"` em `emails_com_erro` vs `"joao@x.gov.br"` no contato) continua descontado; contato com dois e-mails, um com erro, continua com e-mail. → teste em Task 2.
5. **Órgão sem UF** (15 no banco local) aparece só quando nenhuma UF está filtrada e vai para o fim na ordenação por UF, nas duas direções. → teste em Task 3.

---

### Task 1: Rota `GET /empresas/prospeccao` (backend)

**Files:**
- Modify: `C:\Users\Daniel Guimarães\Desktop\Desktop\server CRUD\server.js` — nova rota logo depois de `app.get('/empresas', ...)` (hoje ~linha 2185-2191)

**Interfaces:**
- Produces: `GET /empresas/prospeccao?cargo=<nome>&tipo_orgao=<tipo>` com `verificarToken`.
  - `cargo` obrigatório (trim); vazio → `400 { erro: 'Informe o cargo.' }`.
  - `tipo_orgao` opcional; ausente → todos os tipos.
  - `200`: `Array<{ id, nome, cidade, estado, tipo_orgao, contatos: ContatoProspeccao[] }>`, ordenado por `estado NULLS LAST, nome`. Todo órgão do tipo vem, mesmo sem contato (`contatos: []`).
  - `ContatoProspeccao` = `sanitizarContatoRow(c.*)` + `emails_com_erro: string[]` (valores de `emails_falhos.email_com_erro` com `contato_id = c.id`).
  - Erro interno → `500 { erro: 'Erro ao buscar prospecção.' }` com `console.error`.

- [ ] **Step 1: Criar o branch do backend**

```bash
cd "C:/Users/Daniel Guimarães/Desktop/Desktop/server CRUD"
git fetch origin && git checkout -b feat/prospeccao-por-cargo origin/main
```
Expected: `Switched to a new branch 'feat/prospeccao-por-cargo'`.

- [ ] **Step 2: Implementar a rota**

Duas consultas e agrupamento em JS por `empresa_id`. Órgãos: `SELECT id, nome, cidade, estado, tipo_orgao FROM empresas WHERE ($1::text IS NULL OR tipo_orgao = $1) ORDER BY estado NULLS LAST, nome`. Contatos — o filtro de cargo precisa cobrir os dois formatos de `cargos_json`:

```sql
SELECT c.*,
  COALESCE((SELECT json_agg(ef.email_com_erro) FROM emails_falhos ef WHERE ef.contato_id = c.id), '[]'::json) AS emails_com_erro
FROM contatos c
WHERE c.empresa_id IS NOT NULL
  AND (CASE jsonb_typeof(c.cargos_json)
         WHEN 'array'  THEN c.cargos_json
         WHEN 'object' THEN COALESCE(c.cargos_json->'cargos', '[]'::jsonb)
         ELSE '[]'::jsonb
       END) ? $1
ORDER BY c.nome
```

- [ ] **Step 3: Reiniciar o backend local e gerar um token de teste**

Reiniciar `npm run dev` nesta pasta. Token (sem precisar de senha), rodado na pasta do backend:
```bash
set -a; . ./.env; set +a
TOKEN=$(node -e "console.log(require('jsonwebtoken').sign({id:1,nome:'teste',lastActivity:Math.floor(Date.now()/1000)}, process.env.JWT_SECRET))")
```

- [ ] **Step 4: Verificar contrato e regras de erro**

```bash
curl -s -o /dev/null -w "%{http_code}\n" "http://localhost:3001/empresas/prospeccao" -H "Authorization: Bearer $TOKEN"
curl -s "http://localhost:3001/empresas/prospeccao?cargo=CI-R&tipo_orgao=prefeitura" -H "Authorization: Bearer $TOKEN" \
  | node -e "const a=JSON.parse(require('fs').readFileSync(0));console.log(a.length, a.filter(e=>e.contatos.length).length, JSON.stringify(a.find(e=>e.contatos.length).contatos[0]).slice(0,300))"
```
Expected: primeira linha `400`. Segunda: `2600 <N>` e um contato com `cargos_json` como array e `emails_com_erro` como array.

- [ ] **Step 5: Conferir `<N>` contra o banco (pega o formato objeto de `cargos_json`)**

Na mesma sessão de shell do Step 3 (ou recarregar o `.env` antes):
```bash
PGPASSWORD="$DB_PASSWORD" "/c/Program Files/PostgreSQL/17/bin/psql" -h localhost -p 5433 -U "$DB_USER" -d crm_dev -At -c "
SELECT COUNT(DISTINCT c.empresa_id) FROM contatos c JOIN empresas e ON e.id = c.empresa_id
WHERE e.tipo_orgao = 'prefeitura' AND (
  (jsonb_typeof(c.cargos_json)='array'  AND c.cargos_json ? 'CI-R') OR
  (jsonb_typeof(c.cargos_json)='object' AND c.cargos_json->'cargos' ? 'CI-R'))"
```
Expected: mesmo número `<N>` do Step 4. Repetir os Steps 4-5 com um cargo acentuado da lista de `GET /cargos` (a URL do curl com `--data-urlencode`/`-G`) para confirmar acento e parênteses.

- [ ] **Step 6: Commit**

```bash
git add server.js
git commit -m "feat: adiciona rota de prospecção por cargo nos órgãos públicos" -m "Lista os órgãos com os contatos de um cargo e os e-mails com erro de cada um, para a tela de prospecção calcular a cobertura." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 2: Regras de cobertura e corpos de contato (frontend, puro)

**Files:**
- Create: `src/utils/prospeccao.js`
- Test: `src/utils/prospeccao.test.js`

**Interfaces:**
- Consumes: `normalizarListaJson`, `normalizarCargosJson` de `src/utils/jsonHelpers.js`.
- Produces (todas exportadas de `src/utils/prospeccao.js`):
  - `STATUS_COBERTURA = { COMPLETO: 'completo', PARCIAL: 'parcial', VAZIO: 'vazio' }`
  - `ROTULO_STATUS = { completo: 'Completo', parcial: 'Parcial', vazio: 'Sem contato' }`
  - `separarLista(texto: string): string[]` — divide por `,` `;` ou quebra de linha, `trim`, remove vazios.
  - `emailsValidos(contato): string[]` — e-mails de `emails_json` (se vazio, `separarLista(contato.emails)`), menos os que estão em `emails_com_erro`, comparando com `trim().toLowerCase()`. Devolve os e-mails na grafia original.
  - `telefonesDoContato(contato): string[]` — `telefones_json` (se vazio, `separarLista(contato.telefones)`) mais `whatsapp_pessoal` se preenchido.
  - `coberturaDoCargo(contatos: ContatoProspeccao[]): { status: 'completo'|'parcial'|'vazio', temEmail: boolean, temTelefone: boolean }` — união de todos os contatos.
  - `montarPayloadNovoContato(form: { nome, emails, telefones, whatsapp }, empresaId: number, cargo: string): object` — corpo do `POST /contatos`.
  - `montarPayloadEdicaoContato(original: ContatoProspeccao, form: { nome, emails, telefones, whatsapp }): object` — corpo do `PUT /contatos/:id`.
  - `form.emails` e `form.telefones` são o texto digitado (separado por vírgula).

- [ ] **Step 1: Escrever os testes que falham**

`src/utils/prospeccao.test.js` (padrão de `src/utils/filtroCursoDashboard.test.js`):

```js
import { describe, it, expect } from 'vitest';
import { coberturaDoCargo, emailsValidos, separarLista, montarPayloadNovoContato, montarPayloadEdicaoContato } from './prospeccao.js';

const c = (over = {}) => ({ id: 1, nome: 'Ana', emails_json: [], telefones_json: [], whatsapp_pessoal: '', emails_com_erro: [], ...over });

describe('coberturaDoCargo', () => {
  it('sem contatos é vazio', () => expect(coberturaDoCargo([]).status).toBe('vazio'));
  it('contato sem e-mail nem telefone é vazio', () => expect(coberturaDoCargo([c()]).status).toBe('vazio'));
  it('só e-mail é parcial', () => expect(coberturaDoCargo([c({ emails_json: ['a@x.br'] })])).toEqual({ status: 'parcial', temEmail: true, temTelefone: false }));
  it('só WhatsApp é parcial', () => expect(coberturaDoCargo([c({ whatsapp_pessoal: '(51) 99999-0000' })])).toEqual({ status: 'parcial', temEmail: false, temTelefone: true }));
  it('e-mail e telefone no mesmo contato é completo', () => expect(coberturaDoCargo([c({ emails_json: ['a@x.br'], telefones_json: ['5133330000'] })]).status).toBe('completo'));
  it('e-mail num contato e telefone em outro é completo', () =>
    expect(coberturaDoCargo([c({ emails_json: ['a@x.br'] }), c({ id: 2, telefones_json: ['5133330000'] })]).status).toBe('completo'));
  it('único e-mail com erro não conta, mesmo com caixa e espaço diferentes', () =>
    expect(coberturaDoCargo([c({ emails_json: ['joao@x.gov.br'], telefones_json: ['1'], emails_com_erro: [' Joao@X.gov.br'] })])).toEqual({ status: 'parcial', temEmail: false, temTelefone: true }));
  it('dois e-mails, um com erro, ainda tem e-mail', () =>
    expect(coberturaDoCargo([c({ emails_json: ['a@x.br', 'b@x.br'], emails_com_erro: ['a@x.br'] })]).temEmail).toBe(true));
  it('e-mail legado só na coluna texto conta', () => expect(coberturaDoCargo([c({ emails_json: null, emails: 'a@x.br' })]).temEmail).toBe(true));
  it('telefone legado só na coluna texto conta', () => expect(coberturaDoCargo([c({ telefones_json: null, telefones: '(51) 3333-0000' })]).temTelefone).toBe(true));
  it('não quero e-mail / congelado não mudam a cor', () =>
    expect(coberturaDoCargo([c({ emails_json: ['a@x.br'], telefones_json: ['1'], nao_quero_email: true, congelado_ate: '2099-01-01' })]).status).toBe('completo'));
});

describe('emailsValidos', () => {
  it('mantém a grafia original e tira os com erro', () =>
    expect(emailsValidos(c({ emails_json: ['A@x.br', 'b@x.br'], emails_com_erro: ['b@X.BR'] }))).toEqual(['A@x.br']));
});

describe('separarLista', () => {
  it('aceita vírgula, ponto e vírgula e quebra de linha', () => expect(separarLista(' a@x.br, b@x.br;c@x.br\n ,')).toEqual(['a@x.br', 'b@x.br', 'c@x.br']));
  it('texto vazio ou nulo vira lista vazia', () => { expect(separarLista('')).toEqual([]); expect(separarLista(null)).toEqual([]); });
});

describe('montarPayloadNovoContato', () => {
  it('liga ao órgão e ao cargo escolhidos', () =>
    expect(montarPayloadNovoContato({ nome: ' Ana ', emails: 'a@x.br, b@x.br', telefones: '', whatsapp: '' }, 7, 'Secretária da Fazenda'))
      .toEqual({ nome: 'Ana', emails_json: ['a@x.br', 'b@x.br'], telefones_json: [], whatsapp_pessoal: '', cargos_json: ['Secretária da Fazenda'], empresa_id: 7 }));
});

describe('montarPayloadEdicaoContato', () => {
  const original = c({
    emails_json: ['a@x.br'], cargos_json: { cargos: ['Fazenda', 'Tributos'] }, empresa_id: 7,
    observacoes: 'ligar de manhã', formacao: 'Contador', nao_quero_email: true, nao_quero_ligacao: true,
    congelado_ate: '2026-12-31T00:00:00.000Z',
  });
  const p = montarPayloadEdicaoContato(original, { nome: 'Ana B', emails: 'a@x.br', telefones: '5133330000', whatsapp: '51999990000' });
  it('aplica o que foi editado', () => {
    expect(p.nome).toBe('Ana B');
    expect(p.telefones_json).toEqual(['5133330000']);
    expect(p.whatsapp_pessoal).toBe('51999990000');
  });
  it('preserva o que o modal não mostra', () => {
    expect(p).toMatchObject({ empresa_id: 7, observacoes: 'ligar de manhã', formacao: 'Contador', nao_quero_email: true, nao_quero_ligacao: true, congelado_ate: '2026-12-31T00:00:00.000Z' });
    expect(p.cargos_json).toEqual(['Fazenda', 'Tributos']);
  });
});
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run src/utils/prospeccao.test.js`
Expected: FAIL — `Failed to resolve import "./prospeccao.js"`.

- [ ] **Step 3: Implementar `src/utils/prospeccao.js`** com as assinaturas do bloco Interfaces. Nomes/trim: `montarPayloadNovoContato` faz `trim` no nome e no WhatsApp.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run src/utils/prospeccao.test.js` → todos PASS. Depois `npm test` → suíte inteira PASS.

- [ ] **Step 5: Commit**

```bash
git add src/utils/prospeccao.js src/utils/prospeccao.test.js
git commit -m "feat: regras de cobertura de contato por cargo para a prospecção" -m "Verde com e-mail e telefone, laranja com um dos dois, cinza sem nada. E-mail com erro não conta; editar contato preserva os campos que o modal não mostra." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3: Filtros, ordenação e URL da lista (frontend, puro)

**Files:**
- Create: `src/utils/prospeccaoLista.js`
- Test: `src/utils/prospeccaoLista.test.js`

**Interfaces:**
- Consumes: `coberturaDoCargo` (Task 2); `normalizarTexto` de `src/utils/normalizarTexto.js`.
- Produces (exportadas de `src/utils/prospeccaoLista.js`):
  - `FILTROS_PADRAO = { cargo: '', ufs: [], status: '', tipo: 'prefeitura', busca: '', ordem: 'uf', dir: 'asc' }` — `tipo: 'todos'` significa sem filtro de tipo; `status` é `''` ou um valor de `STATUS_COBERTURA`.
  - `lerFiltrosDaUrl(params: URLSearchParams): Filtros` — `ufs` vem como `RS,SC`; valor ausente ou inválido cai no padrão.
  - `filtrosParaUrl(filtros: Filtros): Record<string,string>` — omite o que é igual ao padrão.
  - `montarLinhas(empresas: RespostaApi[]): Linha[]` — `Linha = { ...empresa, cobertura: coberturaDoCargo(empresa.contatos) }`.
  - `filtrarLinhas(linhas, { ufs, status, busca }): Linha[]` — busca por `normalizarTexto` em `nome` + `cidade`.
  - `ordenarLinhas(linhas, ordem: 'uf'|'cidade'|'status', dir: 'asc'|'desc'): Linha[]` — novo array. `dir` inverte só a chave principal; desempate sempre UF asc, depois cidade asc (`localeCompare(_, 'pt-BR')`). Peso de status: vazio 0, parcial 1, completo 2. UF vazia fica sempre depois das preenchidas — como chave principal (nas duas direções) e no desempate. `cidade` usa `cidade || nome`.
  - `contarPorStatus(linhas): { completo: number, parcial: number, vazio: number }`
  - `ufsPresentes(linhas): string[]` — UFs não vazias, ordenadas, sem repetir.

- [ ] **Step 1: Escrever os testes que falham**

```js
import { describe, it, expect } from 'vitest';
import { FILTROS_PADRAO, lerFiltrosDaUrl, filtrosParaUrl, montarLinhas, filtrarLinhas, ordenarLinhas, contarPorStatus, ufsPresentes } from './prospeccaoLista.js';

const linha = (id, estado, cidade, status) => ({ id, nome: `Prefeitura de ${cidade}`, estado, cidade, cobertura: { status } });
const L = [linha(1, 'SC', 'Joinville', 'completo'), linha(2, 'RS', 'Bagé', 'vazio'), linha(3, null, 'Sem UF', 'parcial'), linha(4, 'RS', 'Agudo', 'parcial')];
const ids = (ls) => ls.map((l) => l.id);

describe('ordenarLinhas', () => {
  it('por UF asc, cidade asc, sem UF no fim', () => expect(ids(ordenarLinhas(L, 'uf', 'asc'))).toEqual([4, 2, 1, 3]));
  it('por UF desc mantém sem UF no fim', () => expect(ids(ordenarLinhas(L, 'uf', 'desc'))).toEqual([1, 4, 2, 3]));
  it('por status asc põe o que falta primeiro', () => expect(ids(ordenarLinhas(L, 'status', 'asc'))).toEqual([2, 4, 3, 1]));
  it('não altera o array recebido', () => { const copia = [...L]; ordenarLinhas(L, 'cidade', 'asc'); expect(L).toEqual(copia); });
});

describe('filtrarLinhas', () => {
  it('várias UFs', () => expect(ids(filtrarLinhas(L, { ufs: ['RS', 'SC'], status: '', busca: '' }))).toEqual([1, 2, 4]));
  it('órgão sem UF só aparece sem filtro de UF', () => {
    expect(ids(filtrarLinhas(L, { ufs: [], status: '', busca: '' }))).toContain(3);
    expect(ids(filtrarLinhas(L, { ufs: ['RS'], status: '', busca: '' }))).not.toContain(3);
  });
  it('status', () => expect(ids(filtrarLinhas(L, { ufs: [], status: 'parcial', busca: '' }))).toEqual([3, 4]));
  it('busca sem acento e sem caixa', () => expect(ids(filtrarLinhas(L, { ufs: [], status: '', busca: 'BAGE' }))).toEqual([2]));
});

describe('URL', () => {
  it('ida e volta preserva cargo com acento e parênteses e várias UFs', () => {
    const f = { ...FILTROS_PADRAO, cargo: 'Secretário(a) Adjunto(a)', ufs: ['RS', 'SC'], status: 'vazio', ordem: 'status' };
    expect(lerFiltrosDaUrl(new URLSearchParams(filtrosParaUrl(f)))).toEqual(f);
  });
  it('URL vazia dá o padrão', () => expect(lerFiltrosDaUrl(new URLSearchParams(''))).toEqual(FILTROS_PADRAO));
  it('valores inválidos caem no padrão', () =>
    expect(lerFiltrosDaUrl(new URLSearchParams('status=xyz&ordem=foo&dir=up'))).toMatchObject({ status: '', ordem: 'uf', dir: 'asc' }));
  it('padrão não vai para a URL', () => expect(filtrosParaUrl(FILTROS_PADRAO)).toEqual({}));
});

describe('contarPorStatus / ufsPresentes / montarLinhas', () => {
  it('conta por status', () => expect(contarPorStatus(L)).toEqual({ completo: 1, parcial: 2, vazio: 1 }));
  it('UFs presentes ordenadas, sem vazio', () => expect(ufsPresentes(L)).toEqual(['RS', 'SC']));
  it('montarLinhas calcula a cobertura', () =>
    expect(montarLinhas([{ id: 9, nome: 'X', estado: 'RS', cidade: 'X', contatos: [] }])[0].cobertura.status).toBe('vazio'));
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run src/utils/prospeccaoLista.test.js` → FAIL (import não resolve).

- [ ] **Step 3: Implementar `src/utils/prospeccaoLista.js`** conforme Interfaces.

- [ ] **Step 4: Rodar e ver passar** — o arquivo de teste PASS; `npm test` inteiro PASS.

- [ ] **Step 5: Commit**

```bash
git add src/utils/prospeccaoLista.js src/utils/prospeccaoLista.test.js
git commit -m "feat: filtros, ordenação e URL da lista de prospecção" -m "Filtra por UF, status e busca; ordena por UF, cidade ou status; guarda os filtros na URL." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4: Tela de prospecção, rota e botão em Órgãos Públicos

**Files:**
- Create: `src/constants/tiposOrgao.js`
- Create: `src/pages/Prospeccao.jsx`
- Modify: `src/App.jsx` (import + rota, junto das outras ~linha 115)
- Modify: `src/pages/Empresas.jsx` — remover `TIPOS_ORGAO`/`labelTipoOrgao` locais (~linhas 46-54) e importar da constante; botão no cabeçalho (~linhas 465-481)

**Interfaces:**
- Consumes: Task 1 (rota), Task 2 (`ROTULO_STATUS`, `emailsValidos`, `telefonesDoContato`), Task 3 (todas).
- Produces:
  - `src/constants/tiposOrgao.js`: `TIPOS_ORGAO` (os 4 `{ valor, rotulo }` hoje em `Empresas.jsx`) e `labelTipoOrgao(valor): string` (mesmo comportamento atual, padrão `'Prefeitura'`).
  - `export function Prospeccao()` em `src/pages/Prospeccao.jsx`. Ela é quem abre o modal da Task 5 e expõe `recarregar({ silencioso: true })` para ele.

**O que a tela faz:**
- Filtros vivem na URL (`useSearchParams` + `lerFiltrosDaUrl`/`filtrosParaUrl`, `replace: true`). Página atual em estado local, volta a 1 quando um filtro muda.
- Controles: cargo (`<select>` com os nomes de `GET /cargos`, ordem alfabética), tipo de órgão (`TIPOS_ORGAO` + "Todos"), chips de UF (`ufsPresentes`, liga/desliga várias), status (Todos/Completo/Parcial/Sem contato), busca, ordenação clicando no cabeçalho da coluna.
- Sem cargo: mensagem "Escolha um cargo para ver a cobertura." e nenhuma chamada à rota.
- Busca `GET /empresas/prospeccao` com `params: { cargo, tipo_orgao }` (omite `tipo_orgao` se `'todos'`) sempre que cargo ou tipo mudam. Resposta de um cargo antigo não pode sobrescrever a do atual (descartar resposta cujo cargo/tipo não é mais o vigente).
- `recarregar({ silencioso: true })` busca de novo sem esvaziar a tabela nem voltar a página.
- Resumo: três contadores (`contarPorStatus` sobre as linhas filtradas por UF/busca, antes do filtro de status); clicar num contador liga/desliga aquele status.
- Tabela: bolinha de cor (verde, laranja, cinza — usar os tons de sucesso/aviso/neutro já usados em `Empresas.jsx`) + rótulo `ROTULO_STATUS`, UF (`—` se vazia), órgão/cidade, resumo do contato (nome do primeiro contato, primeiro e-mail válido, primeiro telefone; `+N` se houver mais contatos; `—` se nenhum) e botão "Cadastrar" (cinza) ou "Abrir" (demais). 50 por página.
- Botão em `Empresas.jsx`: `InfoButton` "Prospecção" com ícone `fa-solid fa-list-check`, navegando para `/empresas/prospeccao` (`useNavigate`). Na tela nova, link "← Órgãos Públicos" para `/empresas`.
- Rota em `App.jsx`: `<Route path="/empresas/prospeccao" element={<RotaProtegida titulo="Prospecção por Cargo"><Prospeccao /></RotaProtegida>} />`. A permissão vem de `pathParaModulo` (prefixo `/empresas`), nada a mudar em `permissoes.js`.

- [ ] **Step 1: Extrair `src/constants/tiposOrgao.js` e trocar `Empresas.jsx` para importar dela**

- [ ] **Step 2: Rodar a suíte** — `npm test` PASS (nada de lógica mudou).

- [ ] **Step 3: Criar `src/pages/Prospeccao.jsx`, a rota e o botão** (por enquanto "Abrir"/"Cadastrar" só registram o id do órgão aberto em estado; o modal entra na Task 5).

- [ ] **Step 4: Verificar no navegador** (backend local da Task 1 no ar, `npm run dev`)
  - Órgãos Públicos → botão "Prospecção" abre `/empresas/prospeccao`; "← Órgãos Públicos" volta.
  - Sem cargo: mensagem e nenhuma requisição na aba Network.
  - Cargo `CI-R`: contadores somam o total de prefeituras; o número de não-cinzas bate com o `<N>` do Task 1/Step 5.
  - Chips RS + SC, status "Sem contato", ordenar por cidade: URL muda; F5 volta exatamente ao mesmo estado.
  - Cargo com acento/parênteses funciona e sobrevive ao F5.
  - Trocar de cargo rápido duas vezes: fica a lista do último.
  - Tela de Órgãos Públicos continua igual (filtro e exibição de tipo de órgão).

- [ ] **Step 5: Lint** — `npx eslint src/pages/Prospeccao.jsx src/constants/tiposOrgao.js` sem erros; em `Empresas.jsx` e `App.jsx`, nenhum erro de lint nas linhas alteradas.

- [ ] **Step 6: Commit**

```bash
git add src/constants/tiposOrgao.js src/pages/Prospeccao.jsx src/App.jsx src/pages/Empresas.jsx
git commit -m "feat: tela de prospecção por cargo a partir de Órgãos Públicos" -m "Lista os órgãos com a cor de cobertura do cargo escolhido, com filtros por UF, status e tipo guardados na URL." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5: Modal do órgão — ver, editar e cadastrar contato do cargo

**Files:**
- Create: `src/componentes/ModalProspeccaoOrgao.jsx`
- Modify: `src/pages/Prospeccao.jsx` (abrir o modal)

**Interfaces:**
- Consumes: Task 2 (`montarPayloadNovoContato`, `montarPayloadEdicaoContato`, `emailsValidos`, `telefonesDoContato`, `ROTULO_STATUS`); `recarregar` da Task 4.
- Produces: `export function ModalProspeccaoOrgao({ linha, cargo, apiUrl, getHeaders, onFechar, onSalvo })`
  - `linha`: `Linha` atual (a página guarda só o `id` aberto e passa `linhas.find(...)`, para o modal refletir os dados recarregados).
  - `onSalvo(): Promise<void>` — a página chama `recarregar({ silencioso: true })`.

**O que o modal faz:**
- Cabeçalho: nome do órgão, UF, cargo e a cor/rótulo atual da `linha.cobertura`.
- Lista os contatos do cargo: nome, e-mails válidos, e-mails com erro riscados, telefones, WhatsApp; botão "Editar" em cada.
- "+ Novo contato" abre formulário vazio (Nome obrigatório, E-mails, Telefones, WhatsApp; e-mails e telefones separados por vírgula). Editar abre o mesmo formulário preenchido.
- Salvar: `POST /contatos` com `montarPayloadNovoContato(form, linha.id, cargo)` ou `PUT /contatos/:id` com `montarPayloadEdicaoContato(original, form)`. Sucesso → toast `'Contato salvo.'`, fecha o formulário, `await onSalvo()`; o modal continua aberto mostrando a cor nova. Erro → toast com `erro.response?.data?.erro` (inclui "O e-mail X já pertence ao contato ..."), formulário continua aberto com o que foi digitado.
- Botão salvar desabilitado durante o envio (evita contato duplicado por clique duplo).
- `Esc` e clique fora fecham (sem salvar).

- [ ] **Step 1: Criar o componente e ligá-lo na página**

- [ ] **Step 2: Verificar no navegador** (cargo de teste no banco local; dados locais podem ser alterados livremente)
  - Linha cinza → "Cadastrar" → novo contato só com e-mail → modal e linha ficam laranja; contador muda; página e filtros não mudam.
  - "Editar" esse contato, adicionar telefone → verde.
  - Contato com observação/formação/"não quero e-mail" preenchidos (preparar via tela de Contatos): editar só o telefone pela prospecção e conferir no banco que nada se perdeu:
    ```bash
    PGPASSWORD="$DB_PASSWORD" "/c/Program Files/PostgreSQL/17/bin/psql" -h localhost -p 5433 -U "$DB_USER" -d crm_dev -At -c "SELECT observacoes, formacao, nao_quero_email, nao_quero_ligacao, congelado_ate, cargos_json FROM contatos WHERE id = <id>"
    ```
    Expected: mesmos valores de antes da edição.
  - Cadastrar com um e-mail que já existe em outro contato → toast com a mensagem do backend; nada salvo; formulário mantém o texto.
  - Contato com `cargos_json` em formato objeto e dois cargos: editar e conferir no banco que os dois cargos continuam (agora como array).

- [ ] **Step 3: Lint** — `npx eslint src/componentes/ModalProspeccaoOrgao.jsx src/pages/Prospeccao.jsx` sem erros.

- [ ] **Step 4: Commit**

```bash
git add src/componentes/ModalProspeccaoOrgao.jsx src/pages/Prospeccao.jsx
git commit -m "feat: cadastro e edição de contato na prospecção por cargo" -m "O modal do órgão lista os contatos do cargo, cadastra novos já ligados ao órgão e ao cargo e atualiza a cor da linha ao salvar." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

## Verificação final

- [ ] `npm test` (frontend) — tudo PASS.
- [ ] `npm run build` (frontend) — build sem erro.
- [ ] Percorrer o fluxo da cliente ponta a ponta no local: Órgãos Públicos → Prospecção → "Secretária da Fazenda" → RS → "Sem contato" → cadastrar 1 → editar outro de laranja para verde → F5 mantém tudo.
- [ ] `git log --oneline origin/main..` nos dois repos mostra só os commits deste plano. **Sem push** — entregar ao Daniel para aprovar; publicação: backend, conferir, depois frontend.
