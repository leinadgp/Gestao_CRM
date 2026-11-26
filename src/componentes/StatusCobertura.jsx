import styled from 'styled-components';
import { ROTULO_STATUS } from '../utils/prospeccao.js';

// Mesmos tons de sucesso / aviso / neutro usados em Órgãos Públicos.
const CORES = {
  completo: { cor: '#28a745', fundo: '#f4fbf5', borda: '#c3e6cb' },
  parcial: { cor: '#d97706', fundo: '#fff7ed', borda: '#fed7aa' },
  vazio: { cor: '#64748b', fundo: '#f1f5f9', borda: '#cbd5e1' },
};

/** Etiqueta de cobertura do cargo: Completo (verde), Parcial (laranja), Sem contato (cinza). */
export function StatusCobertura({ status }) {
  const chave = CORES[status] ? status : 'vazio';
  return (
    <Pill $cores={CORES[chave]}>
      <span className="dot" />
      {ROTULO_STATUS[chave]}
    </Pill>
  );
}

const Pill = styled.span`
  display: inline-flex; align-items: center; gap: 7px; white-space: nowrap;
  padding: 5px 11px; border-radius: 999px; font-size: 0.8rem; font-weight: 700;
  color: ${(p) => p.$cores.cor}; background: ${(p) => p.$cores.fundo}; border: 1px solid ${(p) => p.$cores.borda};
  .dot { width: 9px; height: 9px; border-radius: 50%; background: ${(p) => p.$cores.cor}; flex-shrink: 0; }
`;
