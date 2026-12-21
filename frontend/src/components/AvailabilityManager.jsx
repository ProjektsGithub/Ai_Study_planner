import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import apiClient from '../api/client';
import Button from './ui/Button';
import Modal from './ui/Modal';
import Input from './ui/Input';
import { useLanguage } from '../context/LanguageContext';
import { simplifyCourseName } from '../utils/formatCourseName';

const DAYS_OF_WEEK = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const ENERGY_CONFIG = {
  high: { color: 'text-emerald-400', dot: 'bg-emerald-400' },
  medium: { color: 'text-amber-400', dot: 'bg-amber-400' },
  low: { color: 'text-red-400', dot: 'bg-red-400' },
};

const AvailabilityManager = () => {
  const { t } = useLanguage();
  const [availabilities, setAvailabilities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [academicData, setAcademicData] = useState({ has_preferences: false, program_name: null, total_class_hours: 0, academic_schedule: [] });
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAvailability, setEditingAvailability] = useState(null);
  const [formData, setFormData] = useState({ day_of_week: 'Monday', start_time: '09:00', end_time: '17:00', energy_level: '' });
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);

  const loadAvailabilities = async () => {
    try {
      const response = await apiClient.get('/api/v1/availabilities');
      setAvailabilities(response.data.availabilities || []);
    } catch (error) {
      console.error('Error loading availabilities:', error);
    } finally {
      setLoading(false);
    }
  };

  const loadAcademicSchedule = async () => {
    try {
      const response = await apiClient.get('/api/v1/availabilities/academic-schedule');
      setAcademicData(response.data || {});
    } catch (error) {
      console.error('Error loading academic schedule:', error);
    }
  };

  useEffect(() => {
    loadAvailabilities();
    loadAcademicSchedule();
  }, []);

  const handleAdd = () => {
    setEditingAvailability(null);
    setFormData({ day_of_week: 'Monday', start_time: '09:00', end_time: '17:00', energy_level: '' });
    setErrors({});
    setIsModalOpen(true);
  };

  const handleEdit = (av) => {
    setEditingAvailability(av);
    setFormData({
      day_of_week: av.day_of_week,
      start_time: av.start_time.substring(0, 5),
      end_time: av.end_time.substring(0, 5),
      energy_level: av.energy_level || '',
    });
    setErrors({});
    setIsModalOpen(true);
  };

  const handleDelete = async (id) => {
    if (!window.confirm(t('availabilities.confirm_delete', 'Delete this availability slot?'))) return;
    try {
      await apiClient.delete(`/api/v1/availabilities/${id}`);
      setAvailabilities((prev) => prev.filter((a) => a.id !== id));
    } catch (error) {
      alert(error.response?.data?.detail || 'Error deleting availability slot');
    }
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: null }));
  };

  const validateForm = () => {
    const newErrors = {};
    if (formData.start_time >= formData.end_time) newErrors.end_time = t('session_editor.error_time_order', 'End time must be after start time');
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!validateForm()) return;
    setSaving(true);
    try {
      const payload = {
        day_of_week: formData.day_of_week,
        start_time: formData.start_time + ':00',
        end_time: formData.end_time + ':00',
        energy_level: formData.energy_level === '' ? null : formData.energy_level,
      };
      if (editingAvailability) {
        const res = await apiClient.put(`/api/v1/availabilities/${editingAvailability.id}`, payload);
        setAvailabilities((prev) => prev.map((a) => a.id === editingAvailability.id ? res.data : a));
      } else {
        const res = await apiClient.post('/api/v1/availabilities', payload);
        setAvailabilities((prev) => [...prev, res.data]);
      }
      setIsModalOpen(false);
    } catch (error) {
      alert(error.response?.data?.detail || 'Error saving availability');
    } finally {
      setSaving(false);
    }
  };

  const grouped = DAYS_OF_WEEK.reduce((acc, day) => {
    acc[day] = availabilities.filter((a) => a.day_of_week === day);
    return acc;
  }, {});

  const totalHours = availabilities.reduce((sum, a) => {
    const [sh, sm] = a.start_time.split(':').map(Number);
    const [eh, em] = a.end_time.split(':').map(Number);
    return sum + (eh + em / 60 - sh - sm / 60);
  }, 0);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="w-10 h-10 rounded-full border-2 border-violet-500/20 border-t-violet-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Detected Academic Timetable Section */}
      <div
        className="p-6 rounded-3xl border-2 border-indigo-100 shadow-xl space-y-5"
        style={{ backgroundColor: '#ffffff', color: '#0f172a' }}
      >
        {/* Top Header Banner */}
        <div className="flex flex-col md:flex-row justify-between md:items-center gap-4 pb-4 border-b-2 border-slate-100">
          <div>
            <div className="flex items-center gap-2 mb-1.5">
              <span
                className="px-3 py-1 rounded-full text-xs font-bold border border-indigo-200"
                style={{ backgroundColor: '#eef2ff', color: '#4338ca' }}
              >
                🏛️ {t('availabilities.academic_schedule', 'Emploi du Temps Universitaire')}
              </span>
            </div>
            <h2 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2" style={{ color: '#0f172a' }}>
              {t('availabilities.academic_schedule', 'Programme Scolaire Détecté')}
            </h2>
            {academicData.has_preferences && (
              <div className="flex flex-wrap items-center gap-2.5 mt-2.5 text-xs">
                <span
                  className="px-3 py-1.5 rounded-xl font-bold border border-slate-200"
                  style={{ backgroundColor: '#f8fafc', color: '#0f172a' }}
                >
                  🎓 {academicData.program_name}
                </span>
                <span
                  className="px-3 py-1.5 rounded-xl font-bold border border-cyan-200"
                  style={{ backgroundColor: '#ecfeff', color: '#0e7490' }}
                >
                  ⏱️ {academicData.total_class_hours}h / {t('label.week', 'semaine')}
                </span>
                <span
                  className="px-3 py-1.5 rounded-xl font-bold border border-emerald-200"
                  style={{ backgroundColor: '#ecfdf5', color: '#047857' }}
                >
                  📚 {academicData.academic_schedule?.length || 0} {t('subjects.title', 'cours')}
                </span>
              </div>
            )}
          </div>
          <Link
            to="/preferences"
            className="self-start md:self-auto inline-flex items-center gap-2 text-xs font-bold px-4 py-2.5 rounded-xl border border-indigo-200 transition-all shadow-sm hover:shadow"
            style={{ backgroundColor: '#4f46e5', color: '#ffffff' }}
          >
            <span>{t('nav.preferences', 'Modifier mes préférences')}</span>
            <span>→</span>
          </Link>
        </div>

        {/* Schedule Grid */}
        {academicData.academic_schedule && academicData.academic_schedule.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3.5">
            {DAYS_OF_WEEK.map((day) => {
              const dayClasses = academicData.academic_schedule.filter((c) => c.day_of_week === day);
              if (dayClasses.length === 0) return null;
              const dayLabel = t(`days.${day}`, day);
              return (
                <div
                  key={day}
                  className="flex flex-col p-3.5 rounded-2xl border border-slate-200 space-y-3 shadow-sm"
                  style={{ backgroundColor: '#f8fafc' }}
                >
                  {/* Day Header */}
                  <div className="flex items-center justify-between px-1">
                    <span
                      className="px-2.5 py-1 rounded-lg text-xs font-black uppercase tracking-wider shadow-sm"
                      style={{ backgroundColor: '#4f46e5', color: '#ffffff' }}
                    >
                      {dayLabel}
                    </span>
                    <span className="text-xs font-extrabold" style={{ color: '#334155' }}>
                      {dayClasses.length} {t('subjects.title', 'cours')}
                    </span>
                  </div>

                  {/* Day Slot Cards */}
                  <div className="space-y-2.5 flex-1">
                    {dayClasses.map((item) => (
                      <div
                        key={item.id}
                        className="p-3.5 rounded-xl border border-slate-200 space-y-2.5 shadow-sm hover:shadow transition-all"
                        style={{ backgroundColor: '#ffffff' }}
                      >
                        {/* Session Type & Time */}
                        {(() => {
                          const rawType = String(item.session_type || 'CM').toUpperCase().trim();
                          const stype =
                            ['CM', 'VL', 'VORLESUNG', 'LECTURE', 'COURS', 'COURS MAGISTRAL', 'SEMINAR', 'V'].includes(rawType) ? 'CM' :
                            ['TD', 'ÜB', 'UEB', 'ÜBUNG', 'UEBUNG', 'EXERCISE', 'EXERCICE', 'TUTORIAL', 'TUTORIUM', 'REPETITORIUM', 'U', 'Ü'].includes(rawType) ? 'TD' :
                            ['TP', 'PR', 'PRAKTIKUM', 'PRACTICAL', 'LAB', 'LABOR', 'LABORATORY', 'TRAVAUX PRATIQUES', 'P'].includes(rawType) ? 'TP' :
                            ['EXAM', 'EXAMEN', 'PRÜFUNG', 'PRUEFUNG', 'KLAUSUR'].includes(rawType) ? 'EXAM' :
                            'CM';
                          return (
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wide text-white shadow-sm"
                                style={{
                                  backgroundColor:
                                    stype === 'CM' ? '#d97706' :
                                    stype === 'TD' ? '#9333ea' :
                                    stype === 'TP' ? '#0284c7' : '#dc2626',
                                  color: '#ffffff'
                                }}
                              >
                                {stype === 'CM'
                                  ? `🏛️ ${t('academic.type_cm', 'Lecture (CM)')}`
                                  : stype === 'TD'
                                  ? `📝 ${t('academic.type_td', 'Tutorial (TD)')}`
                                  : stype === 'TP'
                                  ? `🧪 ${t('academic.type_tp', 'Lab (TP)')}`
                                  : `🎯 ${t('academic.type_exam', 'Exam')}`}
                              </span>

                              <span
                                className="text-[11px] font-mono font-black px-2 py-0.5 rounded border border-slate-300 shadow-sm"
                                style={{ backgroundColor: '#0f172a', color: '#38bdf8' }}
                              >
                                {item.start_time} – {item.end_time}
                              </span>
                            </div>
                          );
                        })()}

                        <h4
                          className="font-black text-xs leading-snug pt-1"
                          style={{ color: '#0f172a' }}
                          title={item.course_name}
                        >
                          {simplifyCourseName(item.course_name, 32)}
                        </h4>

                        {item.room_location && (
                          <div
                            className="text-[11px] font-bold flex items-center gap-1.5 pt-2 border-t border-slate-100"
                            style={{ color: '#475569' }}
                          >
                            <span>📍</span>
                            <span className="truncate">{item.room_location}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-6 rounded-2xl border border-dashed border-slate-300 text-center space-y-2" style={{ backgroundColor: '#f8fafc' }}>
            <div className="text-2xl">🎓</div>
            <p className="text-xs font-bold max-w-md mx-auto" style={{ color: '#334155' }}>
              {academicData.has_preferences
                ? t('availabilities.no_availabilities', 'Aucun créneau de cours fixe n\'a été importé pour cette filière pour le moment.')
                : t('dashboard.setup_banner_desc', 'Veuillez configurer votre filière et votre semestre dans la page des préférences pour afficher votre emploi du temps universitaire.')}
            </p>
          </div>
        )}
      </div>

      {/* Header */}
      <div className="flex justify-between items-center mb-6">
        <div>
          <h2 className="text-2xl font-bold text-white">{t('availabilities.title', 'Mes Disponibilités')}</h2>
          <p className="text-white/40 text-sm mt-1">
            {availabilities.length} {t('label.day', 'créneaux')} · <span className="text-cyan-400">{totalHours.toFixed(1)}h</span> {t('availabilities.subtitle', 'libres pour vos études / semaine')}
          </p>
        </div>
        <Button onClick={handleAdd}>+ {t('availabilities.add_btn', 'Ajouter une disponibilité')}</Button>
      </div>

      {availabilities.length === 0 ? (
        <div className="empty-state">
          <div className="w-14 h-14 rounded-2xl bg-white/5 flex items-center justify-center mx-auto mb-4">
            <svg className="w-7 h-7 text-white/20" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h3 className="text-white/60 font-medium mb-1">{t('availabilities.no_availabilities', 'Aucune disponibilité définie')}</h3>
          <p className="text-white/30 text-sm">{t('availabilities.subtitle', 'Définissez vos plages horaires disponibles pour les sessions d\'études.')}</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {DAYS_OF_WEEK.map((day) => {
            const slots = grouped[day];
            if (slots.length === 0) return null;
            const dayLabel = t(`days.${day}`, day);
            const dayAbbr = t(`days.short.${day}`, day.substring(0, 3));
            return (
              <div key={day} className="rounded-2xl border border-white/10 bg-white/[0.05] backdrop-blur-md overflow-hidden hover:border-violet-500/20 transition-all duration-300">
                {/* Day header */}
                <div className="px-4 py-3 border-b border-white/8 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 rounded-lg bg-violet-500/20 flex items-center justify-center">
                      <span className="text-xs font-bold text-violet-400">{dayAbbr}</span>
                    </div>
                    <span className="font-semibold text-white text-sm">{dayLabel}</span>
                  </div>
                  <span className="text-xs text-white/30">{slots.length}</span>
                </div>
                <div className="p-3 space-y-2">
                  {slots.map((av) => {
                    const energy = ENERGY_CONFIG[av.energy_level];
                    const energyLabel = av.energy_level ? t(`availabilities.energy.${av.energy_level}`, av.energy_level) : null;
                    return (
                      <div key={av.id} className="flex items-center justify-between p-2.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.07] border border-white/5 group transition-all">
                        <div className="flex items-center gap-2.5">
                          <svg className="w-3.5 h-3.5 text-cyan-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                          </svg>
                          <div>
                            <span className="text-xs font-semibold text-white">
                              {av.start_time.substring(0, 5)} – {av.end_time.substring(0, 5)}
                            </span>
                            {energy && (
                              <div className="flex items-center gap-1 mt-0.5">
                                <div className={`w-1.5 h-1.5 rounded-full ${energy.dot}`} />
                                <span className={`text-[10px] ${energy.color}`}>{energyLabel}</span>
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                          <button onClick={() => handleEdit(av)} className="p-1 rounded text-white/30 hover:text-violet-400 hover:bg-violet-500/10 transition-all" aria-label="Edit">
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                            </svg>
                          </button>
                          <button onClick={() => handleDelete(av.id)} className="p-1 rounded text-white/30 hover:text-red-400 hover:bg-red-500/10 transition-all" aria-label="Delete">
                            <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                              <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                            </svg>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}

          {/* Days with no slots — show faded */}
          {DAYS_OF_WEEK.filter((day) => grouped[day].length === 0).map((day) => (
            <div
              key={day}
              onClick={handleAdd}
              className="rounded-2xl border border-dashed border-white/8 bg-white/[0.02] p-4 flex flex-col items-center justify-center gap-2 cursor-pointer hover:border-violet-500/30 hover:bg-white/[0.04] transition-all min-h-[100px] group"
            >
              <span className="text-xs text-white/20 group-hover:text-violet-400/60 transition-colors font-medium">{t(`days.${day}`, day)}</span>
              <span className="text-xs text-white/15 group-hover:text-white/30 transition-colors">+ {t('action.add', 'Ajouter')}</span>
            </div>
          ))}
        </div>
      )}

      <Modal isOpen={isModalOpen} onClose={() => setIsModalOpen(false)} title={editingAvailability ? t('availabilities.modal_edit_title', 'Modifier la disponibilité') : t('availabilities.modal_add_title', 'Ajouter une disponibilité')}>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">{t('label.day', 'Jour')} *</label>
            <select name="day_of_week" value={formData.day_of_week} onChange={handleChange} required>
              {DAYS_OF_WEEK.map((day) => <option key={day} value={day}>{t(`days.${day}`, day)}</option>)}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <Input label={`${t('label.start_time', 'Heure de début')} *`} type="time" name="start_time" value={formData.start_time} onChange={handleChange} error={errors.start_time} required />
            <Input label={`${t('label.end_time', 'Heure de fin')} *`} type="time" name="end_time" value={formData.end_time} onChange={handleChange} error={errors.end_time} required />
          </div>

          <div>
            <label className="block text-sm font-medium text-white/70 mb-1.5">{t('availabilities.energy_level', 'Niveau d\'énergie')}</label>
            <select name="energy_level" value={formData.energy_level} onChange={handleChange}>
              <option value="">{t('label.optional', 'Optionnel')}</option>
              <option value="high">{t('availabilities.energy.high', 'Élevé')}</option>
              <option value="medium">{t('availabilities.energy.medium', 'Moyen')}</option>
              <option value="low">{t('availabilities.energy.low', 'Faible')}</option>
            </select>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="ghost" onClick={() => setIsModalOpen(false)} disabled={saving}>{t('action.cancel', 'Annuler')}</Button>
            <Button type="submit" variant="primary" loading={saving} disabled={saving}>
              {editingAvailability ? t('action.save', 'Enregistrer') : t('action.add', 'Ajouter')}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default AvailabilityManager;
