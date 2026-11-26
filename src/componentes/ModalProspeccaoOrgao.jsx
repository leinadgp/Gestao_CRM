import { useState, useEffect, useRef } from 'react';
import axios from 'axios';
import styled from 'styled-components';
import { useToast } from './Toast.jsx';
import { StatusCobertura } from './StatusCobertura.jsx';
import { normalizarListaJson } from '../utils/jsonHelpers.js';
import { emailsValidos, separarLista, montarPayloadNovoContato, montarPayloadEdicaoContato } from '../utils/prospeccao.js';

// Do contato só se controla o e-mail: o telefone usado é o do órgão.
const FORM_VAZIO = { nome: '', emails: '' };

const todosEmails = (contato) => {
  const lista = normalizarListaJson(contato.emails_json, []);
  return lista.length ? lista : separarLista(contato.emails);
};

/**
 * Modal de um órgão na prospecção: mostra o telefone do órgão e os contatos do
 * cargo, edita um existente ou cadastra um novo já ligado ao órgão e ao cargo.
 */
export function ModalProspeccaoOrgao({ linha, cargo, apiUrl, getHeaders, atualizando = false, onFechar, onSalvo }) {
  const mostrar = useToast();
  // null = só a lista; 'novo' = formulário vazio; objeto = editando aquele contato
  const [editando, setEditando] = useState(null);
  const [form, setForm] = useState(FORM_VAZIO);
  const [salvando, setSalvando] = useState(false);
  // Trava síncrona: o estado `salvando` só muda no próximo render, então dois
  // cliques no mesmo instante passariam pela checagem e criariam dois contatos.
  const travaSalvar = useRef(false);
  const [carregandoContatoId, setCarregandoContatoId] = useState(null);
  // null = mostrando o telefone; texto = editando o telefone do órgão
  const [telefoneEditando, setTelefoneEditando] = useState(null);
  const [salvandoTelefone, setSalvandoTelefone] = useState(false);
  const travaTelefone = useRef(false);
  // A lista do modal pode ser de horas atrás (ou de antes do último salvar).
  // Enquanto ela recarrega, nada de editar/criar a partir dela.
  const bloqueado = atualizando || carregandoContatoId !== null;
  const ocupado = salvando || salvandoTelefone;
  const telefoneOrgao = String(linha.telefones || '').trim();

  // Esc fecha primeiro o formulário aberto (sem perder o modal), depois o modal.
  useEffect(() => {
    function aoTeclar(e) {
      if (e.key !== 'Escape' || ocupado) return;
      if (editando) setEditando(null);
      else if (telefoneEditando !== null) setTelefoneEditando(null);
      else onFechar();
    }
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [editando, telefoneEditando, ocupado, onFechar]);

  async function salvarTelefone(e) {
    e.preventDefault();
    if (travaTelefone.current) return;
    travaTelefone.current = true;
    setSalvandoTelefone(true);
    try {
      await axios.patch(`${apiUrl}/empresas/${linha.id}/telefones`, { telefones: telefoneEditando }, getHeaders());
      mostrar('Telefone salvo.', 'sucesso');
      setTelefoneEditando(null);
      onSalvo();
    } catch (erro) {
      mostrar(erro.response?.data?.erro || 'Erro ao salvar o telefone.', 'erro');
    } finally {
      travaTelefone.current = false;
      setSalvandoTelefone(false);
    }
  }

  function abrirNovo() {
    setForm(FORM_VAZIO);
    setEditando('novo');
  }

  // O PUT sobrescreve o contato inteiro, então a base da edição é o contato
  // como está no servidor agora — não a cópia da lista, que pode não ter o que
  // outra pessoa gravou depois (observação, congelamento...).
  async function abrirEdicao(contato) {
    setCarregandoContatoId(contato.id);
    try {
      const res = await axios.get(`${apiUrl}/contatos/${contato.id}/detalhes`, getHeaders());
      if (!res.data?.contato) {
        mostrar('Este contato não existe mais.', 'erro');
        onSalvo();
        return;
      }
      const atual = { ...res.data.contato, emails_com_erro: contato.emails_com_erro };
      setForm({ nome: atual.nome || '', emails: todosEmails(atual).join(', ') });
      setEditando(atual);
    } catch (erro) {
      mostrar(erro.response?.data?.erro || 'Não foi possível carregar o contato.', 'erro');
    } finally {
      setCarregandoContatoId(null);
    }
  }

  async function salvar(e) {
    e.preventDefault();
    if (travaSalvar.current) return;
    if (!form.nome.trim()) {
      mostrar('Informe o nome do contato.', 'erro');
      return;
    }
    travaSalvar.current = true;
    setSalvando(true);
    try {
      if (editando === 'novo') {
        await axios.post(`${apiUrl}/contatos`, montarPayloadNovoContato(form, linha.id, cargo), getHeaders());
      } else {
        await axios.put(`${apiUrl}/contatos/${editando.id}`, montarPayloadEdicaoContato(editando, form), getHeaders());
      }
      mostrar('Contato salvo.', 'sucesso');
      setEditando(null);
      onSalvo();
    } catch (erro) {
      mostrar(erro.response?.data?.erro || 'Erro ao salvar o contato.', 'erro');
    } finally {
      travaSalvar.current = false;
      setSalvando(false);
    }
  }

  const campo = (nome) => ({ value: form[nome], onChange: (e) => setForm((f) => ({ ...f, [nome]: e.target.value })) });
  const contatos = linha.contatos || [];

  return (
    <Overlay onMouseDown={(e) => { if (e.target === e.currentTarget && !editando && telefoneEditando === null && !ocupado) onFechar(); }}>
      <Conteudo role="dialog" aria-modal="true" aria-label={`Contatos de ${cargo} em ${linha.nome}`}>
        <Cabecalho>
          <div>
            <h3>{linha.nome}{linha.estado && <span className="uf"> · {linha.estado}</span>}</h3>
            <div className="sub">
              <span><i className="fa-solid fa-id-badge"></i> {cargo}</span>
              <StatusCobertura status={linha.cobertura.status} />
              {atualizando && <span className="atualizando"><i className="fa-solid fa-rotate fa-spin"></i> Atualizando…</span>}
            </div>
          </div>
          <FecharButton type="button" onClick={onFechar} aria-label="Fechar" disabled={ocupado}>&times;</FecharButton>
        </Cabecalho>

        <Corpo>
          {editando ? (
            <form onSubmit={salvar}>
              <h4>{editando === 'novo' ? 'Novo contato' : `Editar ${editando.nome}`}</h4>
              <Grade>
                <Grupo className="inteiro">
                  <label htmlFor="pc-nome">Nome *</label>
                  <input id="pc-nome" required autoFocus {...campo('nome')} />
                </Grupo>
                <Grupo className="inteiro">
                  <label htmlFor="pc-emails">E-mails <small>(separados por vírgula)</small></label>
                  <input id="pc-emails" placeholder="nome@prefeitura.gov.br" {...campo('emails')} />
                </Grupo>
              </Grade>
              {editando === 'novo' && (
                <Aviso><i className="fa-solid fa-circle-info"></i> O contato entra com o cargo <strong>{cargo}</strong> neste órgão.</Aviso>
              )}
              <Rodape>
                <BotaoSecundario type="button" onClick={() => setEditando(null)} disabled={salvando}>Cancelar</BotaoSecundario>
                <BotaoPrimario type="submit" disabled={salvando}>
                  {salvando ? 'Salvando...' : <><i className="fa-solid fa-check"></i> Salvar</>}
                </BotaoPrimario>
              </Rodape>
            </form>
          ) : (
            <>
              <BlocoTelefone>
                <div className="titulo"><i className="fa-solid fa-phone"></i> Telefone do órgão</div>
                {telefoneEditando === null ? (
                  <div className="linha">
                    {telefoneOrgao ? <span className="numero">{telefoneOrgao}</span> : <span className="falta">não cadastrado</span>}
                    <BotaoSecundario type="button" onClick={() => setTelefoneEditando(telefoneOrgao)} disabled={bloqueado}>
                      {telefoneOrgao ? <><i className="fa-solid fa-pen"></i> Editar</> : <><i className="fa-solid fa-plus"></i> Cadastrar</>}
                    </BotaoSecundario>
                  </div>
                ) : (
                  <form className="linha" onSubmit={salvarTelefone}>
                    <input
                      aria-label="Telefone do órgão"
                      autoFocus
                      maxLength={100}
                      placeholder="(51) 3333-0000"
                      value={telefoneEditando}
                      onChange={(e) => setTelefoneEditando(e.target.value)}
                    />
                    <BotaoSecundario type="button" onClick={() => setTelefoneEditando(null)} disabled={salvandoTelefone}>Cancelar</BotaoSecundario>
                    <BotaoPrimario type="submit" disabled={salvandoTelefone}>
                      {salvandoTelefone ? 'Salvando...' : <><i className="fa-solid fa-check"></i> Salvar</>}
                    </BotaoPrimario>
                  </form>
                )}
              </BlocoTelefone>

              {contatos.length === 0 ? (
                <Vazio>Nenhum contato com o cargo {cargo} neste órgão.</Vazio>
              ) : (
                <Lista>
                  {contatos.map((contato) => {
                    const validos = emailsValidos(contato);
                    const comErro = todosEmails(contato).filter((email) => !validos.includes(email));
                    return (
                      <ItemContato key={contato.id}>
                        <div className="info">
                          <strong>{contato.nome}</strong>
                          {validos.map((email) => <span key={email}><i className="fa-solid fa-envelope"></i> {email}</span>)}
                          {comErro.map((email) => (
                            <span key={email} className="erro" title="E-mail voltou com erro"><i className="fa-solid fa-envelope"></i> <s>{email}</s> (com erro)</span>
                          ))}
                          {!validos.length && <span className="falta">sem e-mail válido</span>}
                        </div>
                        <BotaoSecundario type="button" onClick={() => abrirEdicao(contato)} disabled={bloqueado || telefoneEditando !== null}>
                          <i className="fa-solid fa-pen"></i> {carregandoContatoId === contato.id ? 'Abrindo…' : 'Editar'}
                        </BotaoSecundario>
                      </ItemContato>
                    );
                  })}
                </Lista>
              )}
              <BotaoPrimario type="button" onClick={abrirNovo} className="novo" disabled={bloqueado || telefoneEditando !== null}>
                <i className="fa-solid fa-plus"></i> Novo contato
              </BotaoPrimario>
            </>
          )}
        </Corpo>
      </Conteudo>
    </Overlay>
  );
}

const Overlay = styled.div`
  position: fixed; inset: 0; background: rgba(0,0,0,0.6); backdrop-filter: blur(4px); display: flex; align-items: center;
  justify-content: center; z-index: 9998; padding: 20px; box-sizing: border-box;
`;
const Conteudo = styled.div`
  background: #fff; border-radius: 12px; width: 100%; max-width: 640px; max-height: 90vh; display: flex; flex-direction: column;
  overflow: hidden; box-shadow: 0 20px 40px rgba(0,0,0,0.2);
`;
const Cabecalho = styled.div`
  display: flex; justify-content: space-between; align-items: flex-start; gap: 15px; padding: 20px 25px; border-bottom: 1px solid #edf2f9;
  h3 { margin: 0; font-size: 1.3rem; color: #2c3e50; .uf { color: #64748b; font-weight: 600; } }
  .sub { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; margin-top: 8px; font-size: 0.9rem; color: #64748b; i { color: #94a3b8; } }
  .atualizando { color: #007bff; font-size: 0.85rem; font-weight: 600; i { color: #007bff; } }
`;
const FecharButton = styled.button`
  background: none; border: none; font-size: 2rem; line-height: 1; cursor: pointer; color: #a0aec0;
  &:hover:not(:disabled) { color: #dc3545; }
`;
const Corpo = styled.div`
  padding: 20px 25px; overflow-y: auto; background: #fbfbfc;
  h4 { margin: 0 0 15px 0; color: #2c3e50; }
  .novo { margin-top: 15px; }
`;
const BlocoTelefone = styled.div`
  margin-bottom: 16px; padding: 12px 15px; background: #fff; border: 1px solid #e2e8f0; border-radius: 8px;
  .titulo { font-size: 0.78rem; font-weight: 800; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.4px; margin-bottom: 8px;
    i { margin-right: 6px; } }
  .linha { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .numero { flex: 1; font-weight: 600; color: #2c3e50; word-break: break-word; }
  .falta { flex: 1; color: #b45309; font-style: italic; }
  input { flex: 1; min-width: 180px; padding: 9px 12px; border-radius: 8px; border: 1px solid #cbd5e1; font-size: 0.95rem; outline: none;
    &:focus { border-color: #007bff; box-shadow: 0 0 0 3px rgba(0,123,255,0.1); } }
`;
const Lista = styled.div`display: flex; flex-direction: column; gap: 10px;`;
const ItemContato = styled.div`
  display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; padding: 12px 15px; background: #fff;
  border: 1px solid #e2e8f0; border-left: 4px solid #17a2b8; border-radius: 8px;
  .info { display: flex; flex-direction: column; gap: 4px; font-size: 0.88rem; color: #475569; min-width: 0; word-break: break-word;
    strong { color: #2c3e50; font-size: 0.98rem; } i { width: 14px; color: #94a3b8; }
    .erro { color: #dc3545; } .falta { color: #b45309; font-style: italic; } }
`;
const Vazio = styled.div`text-align: center; padding: 20px; color: #a0aec0; font-style: italic;`;
const Grade = styled.div`
  display: grid; grid-template-columns: 1fr 1fr; gap: 14px;
  .inteiro { grid-column: span 2; }
  @media (max-width: 600px) { grid-template-columns: 1fr; .inteiro { grid-column: span 1; } }
`;
const Grupo = styled.div`
  display: flex; flex-direction: column; gap: 6px;
  label { font-weight: 700; font-size: 0.85rem; color: #4a5568; small { font-weight: 500; color: #94a3b8; } }
  input { padding: 11px 12px; border-radius: 8px; border: 1px solid #cbd5e1; font-size: 0.95rem; outline: none; box-sizing: border-box;
    &:focus { border-color: #007bff; box-shadow: 0 0 0 3px rgba(0,123,255,0.1); } }
`;
const Aviso = styled.div`
  margin-top: 14px; padding: 10px 12px; border-radius: 8px; background: #eef4fa; color: #475569; font-size: 0.85rem;
  i { color: #007bff; margin-right: 6px; }
`;
const Rodape = styled.div`display: flex; justify-content: flex-end; gap: 10px; margin-top: 18px;`;
const BotaoBase = styled.button`
  padding: 9px 16px; border-radius: 8px; font-weight: 700; font-size: 0.9rem; cursor: pointer; border: none; white-space: nowrap;
  display: inline-flex; align-items: center; gap: 7px; transition: 0.15s;
  &:disabled { opacity: 0.6; cursor: not-allowed; }
`;
const BotaoPrimario = styled(BotaoBase)`background: #007bff; color: #fff; &:hover:not(:disabled) { background: #0056b3; }`;
const BotaoSecundario = styled(BotaoBase)`background: #e2e8f0; color: #475569; &:hover:not(:disabled) { background: #cbd5e1; }`;
