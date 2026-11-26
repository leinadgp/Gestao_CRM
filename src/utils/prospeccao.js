import { normalizarListaJson, normalizarCargosJson } from './jsonHelpers.js';

/**
 * Regras da prospecção por cargo: um órgão está completo quando tem o e-mail
 * do contato daquele cargo e o telefone do órgão, parcial com um dos dois e
 * vazio sem nenhum.
 */

export const STATUS_COBERTURA = { COMPLETO: 'completo', PARCIAL: 'parcial', VAZIO: 'vazio' };

export const ROTULO_STATUS = { completo: 'Completo', parcial: 'Parcial', vazio: 'Sem contato' };

/** Texto digitado ("a@x.br, b@x.br") → lista. Aceita vírgula, ponto e vírgula e quebra de linha. */
export function separarLista(texto) {
  if (texto == null) return [];
  return String(texto)
    .split(/[,;\n]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

const chaveEmail = (email) => String(email).trim().toLowerCase();

/** E-mails do contato que não voltaram com erro, na grafia original. */
export function emailsValidos(contato) {
  const emails = normalizarListaJson(contato?.emails_json, []);
  const lista = emails.length ? emails : separarLista(contato?.emails);
  const comErro = new Set(normalizarListaJson(contato?.emails_com_erro, []).map(chaveEmail));
  return lista.filter((email) => !comErro.has(chaveEmail(email)));
}

/**
 * Cobertura do cargo num órgão: e-mail válido em algum contato do cargo +
 * telefone do próprio órgão. O telefone do contato não conta — a equipe liga
 * para a prefeitura. Opt-outs e congelamento não mudam a cor: o que se mede
 * é se o dado existe.
 */
export function coberturaDoCargo(contatos, telefonesOrgao) {
  const lista = Array.isArray(contatos) ? contatos : [];
  const temEmail = lista.some((contato) => emailsValidos(contato).length > 0);
  const temTelefone = String(telefonesOrgao ?? '').trim() !== '';
  let status = STATUS_COBERTURA.VAZIO;
  if (temEmail && temTelefone) status = STATUS_COBERTURA.COMPLETO;
  else if (temEmail || temTelefone) status = STATUS_COBERTURA.PARCIAL;
  return { status, temEmail, temTelefone };
}

/** Corpo do POST /contatos para um contato novo já ligado ao órgão e ao cargo. */
export function montarPayloadNovoContato(form, empresaId, cargo) {
  return {
    nome: String(form?.nome || '').trim(),
    emails_json: separarLista(form?.emails),
    cargos_json: [cargo],
    empresa_id: empresaId,
  };
}

/**
 * Corpo do PUT /contatos/:id. O backend sobrescreve todas as colunas, então
 * tudo o que o formulário da prospecção não mostra (só nome e e-mail) é
 * reenviado como estava.
 */
export function montarPayloadEdicaoContato(original, form) {
  return {
    nome: String(form?.nome || '').trim(),
    emails_json: separarLista(form?.emails),
    telefones_json: normalizarListaJson(original?.telefones_json, []),
    whatsapp_pessoal: original?.whatsapp_pessoal ?? null,
    cargos_json: normalizarCargosJson(original?.cargos_json, []),
    empresa_id: original?.empresa_id ?? null,
    nao_quero_email: !!original?.nao_quero_email,
    nao_quero_ligacao: !!original?.nao_quero_ligacao,
    congelado_ate: original?.congelado_ate || null,
    observacoes: original?.observacoes ?? null,
    formacao: original?.formacao ?? null,
  };
}
