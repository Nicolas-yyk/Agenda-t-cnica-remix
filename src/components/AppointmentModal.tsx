import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, UserCheck, UserPlus, Wrench, X } from 'lucide-react';
import {
  Appointment,
  AppointmentStatus,
  SERVICE_TYPES,
  STATUS_OPTIONS,
  createAppointmentId,
  findTimeConflicts,
  getTodayIsoDate,
  matchesClientIdentity,
  normalizeIsoDate,
} from '../types/agenda';
import { createQuoteEntityId, type QuoteClient } from '../types/quotes';
import {
  buildDefaultChecklistForService,
  parseTechnicalNotes,
  serializeTechnicalNotes,
  type TechnicalChecklistItem,
} from '../utils/technicalNotes';
import { ModalPortal } from './ui/ModalPortal';
import { FeedbackBanner } from './ui/Primitives';

interface AppointmentModalProps {
  isOpen: boolean;
  editingItem: Appointment | null;
  defaultDate?: string;
  initialClient?: QuoteClient | null;
  clients?: QuoteClient[];
  existingItems?: Appointment[];
  onClose: () => void;
  onSave: (item: Appointment) => Promise<void> | void;
  onDelete: (id: string) => Promise<void> | void;
  onCreateClient?: (client: QuoteClient) => Promise<void> | void;
}

export const AppointmentModal: React.FC<AppointmentModalProps> = ({
  isOpen,
  editingItem,
  defaultDate,
  initialClient = null,
  clients = [],
  existingItems = [],
  onClose,
  onSave,
  onDelete,
  onCreateClient,
}) => {
  const [selectedClientId, setSelectedClientId] = useState('');
  const [nome, setNome] = useState('');
  const [tel, setTel] = useState('');
  const [srv, setSrv] = useState<string>(SERVICE_TYPES[0]);
  const [end, setEnd] = useState('');
  const [data, setData] = useState(getTodayIsoDate());
  const [hora, setHora] = useState('');
  const [status, setStatus] = useState<AppointmentStatus>('pendente');
  const [obs, setObs] = useState('');
  const [saveNewClient, setSaveNewClient] = useState(true);
  const [showSuggestions, setShowSuggestions] = useState(false);

  // Structured technical fields persisted safely inside Appointment.obs
  const [techExpanded, setTechExpanded] = useState(false);
  const [equipment, setEquipment] = useState('');
  const [materials, setMaterials] = useState('');
  const [checklist, setChecklist] = useState<TechnicalChecklistItem[]>([]);
  const [newCheckLabel, setNewCheckLabel] = useState('');

  const [confirmDelete, setConfirmDelete] = useState(false);
  const [nameError, setNameError] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);
  const prevEditIdRef = useRef<string | null>(null);

  useEffect(() => {
    const editId = editingItem?.id ?? null;
    const justOpened = isOpen && !wasOpenRef.current;
    const targetChanged = isOpen && editId !== prevEditIdRef.current;
    wasOpenRef.current = isOpen;
    prevEditIdRef.current = editId;

    if (!isOpen || (!justOpened && !targetChanged)) return;

    if (editingItem) {
      const parsed = parseTechnicalNotes(editingItem.obs);
      const matchedCli = clients.find((c) => matchesClientIdentity(editingItem, c));
      setSelectedClientId(matchedCli?.id || '');
      setNome(editingItem.nome || '');
      setTel(editingItem.tel || '');
      setSrv(editingItem.srv || SERVICE_TYPES[0]);
      setEnd(editingItem.end || '');
      setData(normalizeIsoDate(editingItem.data) || getTodayIsoDate());
      setHora(editingItem.hora || '');
      setStatus(editingItem.status || 'pendente');
      setObs(parsed.notes);
      setEquipment(parsed.equipment);
      setMaterials(parsed.materials);
      setChecklist(parsed.checklist);
      setTechExpanded(
        Boolean(parsed.equipment || parsed.materials || parsed.checklist.length > 0)
      );
      setSaveNewClient(false);
    } else {
      setSelectedClientId(initialClient?.id || '');
      setNome(initialClient?.name || '');
      setTel(initialClient?.phone || '');
      setSrv(SERVICE_TYPES[0]);
      setEnd(initialClient?.address || '');
      setData(normalizeIsoDate(defaultDate || '') || getTodayIsoDate());
      setHora('');
      setStatus('pendente');
      setObs('');
      setEquipment('');
      setMaterials('');
      setChecklist([]);
      setTechExpanded(false);
      setSaveNewClient(true);
    }
    setShowSuggestions(false);
    setNewCheckLabel('');
    setConfirmDelete(false);
    setNameError(false);
    setSubmitError(null);
    setSaving(false);
  }, [isOpen, editingItem, defaultDate, initialClient, clients]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, saving, onClose]);

  useEffect(() => {
    if (!confirmDelete) return;
    const timer = window.setTimeout(() => setConfirmDelete(false), 3000);
    return () => window.clearTimeout(timer);
  }, [confirmDelete]);

  const conflicts = useMemo(
    () =>
      findTimeConflicts(existingItems, {
        id: editingItem?.id,
        data,
        hora,
        status,
      }),
    [existingItems, editingItem?.id, data, hora, status]
  );

  const matchedExistingClient = useMemo(() => {
    const cleanName = nome.trim();
    if (!cleanName) return null;
    return clients.find((c) => matchesClientIdentity({ nome: cleanName, tel }, c)) ?? null;
  }, [clients, nome, tel]);

  const suggestedClients = useMemo(() => {
    const q = nome.trim().toLowerCase();
    if (!q || clients.length === 0) return [];
    return clients
      .filter((cli) =>
        [cli.name, cli.phone, cli.address].join(' ').toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [clients, nome]);

  if (!isOpen) return null;

  const isBrandNewClient = Boolean(nome.trim()) && !matchedExistingClient;

  const handleSelectSavedClient = (clientId: string) => {
    setSelectedClientId(clientId);
    if (!clientId) return;
    const found = clients.find((c) => c.id === clientId);
    if (found) {
      setNome(found.name);
      setTel(found.phone);
      setEnd(found.address);
      setSaveNewClient(false);
      setShowSuggestions(false);
      if (nameError) setNameError(false);
      if (submitError) setSubmitError(null);
    }
  };

  const handlePickSuggestion = (cli: QuoteClient) => {
    setSelectedClientId(cli.id);
    setNome(cli.name);
    setTel(cli.phone);
    setEnd(cli.address);
    setSaveNewClient(false);
    setShowSuggestions(false);
    if (nameError) setNameError(false);
    if (submitError) setSubmitError(null);
  };

  const handleLoadServiceChecklist = () => {
    setChecklist(buildDefaultChecklistForService(srv));
    setTechExpanded(true);
  };

  const handleAddChecklistItem = () => {
    const clean = newCheckLabel.trim().slice(0, 80);
    if (!clean) return;
    setChecklist((prev) => [
      ...prev.slice(0, 7),
      { id: `chk-${Date.now()}`, label: clean, done: false },
    ]);
    setNewCheckLabel('');
  };

  const handleToggleChecklist = (id: string) => {
    setChecklist((prev) =>
      prev.map((item) => (item.id === id ? { ...item, done: !item.done } : item))
    );
  };

  const handleRemoveChecklist = (id: string) => {
    setChecklist((prev) => prev.filter((item) => item.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const trimmedName = nome.trim();
    if (!trimmedName) {
      setNameError(true);
      setSubmitError('Informe o nome do cliente para salvar.');
      nameInputRef.current?.focus();
      return;
    }

    const normalizedDate = normalizeIsoDate(data) || data.trim();

    const serializedObs = serializeTechnicalNotes({
      equipment,
      materials,
      checklist,
      notes: obs,
    });

    setSaving(true);
    setSubmitError(null);
    try {
      // Se o usuário digitou um novo cliente diretamente no agendamento, salva na lista de Clientes
      if (!editingItem && onCreateClient && saveNewClient && !matchedExistingClient) {
        await onCreateClient({
          id: createQuoteEntityId('cli'),
          name: trimmedName,
          phone: tel.trim(),
          address: end.trim(),
          email: '',
          notes: '',
        });
      }

      await onSave({
        id: editingItem?.id ?? createAppointmentId(),
        nome: trimmedName,
        tel: tel.trim(),
        srv,
        end: end.trim(),
        data: normalizedDate,
        hora: hora.trim(),
        status,
        obs: serializedObs,
      });
      onClose();
    } catch {
      setSubmitError(
        'Não foi possível salvar o atendimento agora. Verifique sua conexão e tente novamente.'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = async () => {
    if (!editingItem || saving) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    setSaving(true);
    setSubmitError(null);
    try {
      await onDelete(editingItem.id);
      onClose();
    } catch {
      setSubmitError('Não foi possível excluir o atendimento agora. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  const fieldClass =
    'w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-[#0F172A] dark:text-[#F1F5F9] text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB] dark:focus:ring-[#3B82F6]';

  return (
    <ModalPortal>
      <div
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/55 backdrop-blur-xs sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="appointment-modal-title"
        onClick={(e) => {
          if (e.target === e.currentTarget && !saving) onClose();
        }}
      >
        <div className="animate-modal-enter w-full sm:max-w-lg max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-[#F4F7FB] dark:bg-[#0B1220] border-t sm:border border-[#DCE4F0] dark:border-[#24354F] shadow-2xl overflow-hidden">
          <div className="sm:hidden flex justify-center pt-3 pb-1 bg-white dark:bg-[#172438] shrink-0">
            <div className="w-10 h-1 rounded-full bg-slate-300 dark:bg-slate-600" />
          </div>

          <div className="flex items-center justify-between px-5 pt-3 sm:pt-5 pb-3.5 bg-white dark:bg-[#172438] border-b border-[#DCE4F0] dark:border-[#24354F] shrink-0">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA]">
                {editingItem ? 'Atualizar registro' : 'Agendamento técnico'}
              </p>
              <h2
                id="appointment-modal-title"
                className="text-lg font-bold text-[#0F172A] dark:text-[#F1F5F9] truncate"
              >
                {editingItem ? 'Editar atendimento' : 'Novo atendimento'}
              </h2>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              aria-label="Fechar janela"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form
            id="appointment-modal-form"
            onSubmit={handleSubmit}
            className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5"
          >
            {submitError && (
              <FeedbackBanner
                tone="error"
                message={submitError}
                onClose={() => setSubmitError(null)}
              />
            )}

            {!editingItem && clients.length > 0 && (
              <div>
                <label
                  htmlFor="f_client_preset"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Escolher cliente salvo (opcional)
                </label>
                <select
                  id="f_client_preset"
                  value={selectedClientId}
                  onChange={(e) => handleSelectSavedClient(e.target.value)}
                  className={fieldClass}
                >
                  <option value="">Digitar um novo cliente abaixo...</option>
                  {clients.map((cli) => (
                    <option key={cli.id} value={cli.id}>
                      {cli.name}
                      {cli.phone ? ` · ${cli.phone}` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="relative">
              <label
                htmlFor="f_nome"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Cliente
              </label>
              <input
                ref={nameInputRef}
                id="f_nome"
                type="text"
                autoComplete="off"
                value={nome}
                onFocus={() => setShowSuggestions(true)}
                onBlur={() => {
                  window.setTimeout(() => setShowSuggestions(false), 160);
                }}
                onChange={(e) => {
                  const nextName = e.target.value;
                  setNome(nextName);
                  setShowSuggestions(true);
                  if (nameError) setNameError(false);
                  if (submitError) setSubmitError(null);
                  const selected = clients.find((c) => c.id === selectedClientId);
                  if (selected && selected.name.trim().toLowerCase() !== nextName.trim().toLowerCase()) {
                    setSelectedClientId('');
                    if (!editingItem) setSaveNewClient(true);
                  }
                }}
                placeholder="Digite o nome para buscar ou cadastrar novo cliente"
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border bg-white dark:bg-[#172438] text-[#0F172A] dark:text-[#F1F5F9] text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB] ${
                  nameError
                    ? 'border-[#DC2626] dark:border-rose-500'
                    : 'border-[#DCE4F0] dark:border-[#24354F]'
                }`}
              />

              {showSuggestions && suggestedClients.length > 0 && !matchedExistingClient && (
                <div className="mt-1.5 rounded-xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] shadow-lg overflow-hidden divide-y divide-[#DCE4F0]/70 dark:divide-[#24354F]">
                  {suggestedClients.map((cli) => (
                    <button
                      key={cli.id}
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handlePickSuggestion(cli)}
                      className="w-full px-3.5 py-2.5 text-left hover:bg-[#EEF3FA] dark:hover:bg-[#1D2D46] transition-colors cursor-pointer"
                    >
                      <p className="text-xs sm:text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                        {cli.name}
                      </p>
                      {(cli.phone || cli.address) && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {[cli.phone, cli.address].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {nameError && (
                <p className="mt-1 text-xs text-[#DC2626] dark:text-rose-400">
                  Informe o nome do cliente para salvar.
                </p>
              )}

              {!editingItem && nome.trim() && matchedExistingClient && (
                <p className="mt-1.5 inline-flex items-center gap-1.5 text-[11px] font-medium text-[#16A34A] dark:text-emerald-400">
                  <UserCheck className="w-3.5 h-3.5 shrink-0" />
                  <span>Cliente já cadastrado: {matchedExistingClient.name}</span>
                </p>
              )}

              {!editingItem && isBrandNewClient && onCreateClient && (
                <label className="mt-2 flex items-start gap-2.5 px-3 py-2.5 rounded-xl bg-[#2563EB]/5 dark:bg-[#3B82F6]/10 border border-[#2563EB]/20 dark:border-[#3B82F6]/30 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saveNewClient}
                    onChange={(e) => setSaveNewClient(e.target.checked)}
                    className="mt-0.5 w-4 h-4 rounded border-[#DCE4F0] text-[#2563EB] focus:ring-[#2563EB] shrink-0"
                  />
                  <span className="text-xs text-[#0F172A] dark:text-[#F1F5F9] leading-snug">
                    <span className="font-semibold inline-flex items-center gap-1 text-[#2563EB] dark:text-[#60A5FA]">
                      <UserPlus className="w-3.5 h-3.5 shrink-0" />
                      Cadastrar novo cliente
                    </span>{' '}
                    automaticamente na lista de Clientes ao salvar.
                  </span>
                </label>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="f_tel"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Telefone / WhatsApp
                </label>
                <input
                  id="f_tel"
                  type="tel"
                  value={tel}
                  onChange={(e) => setTel(e.target.value)}
                  placeholder="(00) 00000-0000"
                  className={fieldClass}
                />
              </div>

              <div>
                <label
                  htmlFor="f_srv"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Serviço
                </label>
                <select
                  id="f_srv"
                  value={srv}
                  onChange={(e) => setSrv(e.target.value)}
                  className={fieldClass}
                >
                  {SERVICE_TYPES.map((service) => (
                    <option key={service} value={service}>
                      {service}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label
                htmlFor="f_end"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Endereço
              </label>
              <input
                id="f_end"
                type="text"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                placeholder="Rua, número, bairro"
                className={fieldClass}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="f_data"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Data
                </label>
                <input
                  id="f_data"
                  type="date"
                  value={data}
                  onChange={(e) => setData(e.target.value)}
                  className={`${fieldClass} font-mono`}
                />
              </div>

              <div>
                <label
                  htmlFor="f_hora"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
                >
                  Hora
                </label>
                <input
                  id="f_hora"
                  type="time"
                  value={hora}
                  onChange={(e) => setHora(e.target.value)}
                  className={`${fieldClass} font-mono`}
                />
              </div>
            </div>

            {conflicts.length > 0 && (
              <FeedbackBanner
                tone="warning"
                message={`Conflito de horário: já existe atendimento para ${conflicts[0].nome} (${conflicts[0].srv}) às ${hora}.`}
              />
            )}

            <div>
              <label
                htmlFor="f_st"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Status
              </label>
              <select
                id="f_st"
                value={status}
                onChange={(e) => setStatus(e.target.value as AppointmentStatus)}
                className={fieldClass}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.key} value={opt.key}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Detalhes técnicos específicos para segurança eletrônica */}
            <div className="rounded-2xl bg-white dark:bg-[#172438] border border-[#DCE4F0] dark:border-[#24354F] overflow-hidden">
              <button
                type="button"
                onClick={() => setTechExpanded((prev) => !prev)}
                className="w-full min-h-[46px] px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-[#EEF3FA]/50 dark:hover:bg-[#1E2F49]/50 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Wrench className="w-4 h-4 text-[#2563EB] dark:text-[#60A5FA] shrink-0" />
                  <span className="text-xs sm:text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9] truncate">
                    Detalhes técnicos e checklist
                  </span>
                  {(equipment || materials || checklist.length > 0) && (
                    <span className="text-[11px] font-mono text-[#2563EB] dark:text-[#60A5FA]">
                      • preenchido
                    </span>
                  )}
                </div>
                {techExpanded ? (
                  <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                )}
              </button>

              {techExpanded && (
                <div className="px-4 pb-4 pt-2 border-t border-[#DCE4F0] dark:border-[#24354F] space-y-3">
                  <div>
                    <label
                      htmlFor="f_equip"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Equipamento / Modelo
                    </label>
                    <input
                      id="f_equip"
                      type="text"
                      value={equipment}
                      onChange={(e) => setEquipment(e.target.value)}
                      placeholder="Ex: Motor PPA DZ, DVR Intelbras 8ch, Central JFL"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="f_mat"
                      className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1"
                    >
                      Materiais / Peças utilizadas
                    </label>
                    <input
                      id="f_mat"
                      type="text"
                      value={materials}
                      onChange={(e) => setMaterials(e.target.value)}
                      placeholder="Ex: 2 sensores magnéticos, 20m cabo coaxial, fonte 12V"
                      className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-xs sm:text-sm text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                    />
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                        Checklist de execução
                      </span>
                      <button
                        type="button"
                        onClick={handleLoadServiceChecklist}
                        className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
                      >
                        Carregar padrão ({srv})
                      </button>
                    </div>

                    {checklist.length > 0 && (
                      <div className="space-y-1.5">
                        {checklist.map((item) => (
                          <div
                            key={item.id}
                            className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[#F4F7FB] dark:bg-[#0B1220] border border-[#DCE4F0] dark:border-[#24354F]"
                          >
                            <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={item.done}
                                onChange={() => handleToggleChecklist(item.id)}
                                className="w-4 h-4 rounded border-[#DCE4F0] text-[#16A34A]"
                              />
                              <span className="text-xs text-[#0F172A] dark:text-[#F1F5F9] truncate">
                                {item.label}
                              </span>
                            </label>
                            <button
                              type="button"
                              onClick={() => handleRemoveChecklist(item.id)}
                              aria-label="Remover item do checklist"
                              className="text-slate-400 hover:text-[#DC2626] p-1 cursor-pointer"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}

                    {checklist.length < 8 && (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={newCheckLabel}
                          onChange={(e) => setNewCheckLabel(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              handleAddChecklistItem();
                            }
                          }}
                          placeholder="Adicionar item ao checklist..."
                          className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-xs text-[#0F172A] dark:text-[#F1F5F9] focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                        />
                        <button
                          type="button"
                          onClick={handleAddChecklistItem}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-[#F4F7FB] dark:bg-[#0B1220] text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Item</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            <div>
              <label
                htmlFor="f_obs"
                className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1.5"
              >
                Observações
              </label>
              <textarea
                id="f_obs"
                rows={3}
                value={obs}
                onChange={(e) => setObs(e.target.value)}
                placeholder="Defeito relatado, garantia, acesso ao local..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-[#0F172A] dark:text-[#F1F5F9] text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />
            </div>
          </form>

          <div className="px-5 py-3.5 bg-white dark:bg-[#172438] border-t border-[#DCE4F0] dark:border-[#24354F] flex items-center gap-2.5 pb-safe shrink-0">
            {editingItem && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleDeleteClick()}
                className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 text-[#DC2626] dark:text-rose-400 text-sm font-semibold hover:bg-rose-100 dark:hover:bg-rose-950/70 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {confirmDelete ? 'Confirmar?' : 'Excluir'}
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={onClose}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-[#DCE4F0] dark:border-[#24354F] bg-white dark:bg-[#172438] text-slate-700 dark:text-slate-200 text-sm font-medium hover:bg-[#EEF3FA] dark:hover:bg-[#1E2F49] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              Fechar
            </button>
            <button
              type="submit"
              form="appointment-modal-form"
              disabled={saving}
              className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#2563EB] text-white text-sm font-semibold hover:bg-[#1D4ED8] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
};
