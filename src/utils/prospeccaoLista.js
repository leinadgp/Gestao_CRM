import { coberturaDoCargo, STATUS_COBERTURA } from './prospeccao.js';
import { normalizarTexto } from './normalizarTexto.js';

/** Filtros da tela de prospecção. `tipo: 'todos'` = sem filtro de tipo de órgão. */
export const FILTROS_PADRAO = { cargo: '', ufs: [], status: '', tipo: 'prefeitura', busca: '', ordem: 'uf', dir: 'asc' };

const STATUS_VALIDOS = Object.values(STATUS_COBERTURA);
const ORDENS_VALIDAS = ['uf', 'cidade', 'status'];
const DIRECOES_VALIDAS = ['asc', 'desc'];
const PESO_STATUS = { vazio: 0, parcial: 1, completo: 2 };

const ufDe = (linha) => String(linha?.estado || '').trim().toUpperCase();
const cidadeDe = (linha) => String(linha?.cidade || linha?.nome || '');

export function lerFiltrosDaUrl(params) {
  const status = params.get('status') || '';
  const ordem = params.get('ordem') || '';
  const dir = params.get('dir') || '';
  return {
    cargo: params.get('cargo') || '',
    ufs: (params.get('ufs') || '').split(',').map((uf) => uf.trim().toUpperCase()).filter(Boolean),
    status: STATUS_VALIDOS.includes(status) ? status : FILTROS_PADRAO.status,
    tipo: params.get('tipo') || FILTROS_PADRAO.tipo,
    busca: params.get('busca') || '',
    ordem: ORDENS_VALIDAS.includes(ordem) ? ordem : FILTROS_PADRAO.ordem,
    dir: DIRECOES_VALIDAS.includes(dir) ? dir : FILTROS_PADRAO.dir,
  };
}

/** Só o que difere do padrão vai para a URL. */
export function filtrosParaUrl(filtros) {
  const params = {};
  if (filtros.cargo) params.cargo = filtros.cargo;
  if (filtros.ufs?.length) params.ufs = filtros.ufs.join(',');
  if (filtros.status) params.status = filtros.status;
  if (filtros.tipo && filtros.tipo !== FILTROS_PADRAO.tipo) params.tipo = filtros.tipo;
  if (filtros.busca) params.busca = filtros.busca;
  if (filtros.ordem && filtros.ordem !== FILTROS_PADRAO.ordem) params.ordem = filtros.ordem;
  if (filtros.dir && filtros.dir !== FILTROS_PADRAO.dir) params.dir = filtros.dir;
  return params;
}

/** Resposta de GET /empresas/prospeccao → linhas com a cobertura calculada. */
export function montarLinhas(empresas) {
  return (empresas || []).map((empresa) => ({ ...empresa, cobertura: coberturaDoCargo(empresa.contatos, empresa.telefones) }));
}

export function filtrarLinhas(linhas, { ufs = [], status = '', busca = '' } = {}) {
  const ufsSet = new Set(ufs);
  const termo = normalizarTexto(busca);
  return linhas.filter((linha) => {
    if (ufsSet.size && !ufsSet.has(ufDe(linha))) return false;
    if (status && linha.cobertura?.status !== status) return false;
    if (termo && !normalizarTexto(`${linha.nome || ''} ${linha.cidade || ''}`).includes(termo)) return false;
    return true;
  });
}

/** UF vazia sempre depois das preenchidas, independente da direção. */
function compararUf(a, b, sinal = 1) {
  const ua = ufDe(a);
  const ub = ufDe(b);
  if (!ua || !ub) return (ua ? 0 : 1) - (ub ? 0 : 1);
  return sinal * ua.localeCompare(ub, 'pt-BR');
}

const compararCidade = (a, b) => cidadeDe(a).localeCompare(cidadeDe(b), 'pt-BR');

/** Novo array ordenado. `dir` inverte só a chave principal; o desempate é sempre UF e cidade em ordem crescente. */
export function ordenarLinhas(linhas, ordem = 'uf', dir = 'asc') {
  const sinal = dir === 'desc' ? -1 : 1;
  const desempate = (a, b) => compararUf(a, b) || compararCidade(a, b);
  const principal = {
    uf: (a, b) => compararUf(a, b, sinal),
    cidade: (a, b) => sinal * compararCidade(a, b),
    status: (a, b) => sinal * ((PESO_STATUS[a.cobertura?.status] ?? 0) - (PESO_STATUS[b.cobertura?.status] ?? 0)),
  }[ordem] || (() => 0);
  return [...linhas].sort((a, b) => principal(a, b) || desempate(a, b));
}

export function contarPorStatus(linhas) {
  const contagem = { completo: 0, parcial: 0, vazio: 0 };
  for (const linha of linhas) {
    const status = linha.cobertura?.status;
    if (status in contagem) contagem[status] += 1;
  }
  return contagem;
}

export function ufsPresentes(linhas) {
  return [...new Set(linhas.map(ufDe).filter(Boolean))].sort();
}
