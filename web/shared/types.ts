import type { ComponentType, ReactNode } from 'react';

export type RequestStatus =
  'OPEN' | 'IN_PROGRESS' | 'ESCALATED' | 'RESOLVED' | 'CLOSED';
export interface Branch {
  id: string;
  name: string;
}
export interface Person {
  id: string;
  fullName: string;
}
export interface User extends Person {
  role: 'ASSOCIATE' | 'LEAD' | 'ADMIN';
  scopes: string[];
}
export interface Member extends Person {
  branchMemberships: { branchId: string }[];
}
export interface TicketSummary {
  id: string;
  title: string;
  status: RequestStatus;
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  category: 'NETWORK' | 'HARDWARE' | 'SOFTWARE' | 'FACILITIES' | 'OTHER';
  dueAt: string;
  branch: Branch;
}
export interface Ticket extends TicketSummary {
  description: string;
  branchId: string;
  assignedTo: Person | null;
  updatedAt: string;
}
export interface Comment {
  id: string;
  author: Person;
  body: string;
}
export interface TicketPage {
  data: TicketSummary[];
  nextCursor: string | null;
}
export type Payload = Record<string, string>;
export type Method = 'GET' | 'POST' | 'PATCH';
export interface CreateProps {
  branches: Branch[];
  submit: (data: Payload) => void;
}
export interface ActionsProps {
  ticket: Ticket;
  user: User;
  members: Member[];
  save: (
    action: 'assignee' | 'status' | 'escalate',
    method: Method,
    data?: Payload,
  ) => void;
}
export interface WorkspaceProps {
  DeskQueue?: ComponentType<DeskQueueProps>;
  Create?: ComponentType<CreateProps>;
  Actions?: ComponentType<ActionsProps>;
}

export interface QueueFilters {
  status: string;
  branch: string;
  search: string;
  descending: boolean;
}

export interface DeskQueueProps {
  user: User;
  branches: Branch[];
  rows: TicketSummary[];
  filters: QueueFilters;
  hasMore: boolean;
  busy: boolean;
  notice: string;
  details: ReactNode;
  onFilter: (filters: Partial<QueueFilters>) => void;
  onOpen: (id: string) => void;
  onClose: () => void;
  onLoadMore: () => void;
  onSignOut: () => void;
}
