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
