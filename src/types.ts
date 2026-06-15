export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  }
}

export interface UserProfile {
  name: string;
  email: string;
  createdAt: string;
}

export interface Card {
  text: string;
  desc?: string;
}

export interface Question {
  id: string;
  text: string;
  type: 'text' | 'choice';
  options?: string[];
  required: boolean;
}

export interface Study {
  id?: string;
  name: string;
  cards: (string | Card)[];
  hasDescriptions: boolean;
  instructions: string;
  preQuestions?: Question[];
  demographicsConfig?: DemographicField[];
  createdAt: string;
  ownerUid: string;
  isPublic: boolean;
  resultsPublic: boolean;
  askReason?: boolean;
  askRecommendation?: boolean;
}

export interface DemographicField {
  id: string;
  label: string;
  placeholder?: string;
  type: 'text' | 'choice';
  options?: string[];
  required: boolean;
  enabled: boolean;
}

export interface ParticipantMeta {
  [key: string]: string;
}

export interface SortingCategory {
  name: string;
  cards: string[];
  reason?: string;
  recommendation?: string;
}

export interface StudyResult {
  id?: string;
  participant: ParticipantMeta;
  preAnswers?: Record<string, string>;
  categories: SortingCategory[];
  status: 'started' | 'completed';
  timestamp: string;
  completedAt?: string;
  durationMs?: number;
  feedback?: string;
}
