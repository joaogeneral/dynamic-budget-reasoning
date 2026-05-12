import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import './styles.css';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabasePublishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
const supabase = supabaseUrl && supabasePublishableKey
  ? createClient(supabaseUrl, supabasePublishableKey)
  : null;

const statusLabels = {
  pendente_aprovacao: 'Pendente de aprovacao',
  aprovado: 'Aprovado',
  reprovado: 'Reprovado',
  sem_justificativa: 'Sem justificativa'
};

function App() {
  const path = window.location.pathname.toLowerCase();

  if (path.startsWith('/admin')) {
    return <AdminPage />;
  }

  return <JustificationPage />;
}

function JustificationPage() {
  const params = useMemo(() => getParams(), []);
  const [estouro, setEstouro] = useState(null);
  const [existingJustification, setExistingJustification] = useState(null);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    motivo: '',
    responsavel: '',
    prazo: ''
  });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const missingConfig = !supabase;
  const missingKey = !params.chaveRegistro;

  useEffect(() => {
    async function loadContext() {
      if (missingConfig || missingKey) {
        setLoading(false);
        return;
      }

      setLoading(true);
      setError('');

      const { data: estouroData, error: estouroError } = await supabase
        .from('estouros_conta')
        .select('chave_registro, conta_gerencial, cod_nbz, departamento, competencia, vl_real')
        .eq('chave_registro', params.chaveRegistro)
        .eq('ativo', true)
        .maybeSingle();

      if (estouroError) {
        setError(estouroError.message);
        setLoading(false);
        return;
      }

      setEstouro(estouroData);

      if (!estouroData) {
        setLoading(false);
        return;
      }

      const { data: justificationData, error: justificationError } = await supabase
        .from('justificativas_estouro')
        .select('id, motivo, status, responsavel, prazo, criado_em')
        .eq('chave_registro', params.chaveRegistro)
        .maybeSingle();

      if (justificationError) {
        setError(justificationError.message);
      } else {
        setExistingJustification(justificationData);
      }

      setLoading(false);
    }

    loadContext();
  }, [missingConfig, missingKey, params.chaveRegistro]);

  function updateField(event) {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  }

  async function submit(event) {
    event.preventDefault();
    setMessage('');
    setError('');

    if (missingConfig) {
      setError('Configure VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY antes de enviar.');
      return;
    }

    if (missingKey) {
      setError('Link sem chave de registro. Abra a partir do Power BI.');
      return;
    }

    if (!estouro) {
      setError('Chave nao encontrada na tabela oficial de estouros.');
      return;
    }

    if (existingJustification) {
      setError('Essa chave ja possui justificativa registrada.');
      return;
    }

    if (!form.motivo.trim() || !form.responsavel.trim()) {
      setError('Informe o motivo e o responsavel.');
      return;
    }

    setSaving(true);

    const payload = {
      chave_registro: params.chaveRegistro,
      motivo: form.motivo.trim(),
      status: 'pendente_aprovacao',
      responsavel: form.responsavel.trim(),
      prazo: form.prazo || null
    };

    const { data, error: insertError } = await supabase
      .from('justificativas_estouro')
      .insert(payload)
      .select('id, motivo, status, responsavel, prazo, criado_em')
      .single();

    setSaving(false);

    if (insertError) {
      if (insertError.code === '23505') {
        setError('Essa chave ja possui justificativa registrada.');
        return;
      }

      setError(insertError.message);
      return;
    }

    setExistingJustification(data);
    setMessage('Justificativa enviada para aprovacao.');
    setForm({
      motivo: '',
      responsavel: '',
      prazo: ''
    });
  }

  return (
    <main className="page-shell">
      <section className="form-panel">
        <header className="header">
          <p className="eyebrow">OBZ</p>
          <h1>Justificar estouro de conta</h1>
        </header>

        {missingConfig && (
          <div className="alert warning">
            Supabase ainda nao configurado neste ambiente.
          </div>
        )}

        {missingKey && (
          <div className="alert error">
            O link precisa conter o parametro <strong>chave</strong>.
          </div>
        )}

        {loading && <div className="alert neutral">Carregando dados do estouro...</div>}

        {!loading && !missingKey && !missingConfig && !estouro && (
          <div className="alert error">
            Chave nao encontrada na tabela oficial de estouros.
          </div>
        )}

        <EstouroContext params={params} estouro={estouro} />

        {existingJustification && (
          <div className="existing-box">
            <div className="existing-heading">
              <strong>Justificativa registrada</strong>
              <StatusBadge status={existingJustification.status} />
            </div>
            <p>{existingJustification.motivo}</p>
            <small>
              Responsavel: {existingJustification.responsavel}
              {existingJustification.prazo ? ` | Prazo: ${formatDate(existingJustification.prazo)}` : ''}
            </small>
          </div>
        )}

        <form onSubmit={submit} className="form">
          <label>
            Motivo
            <textarea
              name="motivo"
              value={form.motivo}
              onChange={updateField}
              rows="5"
              maxLength="2000"
              placeholder="Descreva a causa do estouro"
              disabled={saving || loading || !estouro || Boolean(existingJustification)}
            />
          </label>

          <div className="field-row">
            <label>
              Responsavel
              <input
                name="responsavel"
                value={form.responsavel}
                onChange={updateField}
                maxLength="160"
                placeholder="Nome ou e-mail"
                disabled={saving || loading || !estouro || Boolean(existingJustification)}
              />
            </label>

            <label>
              Prazo
              <input
                type="date"
                name="prazo"
                value={form.prazo}
                onChange={updateField}
                disabled={saving || loading || !estouro || Boolean(existingJustification)}
              />
            </label>
          </div>

          {error && <div className="alert error">{error}</div>}
          {message && <div className="alert success">{message}</div>}

          <button
            type="submit"
            disabled={saving || loading || missingKey || !estouro || Boolean(existingJustification)}
          >
            {saving ? 'Enviando...' : 'Enviar para aprovacao'}
          </button>
        </form>
      </section>
    </main>
  );
}

function AdminPage() {
  const [items, setItems] = useState([]);
  const [history, setHistory] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState('');
  const [statusFilter, setStatusFilter] = useState('pendente_aprovacao');
  const [approver, setApprover] = useState('');
  const [error, setError] = useState('');
  const missingConfig = !supabase;

  useEffect(() => {
    loadItems();
  }, [statusFilter]);

  async function loadItems() {
    if (missingConfig) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError('');

    let query = supabase
      .from('vw_justificativas_admin')
      .select('*')
      .order('criado_em', { ascending: false });

    if (statusFilter !== 'todos') {
      query = query.eq('status', statusFilter);
    }

    const { data, error: loadError } = await query;

    if (loadError) {
      setError(loadError.message);
    } else {
      setItems(data || []);
    }

    setLoading(false);
  }

  async function loadHistory(item) {
    setSelected(item);
    setHistory([]);

    const { data, error: historyError } = await supabase
      .from('justificativas_estouro_historico')
      .select('*')
      .eq('justificativa_id', item.id)
      .order('criado_em', { ascending: false });

    if (historyError) {
      setError(historyError.message);
      return;
    }

    setHistory(data || []);
  }

  async function updateStatus(item, nextStatus) {
    setError('');

    if (!approver.trim() && nextStatus !== 'pendente_aprovacao') {
      setError('Informe o responsavel pela aprovacao/reprovacao.');
      return;
    }

    setSavingId(item.id);

    const payload = {
      status: nextStatus,
      aprovado_por: nextStatus === 'pendente_aprovacao' ? null : approver.trim()
    };

    const { error: updateError } = await supabase
      .from('justificativas_estouro')
      .update(payload)
      .eq('id', item.id);

    setSavingId('');

    if (updateError) {
      setError(updateError.message);
      return;
    }

    await loadItems();

    if (selected?.id === item.id) {
      await loadHistory({ ...item, ...payload });
    }
  }

  return (
    <main className="admin-shell">
      <section className="admin-panel">
        <header className="admin-header">
          <div>
            <p className="eyebrow">OBZ</p>
            <h1>Aprovacao de justificativas</h1>
          </div>
          <a href="/" className="link-button">Formulario</a>
        </header>

        {missingConfig && (
          <div className="alert warning">
            Supabase ainda nao configurado neste ambiente.
          </div>
        )}

        <div className="admin-controls">
          <label>
            Status
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="pendente_aprovacao">Pendentes</option>
              <option value="aprovado">Aprovadas</option>
              <option value="reprovado">Reprovadas</option>
              <option value="todos">Todas</option>
            </select>
          </label>

          <label>
            Aprovador
            <input
              value={approver}
              onChange={(event) => setApprover(event.target.value)}
              placeholder="Nome ou e-mail"
            />
          </label>

          <button type="button" onClick={loadItems} disabled={loading}>
            Atualizar
          </button>
        </div>

        {error && <div className="alert error">{error}</div>}
        {loading && <div className="alert neutral">Carregando justificativas...</div>}

        <div className="admin-grid">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Chave</th>
                  <th>Departamento</th>
                  <th>Conta</th>
                  <th>Vl Real</th>
                  <th>Status</th>
                  <th>Acoes</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <button type="button" className="text-button" onClick={() => loadHistory(item)}>
                        {item.chave_registro}
                      </button>
                    </td>
                    <td>{item.departamento}</td>
                    <td>{item.conta_gerencial}</td>
                    <td>{formatCurrency(item.vl_real)}</td>
                    <td><StatusBadge status={item.status} /></td>
                    <td>
                      <div className="action-row">
                        <button
                          type="button"
                          className="approve-button"
                          onClick={() => updateStatus(item, 'aprovado')}
                          disabled={savingId === item.id || item.status === 'aprovado'}
                        >
                          Aprovar
                        </button>
                        <button
                          type="button"
                          className="reject-button"
                          onClick={() => updateStatus(item, 'reprovado')}
                          disabled={savingId === item.id || item.status === 'reprovado'}
                        >
                          Reprovar
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
                {!loading && items.length === 0 && (
                  <tr>
                    <td colSpan="6" className="empty-cell">Nenhuma justificativa encontrada.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <aside className="detail-panel">
            {selected ? (
              <>
                <h2>Detalhe</h2>
                <dl className="detail-list">
                  <Context label="Chave" value={selected.chave_registro} />
                  <Context label="Departamento" value={selected.departamento} />
                  <Context label="Competencia" value={formatDate(selected.competencia)} />
                  <Context label="Responsavel" value={selected.responsavel} />
                  <Context label="Prazo" value={selected.prazo ? formatDate(selected.prazo) : 'Nao informado'} />
                </dl>
                <p className="motivo-text">{selected.motivo}</p>

                <h2>Historico</h2>
                <div className="history-list">
                  {history.map((entry) => (
                    <div key={entry.id} className="history-item">
                      <strong>{entry.acao}</strong>
                      <span>
                        {formatDateTime(entry.criado_em)}
                        {entry.aprovado_por ? ` | ${entry.aprovado_por}` : ''}
                      </span>
                      {entry.status_anterior && (
                        <small>
                          {statusLabels[entry.status_anterior]} {'->'} {statusLabels[entry.status_novo]}
                        </small>
                      )}
                    </div>
                  ))}
                  {history.length === 0 && <small>Nenhum historico carregado.</small>}
                </div>
              </>
            ) : (
              <div className="empty-detail">Selecione uma justificativa para ver detalhes.</div>
            )}
          </aside>
        </div>
      </section>
    </main>
  );
}

function EstouroContext({ params, estouro }) {
  const source = estouro || {
    chave_registro: params.chaveRegistro || 'Nao informada',
    conta_gerencial: params.contaGerencial || 'Nao informada',
    cod_nbz: params.codNbz || 'Nao informado',
    departamento: params.departamento || 'Nao informado',
    competencia: params.competencia || 'Nao informada',
    vl_real: params.vlReal || 'Nao informado'
  };

  return (
    <dl className="context-grid">
      <Context label="Chave" value={source.chave_registro} />
      <Context label="Conta" value={source.conta_gerencial} />
      <Context label="Cod NBZ" value={source.cod_nbz} />
      <Context label="Departamento" value={source.departamento} />
      <Context label="Competencia" value={formatCompetencia(source.competencia)} />
      <Context label="Vl Real" value={formatCurrency(source.vl_real)} />
    </dl>
  );
}

function Context({ label, value }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function StatusBadge({ status }) {
  return (
    <span className={`status-badge status-${status}`}>
      {statusLabels[status] || status}
    </span>
  );
}

function getParams() {
  const params = new URLSearchParams(window.location.search);
  return {
    chaveRegistro: params.get('chave') || params.get('ChaveRegistro') || '',
    contaGerencial: params.get('conta') || params.get('ContaGerencial') || '',
    codNbz: params.get('codnbz') || params.get('CodNBZ') || '',
    departamento: params.get('departamento') || params.get('Departamento') || '',
    competencia: params.get('competencia') || params.get('Competencia') || '',
    vlReal: params.get('vl_real') || params.get('VlReal') || ''
  };
}

function formatCurrency(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return value || 'Nao informado';
  return parsed.toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });
}

function formatCompetencia(value) {
  if (!value) return 'Nao informada';
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value.slice(0, 7);
  return value;
}

function formatDate(value) {
  if (!value) return '';
  const [year, month, day] = String(value).slice(0, 10).split('-');
  if (!year || !month || !day) return value;
  return `${day}/${month}/${year}`;
}

function formatDateTime(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short'
  }).format(new Date(value));
}

createRoot(document.getElementById('root')).render(<App />);
