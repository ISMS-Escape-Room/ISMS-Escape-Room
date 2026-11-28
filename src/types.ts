export type NcType = 'major' | 'minor' | 'ofi';

export interface Clause {
  id: string;
  section: string;
  title: string;
  requirement: string;
}

export interface SectionInfo {
  id: string;
  title: string;
}

export interface Fragment {
  id: string;
  text?: string;
  cells?: string[];
  findingId: string | null;
  /** Текст без невідповідності — показується, якщо знахідка не потрапила у варіант гравця */
  cleanText?: string;
  cleanCells?: string[];
}

export interface DocSection {
  id: string;
  heading?: string;
  layout?: 'prose' | 'list' | 'table';
  columns?: string[];
  fragments: Fragment[];
}

export interface DocMeta {
  number: string;
  version?: string;
  date?: string;
  owner?: string;
  approvedBy?: string | null;
}

export type MetaKey = keyof DocMeta;

export type DocKind =
  | 'policy'
  | 'regulation'
  | 'order'
  | 'methodology'
  | 'register'
  | 'statement'
  | 'plan'
  | 'procedure'
  | 'protocol'
  | 'log';

export interface DocumentData {
  id: string;
  title: string;
  kind: DocKind;
  meta: DocMeta;
  metaFindings?: Partial<Record<MetaKey, string>>;
  /** Значення реквізитів без невідповідності (для знахідок у шапці) */
  metaClean?: Partial<Record<MetaKey, string>>;
  sections: DocSection[];
}

/** Знахідка в JSON: символ коду призначається, коли гра обирає варіант */
export interface FindingData {
  id: string;
  topic: string;
  acceptedClauses: string[];
  type: NcType;
  hints: { where: string; section: string };
  explanation: {
    issue: string;
    requirement: string;
    typeReason: string;
    correctiveAction: string;
  };
}

export interface Finding extends FindingData {
  code: { position: number; symbol: string };
}

/** Кімната в JSON: пул знахідок, з якого гра обирає doorCode.length штук */
export interface RoomData {
  id: string;
  order: number;
  title: string;
  clauses: string;
  sections?: string[];
  intro: string;
  doorCode: string;
  documents: DocumentData[];
  findings: FindingData[];
}

/** Кімната у варіанті гравця: лише обрані знахідки, решта фрагментів — «чисті» */
export interface Room {
  id: string;
  order: number;
  title: string;
  clauses: string;
  /** Розділи стандарту кімнати: до них за замовчуванням звужується список пунктів */
  sections?: string[];
  intro: string;
  doorCode: string;
  documents: DocumentData[];
  findings: Finding[];
}

export interface Config {
  contentVersion: string;
  company: string;
  companyShort: string;
  scoring: {
    base: number;
    wrongAttemptPenalty: number;
    sectionHintPenalty: number;
    whereHintCost: number;
    falseFindingPenalty: number;
    cleanFragmentHintPenalty: number;
    maxAttempts: number;
  };
  weights: {
    completeness: number;
    classification: number;
    precision: number;
    independence: number;
  };
  heatmap: { green: number; yellow: number };
  verdict: { independent: number; supervised: number };
  gamification: {
    ranks: { min: number; title: string }[];
    /** Частка балів кімнати для 2 і 3 зірок */
    stars: [number, number];
    fastRoomSeconds: number;
  };
  whereHintSeconds: number;
  rationaleMaxLength: number;
  sections: SectionInfo[];
}

/** Де саме в документі лежить фрагмент (для підказки «Де шукати» і звіту). */
export interface FragmentLocation {
  roomId: string;
  docId: string;
  /** id розділу документа або 'meta' для шапки */
  sectionKey: string;
  fragmentId: string;
  /** Текст фрагмента для цитати в модальному вікні */
  quote: string;
  /** Підпис джерела: «ПОЛ-ІБ-001 · Розділ 5» */
  source: string;
}

/** Увесь контент з пулами знахідок, як він лежить у data/ */
export interface BaseContent {
  config: Config;
  clauses: Clause[];
  rooms: RoomData[];
}

export interface Content {
  config: Config;
  clauses: Clause[];
  clauseById: Map<string, Clause>;
  rooms: Room[];
  findingById: Map<string, Finding>;
  findingRoom: Map<string, Room>;
  fragmentById: Map<string, FragmentLocation & { findingId: string | null }>;
  findingLocation: Map<string, FragmentLocation>;
}

// ---- Стан гравця ----

export interface Attempt {
  clause: string;
  type: NcType;
  clauseOk: boolean;
  typeOk: boolean;
}

export type FindingStatus = 'open' | 'found' | 'revealed';

export interface FindingState {
  status: FindingStatus;
  attempts: Attempt[];
  sectionHint: boolean;
  whereHints: number;
  rationale: string;
}

export interface FalseFinding {
  fragmentId: string;
  roomId: string;
  clause: string;
  type: NcType;
  rationale: string;
}

export interface GameState {
  contentVersion: string;
  playerName: string;
  startedAt: number;
  finishedAt: number | null;
  roomIndex: number;
  findings: Record<string, FindingState>;
  falseFindings: FalseFinding[];
  /** Фрагменти без невідповідності, на яких використали підказку «Який розділ» */
  cleanHints: string[];
  /** Підказки «Де шукати» по кімнатах */
  whereHints: Record<string, number>;
  /** Секунди, проведені в кожній кімнаті */
  roomTime: Record<string, number>;
  openedDoors: string[];
  /** Останній відкритий документ у кожній кімнаті */
  currentDoc: Record<string, string>;
  /** Які знахідки з пулу потрапили у варіант гравця, по кімнатах */
  active: Record<string, string[]>;
  /** Знахідки поспіль з першої спроби (поля необов’язкові: старі збереження теж підходять) */
  streak?: number;
  bestStreak?: number;
}
