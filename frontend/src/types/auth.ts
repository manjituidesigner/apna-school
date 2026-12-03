import { ThemeColors } from '../constants/theme';

export type UserType = 'SUPER_ADMIN' | 'SCHOOL_SUPER_ADMIN' | 'PARENT' | 'STAFF' | 'STUDENT';

export interface RoleInfo {
  id: string;
  name: string;
  slug: string;
  permissions: string[];
}

export interface AuthUser {
  id: string;
  schoolId: string | null;
  schoolName: string | null;
  schoolCode: string | null;
  schoolTheme?: Partial<ThemeColors>;
  userType: UserType;
  fullName: string;
  email: string | null;
  phone: string | null;
  role: RoleInfo;
}

export interface PermissionItem {
  key: string;
  label: string;
  group: string;
}

export interface SchoolRole {
  id: string;
  school_id: string;
  name: string;
  slug: string;
  description: string | null;
  is_system: boolean;
  permissions: string[];
  user_count?: number;
}

export interface SchoolItem {
  id: string;
  name: string;
  code: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  is_active: boolean;
  total_users?: number;
}

export interface SchoolUserItem {
  id: string;
  school_id: string | null;
  user_type: UserType;
  full_name: string;
  email: string | null;
  phone: string | null;
  is_active: boolean;
  role_id?: string;
  role_name: string;
  role_slug: string;
  school_name?: string;
}
