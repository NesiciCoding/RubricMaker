import { GraduationCap, Shield, User, type LucideIcon } from 'lucide-react';
import type { UserRole } from '../types';

/** How each role is named, drawn and described wherever roles are shown. */
export const ROLE_META: Record<
    UserRole,
    { labelKey: string; Icon: LucideIcon; badgeClass: string; descriptionKey: string }
> = {
    admin: {
        labelKey: 'settings.role_admin_label',
        Icon: Shield,
        badgeClass: 'role-badge-admin',
        descriptionKey: 'settings.role_admin_description',
    },
    teacher: {
        labelKey: 'settings.role_teacher_label',
        Icon: User,
        badgeClass: 'role-badge-teacher',
        descriptionKey: 'settings.role_teacher_description',
    },
    student: {
        labelKey: 'settings.role_student_label',
        Icon: GraduationCap,
        badgeClass: 'role-badge-student',
        descriptionKey: 'settings.role_student_description',
    },
};

export const ROLES: readonly UserRole[] = ['admin', 'teacher', 'student'];
