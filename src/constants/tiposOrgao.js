export const TIPOS_ORGAO = [
  { valor: 'prefeitura', rotulo: 'Prefeitura' },
  { valor: 'camara', rotulo: 'Câmara Municipal' },
  { valor: 'autarquia', rotulo: 'Autarquia' },
  { valor: 'consorcio', rotulo: 'Consórcio' },
];

export function labelTipoOrgao(valor) {
  return TIPOS_ORGAO.find((t) => t.valor === valor)?.rotulo || 'Prefeitura';
}
