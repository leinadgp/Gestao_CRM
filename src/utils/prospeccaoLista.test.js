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
  it('montarLinhas usa o telefone do órgão', () =>
    expect(montarLinhas([{ id: 9, nome: 'X', estado: 'RS', cidade: 'X', telefones: '(51) 3333-0000', contatos: [] }])[0].cobertura.status).toBe('parcial'));
});
