import { describe, it, expect } from 'vitest';
import { coberturaDoCargo, emailsValidos, separarLista, montarPayloadNovoContato, montarPayloadEdicaoContato } from './prospeccao.js';

const c = (over = {}) => ({ id: 1, nome: 'Ana', emails_json: [], telefones_json: [], whatsapp_pessoal: '', emails_com_erro: [], ...over });

// O telefone que conta é o do órgão (a equipe liga para a prefeitura); do contato, só o e-mail.
const TEL_ORGAO = '(51) 3333-0000';

describe('coberturaDoCargo', () => {
  it('sem contatos e órgão sem telefone é vazio', () => expect(coberturaDoCargo([], null).status).toBe('vazio'));
  it('sem contatos mas órgão com telefone é parcial', () =>
    expect(coberturaDoCargo([], TEL_ORGAO)).toEqual({ status: 'parcial', temEmail: false, temTelefone: true }));
  it('e-mail do contato com órgão sem telefone é parcial', () =>
    expect(coberturaDoCargo([c({ emails_json: ['a@x.br'] })], '')).toEqual({ status: 'parcial', temEmail: true, temTelefone: false }));
  it('e-mail do contato e telefone do órgão é completo', () =>
    expect(coberturaDoCargo([c({ emails_json: ['a@x.br'] })], TEL_ORGAO)).toEqual({ status: 'completo', temEmail: true, temTelefone: true }));
  it('telefone e WhatsApp do contato não contam', () =>
    expect(coberturaDoCargo([c({ telefones_json: ['5133330000'], telefones: '(51) 3333-0000', whatsapp_pessoal: '51999990000' })], null).status).toBe('vazio'));
  it('telefone do órgão só com espaços não conta', () => expect(coberturaDoCargo([], '   ').status).toBe('vazio'));
  it('e-mail em qualquer contato do cargo vale', () =>
    expect(coberturaDoCargo([c(), c({ id: 2, emails_json: ['b@x.br'] })], TEL_ORGAO).status).toBe('completo'));
  it('único e-mail com erro não conta, mesmo com caixa e espaço diferentes', () =>
    expect(coberturaDoCargo([c({ emails_json: ['joao@x.gov.br'], emails_com_erro: [' Joao@X.gov.br'] })], TEL_ORGAO)).toEqual({ status: 'parcial', temEmail: false, temTelefone: true }));
  it('dois e-mails, um com erro, ainda tem e-mail', () =>
    expect(coberturaDoCargo([c({ emails_json: ['a@x.br', 'b@x.br'], emails_com_erro: ['a@x.br'] })], null).temEmail).toBe(true));
  it('e-mail legado só na coluna texto conta', () => expect(coberturaDoCargo([c({ emails_json: null, emails: 'a@x.br' })], null).temEmail).toBe(true));
  it('não quero e-mail / congelado não mudam a cor', () =>
    expect(coberturaDoCargo([c({ emails_json: ['a@x.br'], nao_quero_email: true, congelado_ate: '2099-01-01' })], TEL_ORGAO).status).toBe('completo'));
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
  it('liga ao órgão e ao cargo escolhidos, só com nome e e-mail', () =>
    expect(montarPayloadNovoContato({ nome: ' Ana ', emails: 'a@x.br, b@x.br' }, 7, 'Secretária da Fazenda'))
      .toEqual({ nome: 'Ana', emails_json: ['a@x.br', 'b@x.br'], cargos_json: ['Secretária da Fazenda'], empresa_id: 7 }));
});

describe('montarPayloadEdicaoContato', () => {
  const original = c({
    emails_json: ['a@x.br'], cargos_json: { cargos: ['Fazenda', 'Tributos'] }, empresa_id: 7,
    telefones_json: ['5133330000'], whatsapp_pessoal: '51999990000',
    observacoes: 'ligar de manhã', formacao: 'Contador', nao_quero_email: true, nao_quero_ligacao: true,
    congelado_ate: '2026-12-31T00:00:00.000Z',
  });
  const p = montarPayloadEdicaoContato(original, { nome: 'Ana B', emails: 'a@x.br, c@x.br' });
  it('aplica o que foi editado', () => {
    expect(p.nome).toBe('Ana B');
    expect(p.emails_json).toEqual(['a@x.br', 'c@x.br']);
  });
  it('preserva o que o modal não mostra, inclusive telefones e WhatsApp do contato', () => {
    expect(p).toMatchObject({
      empresa_id: 7, observacoes: 'ligar de manhã', formacao: 'Contador', nao_quero_email: true, nao_quero_ligacao: true,
      congelado_ate: '2026-12-31T00:00:00.000Z', telefones_json: ['5133330000'], whatsapp_pessoal: '51999990000',
    });
    expect(p.cargos_json).toEqual(['Fazenda', 'Tributos']);
  });
  it('telefones_json em texto JSON vira lista', () =>
    expect(montarPayloadEdicaoContato(c({ telefones_json: '["1","2"]' }), { nome: 'X', emails: '' }).telefones_json).toEqual(['1', '2']));
});
