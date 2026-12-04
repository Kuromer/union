export type Role =
  | "PRESIDENT"
  | "VICE_PRESIDENT"
  | "CONSULTANT"
  | "HEAD"
  | "VICE"
  | "HR_MONITOR"
  | "HEAD_HR"
  | "MEMBER";

export interface Team {
  id: string;
  code: string;
  name: string;
  description: string;
  is_active: boolean;
}

export interface UserProfile {
  id: string;
  username: string;
  email: string;
  full_name: string;
  phone: string;
  role: Role;
  role_display: string;
  team: string | null;
  team_code: string | null;
  team_name: string | null;
  monitored_team_ids: string[];
  has_avatar: boolean;
  enrolled_courses?: { code: string; name: string; hours: string }[];
  is_active: boolean;
  is_frozen: boolean;
  frozen_reason?: string;
  must_change_password: boolean;
  permissions: Record<string, string>;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface ApiErrorPayload {
  code?: string;
  detail: string;
  fields?: Record<string, string[]>;
}
