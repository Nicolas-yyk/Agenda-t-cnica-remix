export interface TechnicalChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface ParsedTechnicalNotes {
  equipment: string;
  materials: string;
  checklist: TechnicalChecklistItem[];
  notes: string;
}

const MARKER_START = '[[TECH_DATA_V1]]';
const MARKER_END = '[[/TECH_DATA_V1]]';

const DEFAULT_CHECKLISTS: Record<string, ReadonlyArray<string>> = {
  'Portão eletrônico': [
    'Testar fim de curso e paradas',
    'Lubrificar cremalheira / braço',
    'Conferir controles e central',
  ],
  Câmeras: [
    'Limpar lentes e conferir ângulos',
    'Verificar fonte e conectores BNC/RJ45',
    'Testar gravação e acesso no celular',
  ],
  'Cerca elétrica': [
    'Medir tensão e aterramento',
    'Conferir hastes, isoladores e fio',
    'Testar disparo da sirene e bateria',
  ],
  Alarme: [
    'Testar sensores de abertura e presença',
    'Conferir bateria da central e sirene',
    'Validar comunicação / aplicativo',
  ],
  Interfone: [
    'Testar áudio externo e interno',
    'Conferir acionamento da fechadura',
    'Revisar cabeamento e fonte',
  ],
  'Controle de acesso': [
    'Testar leitora / biometria / TAGs',
    'Conferir fechadura magnética e botoeira',
    'Validar fonte nobreak e cadastro',
  ],
  Outro: [
    'Inspecionar alimentação elétrica',
    'Testar funcionamento após serviço',
    'Orientar cliente sobre uso',
  ],
};

export function buildDefaultChecklistForService(service: string): TechnicalChecklistItem[] {
  const labels = DEFAULT_CHECKLISTS[service] ?? DEFAULT_CHECKLISTS.Outro;
  return labels.map((label, idx) => ({
    id: `chk-${idx + 1}`,
    label,
    done: false,
  }));
}

export function parseTechnicalNotes(rawObs: string): ParsedTechnicalNotes {
  const source = String(rawObs || '');
  const startIdx = source.indexOf(MARKER_START);
  const endIdx = source.indexOf(MARKER_END);

  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return {
      equipment: '',
      materials: '',
      checklist: [],
      notes: source.trim(),
    };
  }

  const jsonPart = source.slice(startIdx + MARKER_START.length, endIdx).trim();
  const restBefore = source.slice(0, startIdx).trim();
  const restAfter = source.slice(endIdx + MARKER_END.length).trim();
  const combinedNotes = [restBefore, restAfter].filter(Boolean).join('\n').trim();

  try {
    const parsed = JSON.parse(jsonPart) as {
      e?: string;
      m?: string;
      c?: Array<{ l?: string; d?: boolean }>;
    };
    const checklist: TechnicalChecklistItem[] = Array.isArray(parsed.c)
      ? parsed.c
          .filter((item) => item && typeof item.l === 'string' && item.l.trim().length > 0)
          .slice(0, 8)
          .map((item, idx) => ({
            id: `chk-${idx + 1}`,
            label: String(item.l).trim().slice(0, 80),
            done: Boolean(item.d),
          }))
      : [];

    return {
      equipment: typeof parsed.e === 'string' ? parsed.e.trim() : '',
      materials: typeof parsed.m === 'string' ? parsed.m.trim() : '',
      checklist,
      notes: combinedNotes,
    };
  } catch {
    return {
      equipment: '',
      materials: '',
      checklist: [],
      notes: source.trim(),
    };
  }
}

export function serializeTechnicalNotes(data: ParsedTechnicalNotes): string {
  const equipment = data.equipment.trim().slice(0, 120);
  const materials = data.materials.trim().slice(0, 280);
  const checklist = data.checklist
    .filter((item) => item.label.trim().length > 0)
    .slice(0, 8)
    .map((item) => ({
      l: item.label.trim().slice(0, 80),
      d: Boolean(item.done),
    }));
  const notes = data.notes.trim();

  const hasStructured =
    Boolean(equipment) ||
    Boolean(materials) ||
    checklist.some((c) => c.d) ||
    checklist.length > 0;

  if (!hasStructured) {
    return notes.slice(0, 2000);
  }

  const compact: { e?: string; m?: string; c?: Array<{ l: string; d: boolean }> } = {};
  if (equipment) compact.e = equipment;
  if (materials) compact.m = materials;
  if (checklist.length > 0) compact.c = checklist;

  const header = `${MARKER_START}${JSON.stringify(compact)}${MARKER_END}`;
  if (!notes) {
    return header.slice(0, 2000);
  }

  const maxNotesLen = Math.max(0, 2000 - header.length - 1);
  return `${header}\n${notes.slice(0, maxNotesLen)}`.slice(0, 2000);
}

export function hasTechnicalMetadata(parsed: ParsedTechnicalNotes): boolean {
  return (
    Boolean(parsed.equipment) ||
    Boolean(parsed.materials) ||
    parsed.checklist.length > 0
  );
}
