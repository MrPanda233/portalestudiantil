// Tipos de la API del panel de administración (/api/admin/*).

import type { SiteContent } from './content';

export const PASSWORD_MIN = 10;
export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,31}$/;

export interface AdminUser {
  username: string;
  name: string;
}

export interface AdminMe {
  user: AdminUser | null;
  hasAdmin: boolean;
  setupReady: boolean; // el código de instalación está configurado en Cloudflare
  content?: SiteContent; // solo si se pide y hay sesión
}

export type CommentFilter = 'todos' | 'reportados' | 'ocultos' | 'eliminados';

export interface AdminComment {
  id: string;
  parentId: string | null;
  nick: string;
  seq: number;
  body: string;
  createdAt: number;
  editedAt: number | null;
  status: 'visible' | 'hidden' | 'deleted';
  reports: number;
  replies: number;
}

export interface AdminCommentsPage {
  comments: AdminComment[];
  nextCursor: number | null;
  counts: Record<CommentFilter, number>;
}

export interface HistoryEntry {
  version: number;
  savedAt: number;
  savedBy: string;
  summary: string;
}

export interface LogEntry {
  at: number;
  who: string;
  action: string;
  detail: string;
}

export interface SessionInfo {
  id: string;
  createdAt: number;
  lastSeen: number;
  device: string;
  current: boolean;
}

// Cuentas del panel, quién está conectado y desde dónde.
export interface AdminAccount {
  username: string;
  name: string;
  main: boolean; // la primera que se creó: es la que puede quitar el acceso a las demás
  you: boolean;
  createdAt: number;
  lastLogin: number | null;
  off: { at: number; by: string } | null;
  sessions: { id: string; device: string; ip: string; place: string; isp: string; createdAt: number; lastSeen: number; current: boolean }[];
}

// Sesiones de los demás administradores, para Mi cuenta. Se cierran desde Métricas y seguridad.
export interface OtherSession {
  name: string;
  device: string;
  createdAt: number;
  lastSeen: number;
}

export interface AdminSettings {
  commentsOpen: boolean;
  reportLimit: number;
}

export interface AdminStats {
  visible: number;
  reported: number;
  hidden: number;
  lastSave: HistoryEntry | null;
}
