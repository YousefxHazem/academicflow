import { useState } from 'react';
import { api } from '../../api';
import { useApi } from '../../useApi';
import { Alert, Badge, Card, EmptyState, Field, Modal, PageHeader } from '../../components/ui';
import Suggestions from '../../components/Suggestions';
import { usePrefs } from '../../prefs/prefs';

const blank = { name: '', kind: 'physical', category: '', requiredQty: 0, totalQty: 0, workingQty: 0, faultyQty: 0 };

export default function AdminResources() {
  const { t } = usePrefs();
  const { data, reload } = useApi('/resources');
  const [edit, setEdit] = useState(null);
  const [err, setErr] = useState('');
  const num = (k) => (e) => setEdit({ ...edit, [k]: Number(e.target.value) });

  const save = async (e) => {
    e.preventDefault(); setErr('');
    const { _id, name, kind, category, requiredQty, totalQty, workingQty, faultyQty } = edit;
    const body = { name, kind, category, requiredQty, totalQty, workingQty, faultyQty };
    try {
      await api(_id ? `/resources/${_id}` : '/resources', { method: _id ? 'PATCH' : 'POST', body });
      setEdit(null); reload();
    } catch (x) { setErr(x.message); }
  };
  const remove = async () => { await api(`/resources/${edit._id}`, { method: 'DELETE' }); setEdit(null); reload(); };

  return (
    <>
      <PageHeader title={t('Resources')} sub={t('Physical and digital resources. The balance compares working units with the number your school needs.')} actions={<button className="btn primary" onClick={() => setEdit(blank)}>{t('Add resource')}</button>} />
      <Suggestions areas={['Resources']} title="Suggestions for resources" />
      
      <Card title={t('Inventory')} sub={t('Select a row to edit it')}>
        {data?.resources.length ? (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>{t('Resource')}</th><th className="num">{t('Required')}</th><th className="num">{t('Total')}</th><th className="num">{t('Working')}</th><th className="num">{t('Faulty')}</th><th className="num">{t('Balance')}</th></tr></thead>
            <tbody>{data.resources.map((r) => (
              <tr key={r._id} className="clickable" onClick={() => setEdit(r)}>
                <td>{r.name}<span className="sub">{r.category} · {r.kind}</span></td>
                <td className="num">{r.requiredQty}</td><td className="num">{r.totalQty}</td><td className="num">{r.workingQty}</td><td className="num">{r.faultyQty}</td>
                <td className="num">{r.balance < 0 ? <Badge tone="red">{t('{n} short', { n: -r.balance })}</Badge> : <Badge tone="green">{r.balance > 0 ? t('{n} spare', { n: r.balance }) : t('Covered')}</Badge>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <EmptyState art="books" title={t('No resources yet')} />}
      </Card>
      {edit && (
        <Modal title={edit._id ? t('Edit {name}', { name: edit.name }) : t('Add resource')} onClose={() => setEdit(null)}>
          <form className="form-grid" onSubmit={save}>
            <Field label={t('Name')}><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required /></Field>
            <Field label={t('Kind')}><select value={edit.kind} onChange={(e) => setEdit({ ...edit, kind: e.target.value })}><option value="physical">{t('Physical')}</option><option value="digital">{t('Digital')}</option></select></Field>
            <Field label={t('Category')}><input value={edit.category || ''} onChange={(e) => setEdit({ ...edit, category: e.target.value })} /></Field>
            <Field label={t('Required')}><input type="number" min="0" value={edit.requiredQty} onChange={num('requiredQty')} /></Field>
            <Field label={t('Total')}><input type="number" min="0" value={edit.totalQty} onChange={num('totalQty')} /></Field>
            <Field label={t('Working')}><input type="number" min="0" value={edit.workingQty} onChange={num('workingQty')} /></Field>
            <Field label={t('Faulty')}><input type="number" min="0" value={edit.faultyQty} onChange={num('faultyQty')} /></Field>
            <div className="span2"><Alert kind="error">{err}</Alert></div>
            <div className="span2 row"><button className="btn primary">{t('Save')}</button>{edit._id && <button type="button" className="btn ghost danger" onClick={remove}>{t('Delete')}</button>}</div>
          </form>
        </Modal>
      )}
      
    </>
  );
}
