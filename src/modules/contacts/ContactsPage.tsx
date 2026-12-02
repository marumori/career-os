import React, { useState } from 'react';
import { Users, Plus, Trash2, Mail, Phone } from 'lucide-react';
import { useWorkspace } from '../../hooks/useWorkspace';
import { ContactRecord } from '../../types';

export const ContactsPage: React.FC = () => {
  const { activeContacts, createContact, deleteContact, data } = useWorkspace();
  const isZh = data.settings.language === 'zh-HK';

  const [fullName, setFullName] = useState('');
  const [company, setCompany] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [relationshipType, setRelationshipType] = useState<ContactRecord['relationshipType']>('Recruiter');
  const [email, setEmail] = useState('');
  const [phoneOrWhatsapp, setPhoneOrWhatsapp] = useState('');
  const [notes, setNotes] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !company.trim()) return;
    createContact({
      fullName: fullName.trim(),
      company: company.trim(),
      roleTitle: roleTitle.trim() || undefined,
      relationshipType,
      email: email.trim() || undefined,
      phoneOrWhatsapp: phoneOrWhatsapp.trim() || undefined,
      lastContactedAt: new Date().toISOString().slice(0, 10),
      notes: notes.trim() || undefined
    });
    setFullName('');
    setCompany('');
    setRoleTitle('');
    setEmail('');
    setPhoneOrWhatsapp('');
    setNotes('');
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{isZh ? '聯絡人與獵頭' : 'Contacts'}</h1>
          <p className="text-sm text-slate-500">
            {isZh ? '集中管理獵頭、招聘經理與內推人脈記錄。' : 'Manage recruiters, hiring managers, referrals, and contact history.'}
          </p>
        </div>
        {activeContacts.length > 0 && (
          <span className="shrink-0 whitespace-nowrap rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700">
            {activeContacts.length} {isZh ? '位聯絡人' : activeContacts.length === 1 ? 'contact' : 'contacts'}
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Plus className="h-4 w-4 text-indigo-600" />
          {isZh ? '新增聯絡人' : 'Add Contact'}
        </div>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder={isZh ? '姓名 *' : 'Full Name *'} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <input required value={company} onChange={(e) => setCompany(e.target.value)} placeholder={isZh ? '公司 / 獵頭機構 *' : 'Company / Agency *'} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <select value={relationshipType} onChange={(e) => setRelationshipType(e.target.value as ContactRecord['relationshipType'])} className="rounded-lg border border-slate-200 px-3 py-2 text-sm">
            {['Recruiter', 'Hiring Manager', 'Referral', 'Peer', 'Executive', 'Other'].map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
          <input value={roleTitle} onChange={(e) => setRoleTitle(e.target.value)} placeholder={isZh ? '職稱' : 'Role Title'} className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <input value={phoneOrWhatsapp} onChange={(e) => setPhoneOrWhatsapp(e.target.value)} placeholder="Phone / WhatsApp" className="rounded-lg border border-slate-200 px-3 py-2 text-sm" />
          <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={isZh ? '備註 / 溝通過的職位' : 'Notes / roles discussed'} className="rounded-lg border border-slate-200 px-3 py-2 text-sm md:col-span-3" />
        </div>
        <button type="submit" className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700">
          <Users className="h-4 w-4" />
          {isZh ? '儲存聯絡人' : 'Save Contact'}
        </button>
      </form>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {activeContacts.length === 0 ? (
          <div className="col-span-full rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">
            {isZh ? '尚未有聯絡人記錄。' : 'No contacts yet.'}
          </div>
        ) : (
          activeContacts.map((c) => (
            <div key={c.id} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-slate-400">{c.id}</span>
                  <span className="font-semibold text-slate-900">{c.fullName}</span>
                  <span className="rounded bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700">{c.relationshipType}</span>
                </div>
                <p className="text-xs text-slate-600">{c.company}{c.roleTitle ? ` · ${c.roleTitle}` : ''}</p>
                <div className="flex flex-wrap gap-3 text-xs text-slate-500">
                  {c.email && <span className="inline-flex items-center gap-1"><Mail className="h-3.5 w-3.5" /> {c.email}</span>}
                  {c.phoneOrWhatsapp && <span className="inline-flex items-center gap-1"><Phone className="h-3.5 w-3.5" /> {c.phoneOrWhatsapp}</span>}
                </div>
                {c.notes && <p className="text-xs text-slate-500 pt-1">{c.notes}</p>}
              </div>
              <button type="button" onClick={() => deleteContact(c.id)} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
