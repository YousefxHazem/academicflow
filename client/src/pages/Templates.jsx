import { useState } from 'react';
import { api, download } from '../api';
import { useApi } from '../useApi';
import { useAuth } from '../auth';
import { usePrefs } from '../prefs/prefs';
import { useToast } from '../components/Toast';
import { Alert, Badge, Card, EmptyState, Field, FileDrop, PageHeader } from '../components/ui';
import Icon from '../components/Icon';
import { fmtDate, label } from '../format';

const TYPES = ['lesson_plan', 'worksheet', 'classwork', 'homework', 'quiz', 'mock_exam', 'midterm_exam', 'final_exam'];
const FIELDS = ['title', 'topic', 'teacher', 'school', 'class', 'course', 'week', 'date', 'subject', 'type'];

// School or university Word templates. Teachers add their own; administrators add them for the whole school.
export default function Templates() {
  const { user } = useAuth();
  const { t } = usePrefs();
  const toast = useToast();
  const admin = user.role === 'admin';
  const { data, reload } = useApi('/doc-templates');
  const [file, setFile] = useState(null);
  const [name, setName] = useState('');
  const [types, setTypes] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [help, setHelp] = useState(false);
  const list = data?.templates || [];
  const toggle = (ty) => setTypes(types.includes(ty) ? types.filter((x) => x !== ty) : [...types, ty]);

  const add = async () => {
    setBusy(true); setErr('');
    try {
      const fd = new FormData(); fd.append('file', file); if (name.trim()) fd.append('name', name.trim()); fd.append('types', types.join(','));
      const r = await api('/doc-templates', { method: 'POST', form: fd });
      toast.show({ title: t('Template added'), sub: r.template.name });
      setFile(null); setName(''); setTypes([]); reload();
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const remove = async (d) => { await api(`/doc-templates/${d._id}`, { method: 'DELETE' }); reload(); toast.show({ title: t('Template removed'), sub: d.name }); };

  return (
    <>
      <PageHeader title={t('Word templates')} sub={admin
        ? t('Add your school or university templates. Every teacher can use them, and the AI writes inside them.')
        : t('Optional. Add your school or university template and the AI writes every material inside it.')} />
      <div className="grid-main msg-grid">
        <Card title={t('Add a template')}>
          <div className="msg-form">
            <FileDrop accept=".docx,.dotx" file={file} onChange={setFile} what={t('your Word template')} note={t('Word (.docx or .dotx), up to 15 MB')} tag="DOC" />
            <Field label={t('Name')} hint={t('Optional')}><input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder={t('For example: ASU lesson plan form')} /></Field>
            <Field label={t('Use it for')} hint={t('Leave all unticked to use it for every material.')}>
              <div className="chips">{TYPES.map((ty) => <button type="button" key={ty} aria-pressed={types.includes(ty)} className={`chip small ${types.includes(ty) ? 'on' : ''}`} onClick={() => toggle(ty)}>{t(label(ty))}</button>)}</div>
            </Field>
            <button type="button" className="mini-link" onClick={() => setHelp(!help)} aria-expanded={help}><Icon name="alert" size={14} /> {t('How to prepare your template')}</button>
            {help && (
              <div className="tpl-help">
                <p>{t('Use your normal school file. Keep the logo, header, footer and headings. Where the material should go, type {{content}} on its own line. Without it, the material goes at the end.')}</p>
                <p>{t('These words are filled in for you:')} {FIELDS.map((f) => <code key={f}>{`{{${f}}}`}</code>)}</p>
                <p className="muted">{t('Presentations keep the AcademicFlow slide design. PDF downloads keep the AcademicFlow layout; the Word download uses your template.')}</p>
              </div>
            )}
            <Alert kind="error">{err}</Alert>
            <button className="btn primary" disabled={!file || busy} onClick={add}><Icon name="plus" size={16} />{busy ? t('Saving…') : t('Add template')}</button>
          </div>
        </Card>
        <Card title={admin ? t('School templates') : t('Your templates')}>
          {list.length ? list.map((d) => (
            <div className="req" key={d._id} style={{ '--c': d.scope === 'school' ? 'var(--c-teal)' : 'var(--c-blue)' }}>
              <div className="ic"><Icon name="file" size={19} /></div>
              <div><b>{d.name}</b>
                <p>{d.types.length ? d.types.map((x) => t(label(x))).join(', ') : t('Every material')} · {fmtDate(d.createdAt)}</p>
                <div className="receipts">
                  {d.scope === 'school' ? <Badge tone="blue" icon={false}>{t('Whole school')}</Badge> : <Badge tone="grey" icon={false}>{t('Only you')}</Badge>}
                  {d.hasContentMarker ? <span><Icon name="check" size={14} /> {t('Has a {{content}} line')}</span> : <span>{t('Material goes at the end')}</span>}
                  {d.fields.filter((f) => f !== 'content').length > 0 && <span>{t('Fills {n} fields', { n: d.fields.filter((f) => f !== 'content').length })}</span>}
                </div>
              </div>
              <div className="acts">
                <button className="btn small ghost" onClick={() => download(`/doc-templates/${d._id}/file`, d.fileName)}><Icon name="down" size={14} />{t('Download')}</button>
                {d.canEdit && <button className="icon-btn" onClick={() => remove(d)} aria-label={t('Remove')} title={t('Remove')}><Icon name="trash" size={17} /></button>}
              </div>
            </div>
          )) : <EmptyState art="notebook" title={t('No templates yet')}>{t('Materials use the AcademicFlow layout until you add one.')}</EmptyState>}
        </Card>
      </div>
    </>
  );
}
