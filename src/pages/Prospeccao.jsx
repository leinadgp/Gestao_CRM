import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import styled from 'styled-components';
import { useToast } from '../componentes/Toast.jsx';
import { StatusCobertura } from '../componentes/StatusCobertura.jsx';
import { ModalProspeccaoOrgao } from '../componentes/ModalProspeccaoOrgao.jsx';
import { TIPOS_ORGAO } from '../constants/tiposOrgao.js';
import { STATUS_COBERTURA, emailsValidos } from '../utils/prospeccao.js';
import {
  lerFiltrosDaUrl, filtrosParaUrl, montarLinhas, filtrarLinhas, ordenarLinhas, contarPorStatus, ufsPresentes,
} from '../utils/prospeccaoLista.js';

const ITENS_POR_PAGINA = 50;
const ORDEM_CONTADORES = [STATUS_COBERTURA.VAZIO, STATUS_COBERTURA.PARCIAL, STATUS_COBERTURA.COMPLETO];

/** Primeiro contato e primeiro e-mail válido entre os contatos do cargo. */
function resumoContato(linha) {
  const contatos = linha.contatos || [];
  if (!contatos.length) return null;
  return {
    nome: contatos[0].nome,
    email: contatos.flatMap(emailsValidos)[0] || null,
    extras: contatos.length - 1,
  };
}

export function Prospeccao() {
  const API_URL = import.meta.env?.VITE_API_URL || 'https://server-js-gestao.onrender.com';
  const mostrar = useToast();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const filtros = useMemo(() => lerFiltrosDaUrl(searchParams), [searchParams]);

  const [cargos, setCargos] = useState([]);
  const [resposta, setResposta] = useState({ chave: '', dados: [] });
  const [versao, setVersao] = useState(0);
  const [atualizando, setAtualizando] = useState(false);
  const [pagina, setPagina] = useState(1);
  // A busca filtra pelo estado local e só depois vai para a URL: input
  // controlado direto pela URL perde letras (o router atualiza em transição).
  const [busca, setBusca] = useState(() => searchParams.get('busca') || '');
  const timerBusca = useRef(null);
  const [empresaAbertaId, setEmpresaAbertaId] = useState(null);

  const getHeaders = useCallback(() => ({ headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } }), []);

  // A lista é da combinação cargo + tipo. Enquanto a resposta não for dessa
  // combinação, a tela está carregando; recarregar (versao) mantém os dados
  // antigos na tela até os novos chegarem.
  const chave = filtros.cargo ? `${filtros.cargo}|${filtros.tipo}` : '';
  const carregando = !!chave && resposta.chave !== chave;

  useEffect(() => {
    let ativo = true;
    axios.get(`${API_URL}/cargos`, getHeaders())
      .then((res) => { if (ativo) setCargos((res.data || []).map((c) => c.nome).sort((a, b) => a.localeCompare(b, 'pt-BR'))); })
      .catch(() => { if (ativo) mostrar('Erro ao carregar os cargos.', 'erro'); });
    return () => { ativo = false; };
  }, [API_URL, getHeaders, mostrar]);

  useEffect(() => {
    if (!filtros.cargo) return undefined;
    let ativo = true; // descarta a resposta de um cargo/tipo que já não é o da tela
    const params = { cargo: filtros.cargo };
    if (filtros.tipo !== 'todos') params.tipo_orgao = filtros.tipo;
    axios.get(`${API_URL}/empresas/prospeccao`, { ...getHeaders(), params })
      .then((res) => {
        if (!ativo) return;
        setResposta({ chave: `${filtros.cargo}|${filtros.tipo}`, dados: res.data || [] });
        setAtualizando(false);
      })
      .catch((erro) => {
        if (!ativo) return;
        setAtualizando(false);
        mostrar(erro.response?.data?.erro || 'Erro ao carregar a prospecção.', 'erro');
        setResposta((anterior) => (anterior.chave === `${filtros.cargo}|${filtros.tipo}` ? anterior : { chave: `${filtros.cargo}|${filtros.tipo}`, dados: [] }));
      });
    return () => { ativo = false; };
  }, [API_URL, getHeaders, mostrar, filtros.cargo, filtros.tipo, versao]);

  // Enquanto `atualizando`, o modal bloqueia Editar/Novo contato: a lista na
  // tela ainda é a de antes do último salvamento.
  const recarregar = useCallback(() => {
    setAtualizando(true);
    setVersao((v) => v + 1);
  }, []);

  useEffect(() => () => clearTimeout(timerBusca.current), []);

  const linhas = useMemo(
    () => (chave && resposta.chave === chave ? montarLinhas(resposta.dados) : []),
    [chave, resposta],
  );
  const ufsDisponiveis = useMemo(() => ufsPresentes(linhas), [linhas]);
  const semFiltroStatus = useMemo(
    () => filtrarLinhas(linhas, { ufs: filtros.ufs, busca, status: '' }),
    [linhas, filtros.ufs, busca],
  );
  const contagem = useMemo(() => contarPorStatus(semFiltroStatus), [semFiltroStatus]);
  const visiveis = useMemo(
    () => ordenarLinhas(filtrarLinhas(semFiltroStatus, { status: filtros.status }), filtros.ordem, filtros.dir),
    [semFiltroStatus, filtros.status, filtros.ordem, filtros.dir],
  );

  // O modal lê da lista completa (não da filtrada): ao salvar, a linha pode
  // mudar de cor e sair do filtro de status, e o modal continua aberto.
  const linhaAberta = empresaAbertaId ? linhas.find((l) => l.id === empresaAbertaId) : null;

  const totalPaginas = Math.max(1, Math.ceil(visiveis.length / ITENS_POR_PAGINA));
  const paginaAtual = Math.min(pagina, totalPaginas);
  const linhasDaPagina = visiveis.slice((paginaAtual - 1) * ITENS_POR_PAGINA, paginaAtual * ITENS_POR_PAGINA);

  function atualizarFiltros(parcial) {
    setSearchParams(filtrosParaUrl({ ...filtros, busca, ...parcial }), { replace: true });
    setPagina(1);
  }

  function mudarBusca(valor) {
    setBusca(valor);
    setPagina(1);
    clearTimeout(timerBusca.current);
    timerBusca.current = setTimeout(() => {
      setSearchParams((atual) => filtrosParaUrl({ ...lerFiltrosDaUrl(atual), busca: valor }), { replace: true });
    }, 400);
  }

  function alternarUf(uf) {
    const ufs = filtros.ufs.includes(uf) ? filtros.ufs.filter((u) => u !== uf) : [...filtros.ufs, uf];
    atualizarFiltros({ ufs });
  }

  function ordenarPor(coluna) {
    const dir = filtros.ordem === coluna && filtros.dir === 'asc' ? 'desc' : 'asc';
    atualizarFiltros({ ordem: coluna, dir });
  }

  const setaOrdem = (coluna) => (filtros.ordem === coluna ? (filtros.dir === 'asc' ? '↑' : '↓') : '↕');

  return (
    <PageContainer>
      <TopSection>
        <div>
          <VoltarLink type="button" onClick={() => navigate('/empresas')}>
            <i className="fa-solid fa-arrow-left"></i> Órgãos Públicos
          </VoltarLink>
          <Title>Prospecção por Cargo</Title>
          <Subtitle>Veja em quais órgãos já há o e-mail do cargo e o telefone do órgão, e complete o que falta.</Subtitle>
        </div>
        {filtros.cargo && (
          <AtualizarButton type="button" onClick={recarregar} title="Buscar de novo (ex.: contatos cadastrados em outra aba)">
            <i className="fa-solid fa-rotate"></i> Atualizar
          </AtualizarButton>
        )}
      </TopSection>

      <FilterBar>
        <Campo>
          <label htmlFor="prospeccao-cargo"><i className="fa-solid fa-id-badge"></i> Cargo</label>
          <select id="prospeccao-cargo" value={filtros.cargo} onChange={(e) => atualizarFiltros({ cargo: e.target.value })}>
            <option value="">— Escolha o cargo —</option>
            {filtros.cargo && !cargos.includes(filtros.cargo) && <option value={filtros.cargo}>{filtros.cargo}</option>}
            {cargos.map((nome) => <option key={nome} value={nome}>{nome}</option>)}
          </select>
        </Campo>
        <Campo>
          <label htmlFor="prospeccao-tipo"><i className="fa-solid fa-landmark"></i> Tipo de órgão</label>
          <select id="prospeccao-tipo" value={filtros.tipo} onChange={(e) => atualizarFiltros({ tipo: e.target.value })}>
            {TIPOS_ORGAO.map((t) => <option key={t.valor} value={t.valor}>{t.rotulo}</option>)}
            <option value="todos">Todos</option>
          </select>
        </Campo>
        <SearchWrapper>
          <i className="fa-solid fa-search icon"></i>
          <input
            type="text"
            placeholder="Buscar órgão ou cidade..."
            value={busca}
            onChange={(e) => mudarBusca(e.target.value)}
          />
        </SearchWrapper>
      </FilterBar>

      {!filtros.cargo ? (
        <Panel><EmptyMsg>Escolha um cargo para ver a cobertura.</EmptyMsg></Panel>
      ) : carregando ? (
        <Panel><LoadingMsg>Carregando órgãos...</LoadingMsg></Panel>
      ) : (
        <>
          {ufsDisponiveis.length > 0 && (
            <UfBar>
              <span className="rotulo">UF</span>
              {ufsDisponiveis.map((uf) => (
                <UfChip key={uf} type="button" $ativo={filtros.ufs.includes(uf)} onClick={() => alternarUf(uf)}>{uf}</UfChip>
              ))}
              {filtros.ufs.length > 0 && (
                <button type="button" className="limpar" onClick={() => atualizarFiltros({ ufs: [] })}>Todas</button>
              )}
            </UfBar>
          )}

          <Contadores>
            {ORDEM_CONTADORES.map((status) => (
              <Contador
                key={status}
                type="button"
                $ativo={filtros.status === status}
                onClick={() => atualizarFiltros({ status: filtros.status === status ? '' : status })}
                title={filtros.status === status ? 'Mostrar todos' : 'Mostrar só estes'}
              >
                <StatusCobertura status={status} />
                <strong>{contagem[status]}</strong>
              </Contador>
            ))}
          </Contadores>

          <Panel>
            <TabelaResponsiva>
              <Table>
                <thead>
                  <tr>
                    <SortableTh $active={filtros.ordem === 'status'} onClick={() => ordenarPor('status')}>Status {setaOrdem('status')}</SortableTh>
                    <SortableTh $active={filtros.ordem === 'uf'} onClick={() => ordenarPor('uf')}>UF {setaOrdem('uf')}</SortableTh>
                    <SortableTh $active={filtros.ordem === 'cidade'} onClick={() => ordenarPor('cidade')}>Órgão {setaOrdem('cidade')}</SortableTh>
                    <th>Telefone do órgão</th>
                    <th>E-mail do cargo</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {linhasDaPagina.length === 0 && (
                    <tr><td colSpan={6}><EmptyMsg>Nenhum órgão com esses filtros.</EmptyMsg></td></tr>
                  )}
                  {linhasDaPagina.map((linha) => {
                    const resumo = resumoContato(linha);
                    const vazio = linha.cobertura.status === STATUS_COBERTURA.VAZIO;
                    const telefone = String(linha.telefones || '').trim();
                    return (
                      <tr key={linha.id}>
                        <td data-label="Status"><StatusCobertura status={linha.cobertura.status} /></td>
                        <td data-label="UF" className="uf">{linha.estado || '—'}</td>
                        <td data-label="Órgão">
                          <div className="orgao">{linha.nome}</div>
                          {linha.cidade && linha.cidade !== linha.nome && <div className="meta">{linha.cidade}</div>}
                        </td>
                        <td data-label="Telefone do órgão" className="telefone">
                          {telefone ? <><i className="fa-solid fa-phone"></i> {telefone}</> : <em>sem telefone</em>}
                        </td>
                        <td data-label="E-mail do cargo">
                          {resumo ? (
                            <div className="resumo">
                              <strong>{resumo.nome}{resumo.extras > 0 && <span className="extras"> +{resumo.extras}</span>}</strong>
                              <span><i className="fa-solid fa-envelope"></i> {resumo.email || <em>sem e-mail</em>}</span>
                            </div>
                          ) : <span className="text-muted">—</span>}
                        </td>
                        <td className="acao">
                          <AcaoButton type="button" $destaque={vazio} onClick={() => setEmpresaAbertaId(linha.id)}>
                            {resumo ? <><i className="fa-solid fa-pen"></i> Abrir</> : <><i className="fa-solid fa-plus"></i> Cadastrar</>}
                          </AcaoButton>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </TabelaResponsiva>
            <PaginationContainer>
              <div className="info">
                <strong>{visiveis.length}</strong> {visiveis.length === 1 ? 'órgão' : 'órgãos'}
              </div>
              <div className="controls">
                <PageButton type="button" disabled={paginaAtual <= 1} onClick={() => setPagina(paginaAtual - 1)}>Anterior</PageButton>
                <span className="current">{paginaAtual} / {totalPaginas}</span>
                <PageButton type="button" disabled={paginaAtual >= totalPaginas} onClick={() => setPagina(paginaAtual + 1)}>Próxima</PageButton>
              </div>
            </PaginationContainer>
          </Panel>
        </>
      )}

      {linhaAberta && (
        <ModalProspeccaoOrgao
          linha={linhaAberta}
          cargo={filtros.cargo}
          apiUrl={API_URL}
          getHeaders={getHeaders}
          atualizando={atualizando}
          onFechar={() => setEmpresaAbertaId(null)}
          onSalvo={recarregar}
        />
      )}
    </PageContainer>
  );
}

// --- ESTILOS (mesmo padrão visual de Órgãos Públicos) ---
const PageContainer = styled.div`
  padding: 30px; background-color: #f4f7f6; min-height: calc(100vh - 70px);
  @media (max-width: 768px) { padding: 15px; }
`;
const TopSection = styled.div`
  display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 15px; margin-bottom: 25px;
`;
const AtualizarButton = styled.button`
  padding: 10px 16px; border-radius: 8px; font-weight: 700; font-size: 0.9rem; cursor: pointer; border: 1px solid #cbd5e1;
  background: #fff; color: #475569; display: inline-flex; align-items: center; gap: 8px; transition: 0.15s;
  &:hover { border-color: #007bff; color: #007bff; }
`;
const VoltarLink = styled.button`
  background: none; border: none; padding: 0; margin-bottom: 10px; cursor: pointer;
  color: #64748b; font-size: 0.9rem; font-weight: 600; display: inline-flex; align-items: center; gap: 6px;
  &:hover { color: #007bff; }
`;
const Title = styled.h2`margin: 0; color: #2c3e50; font-size: 1.8rem; font-weight: 700;`;
const Subtitle = styled.p`color: #6c757d; font-size: 0.95rem; margin: 5px 0 0 0;`;
const FilterBar = styled.div`
  display: flex; gap: 15px; align-items: flex-end; flex-wrap: wrap; margin-bottom: 20px; background: #fff; padding: 15px 20px;
  border-radius: 12px; border: 1px solid #edf2f9; box-shadow: 0 4px 10px rgba(0,0,0,0.02);
  @media (max-width: 768px) { flex-direction: column; align-items: stretch; }
`;
const Campo = styled.div`
  display: flex; flex-direction: column; gap: 6px; min-width: 220px;
  label { display: flex; align-items: center; gap: 8px; font-size: 0.85rem; font-weight: 600; color: #334155; i { color: #94a3b8; } }
  select { padding: 11px 12px; border-radius: 10px; border: 1px solid #cbd5e1; font-size: 0.95rem; background: #f8fafc; cursor: pointer; outline: none;
    &:focus { border-color: #007bff; box-shadow: 0 0 0 3px rgba(0,123,255,0.1); } }
`;
const SearchWrapper = styled.div`
  position: relative; flex: 1; min-width: 250px;
  .icon { position: absolute; left: 15px; top: 50%; transform: translateY(-50%); color: #94a3b8; }
  input { width: 100%; padding: 12px 12px 12px 40px; border-radius: 10px; border: 1px solid #cbd5e1; font-size: 0.95rem; outline: none; transition: 0.2s; box-sizing: border-box;
    &:focus { border-color: #007bff; box-shadow: 0 0 0 3px rgba(0,123,255,0.1); } }
  @media (max-width: 768px) { width: 100%; }
`;
const UfBar = styled.div`
  display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-bottom: 16px;
  .rotulo { font-size: 0.8rem; font-weight: 800; color: #94a3b8; letter-spacing: 0.5px; margin-right: 4px; }
  .limpar { background: none; border: none; color: #94a3b8; font-size: 0.82rem; cursor: pointer; text-decoration: underline; padding: 0; &:hover { color: #007bff; } }
`;
const UfChip = styled.button`
  padding: 5px 12px; border-radius: 20px; font-size: 0.85rem; font-weight: 700; cursor: pointer; transition: 0.15s;
  background: ${(p) => (p.$ativo ? '#007bff' : '#fff')}; color: ${(p) => (p.$ativo ? '#fff' : '#475569')};
  border: 1px solid ${(p) => (p.$ativo ? '#007bff' : '#cbd5e1')};
  &:hover { border-color: #007bff; }
`;
const Contadores = styled.div`
  display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; margin-bottom: 20px;
  @media (max-width: 600px) { grid-template-columns: 1fr; }
`;
const Contador = styled.button`
  display: flex; align-items: center; justify-content: space-between; gap: 10px; cursor: pointer; transition: 0.15s;
  background: #fff; padding: 14px 18px; border-radius: 12px; text-align: left;
  border: 2px solid ${(p) => (p.$ativo ? '#007bff' : '#edf2f9')}; box-shadow: 0 2px 10px rgba(0,0,0,0.02);
  strong { font-size: 1.5rem; color: #2c3e50; }
  &:hover { border-color: #b8cde1; }
`;
const Panel = styled.div`
  background: #fff; border-radius: 12px; box-shadow: 0 4px 20px rgba(0,0,0,0.03); border: 1px solid #edf2f9; overflow: hidden; margin-bottom: 20px;
`;
const TabelaResponsiva = styled.div`overflow-x: auto;`;
const Table = styled.table`
  width: 100%; border-collapse: collapse; min-width: 820px;
  th { text-align: left; padding: 15px 20px; background: #fbfbfc; color: #6c757d; font-size: 0.8rem; text-transform: uppercase; border-bottom: 2px solid #edf2f9; }
  td { padding: 13px 20px; border-bottom: 1px solid #edf2f9; color: #2c3e50; vertical-align: middle; }
  tbody tr:hover { background: #f8fafc; }
  .uf { font-weight: 700; color: #475569; }
  .orgao { font-weight: 700; }
  .meta { font-size: 0.82rem; color: #64748b; margin-top: 2px; }
  .resumo { display: flex; flex-direction: column; gap: 3px; font-size: 0.85rem; color: #64748b;
    strong { color: #2c3e50; font-size: 0.92rem; } .extras { color: #007bff; font-weight: 700; }
    i { width: 14px; color: #94a3b8; } em { color: #b45309; } }
  .telefone { font-size: 0.85rem; color: #475569; max-width: 220px; word-break: break-word;
    i { width: 14px; color: #94a3b8; } em { color: #b45309; } }
  .text-muted { color: #a0aec0; }
  .acao { text-align: right; }
  @media (max-width: 768px) {
    min-width: unset; display: block;
    thead, tbody, th, td, tr { display: block; }
    thead tr { position: absolute; top: -9999px; left: -9999px; }
    tr { border: 1px solid #edf2f9; border-radius: 12px; margin: 12px; padding: 8px; }
    td { border: none; padding: 8px 12px; }
    td[data-label]::before { content: attr(data-label); display: block; font-size: 0.7rem; font-weight: 800; color: #94a3b8; text-transform: uppercase; margin-bottom: 4px; }
    .acao { text-align: left; }
  }
`;
const SortableTh = styled.th`
  cursor: pointer; user-select: none; white-space: nowrap;
  color: ${(p) => (p.$active ? '#007bff' : '#6c757d')} !important;
  &:hover { color: #007bff !important; }
`;
const AcaoButton = styled.button`
  padding: 8px 14px; border-radius: 8px; font-weight: 700; font-size: 0.85rem; cursor: pointer; white-space: nowrap;
  display: inline-flex; align-items: center; gap: 6px; transition: 0.15s;
  background: ${(p) => (p.$destaque ? '#007bff' : '#f1f5f9')}; color: ${(p) => (p.$destaque ? '#fff' : '#475569')};
  border: 1px solid ${(p) => (p.$destaque ? '#007bff' : '#e2e8f0')};
  &:hover { background: ${(p) => (p.$destaque ? '#0056b3' : '#e2e8f0')}; }
`;
const PaginationContainer = styled.div`
  display: flex; justify-content: space-between; align-items: center; padding: 15px 20px; background: #fbfbfc;
  .info { color: #64748b; font-size: 0.9rem; strong { color: #2c3e50; } }
  .controls { display: flex; align-items: center; gap: 8px; .current { font-weight: 700; color: #007bff; padding: 0 10px; } }
  @media (max-width: 600px) { flex-direction: column; gap: 15px; }
`;
const PageButton = styled.button`
  padding: 6px 12px; border: 1px solid #cbd5e1; background: #fff; border-radius: 6px; cursor: pointer; color: #333; font-weight: 600;
  &:hover:not(:disabled) { border-color: #007bff; color: #007bff; background: #f0f7ff; }
  &:disabled { opacity: 0.4; cursor: not-allowed; }
`;
const LoadingMsg = styled.div`text-align: center; padding: 30px; color: #a0aec0; font-style: italic;`;
const EmptyMsg = styled.div`text-align: center; padding: 30px; color: #a0aec0; font-style: italic;`;
