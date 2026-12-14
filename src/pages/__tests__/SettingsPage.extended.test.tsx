import React from 'react';
import { screen, fireEvent, within, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderWithRouter } from '../../test-utils/renderWithProviders';
import { DEFAULT_FORMAT } from '../../types';
import type { AppSettings, GradeScale, StandardMasteryTarget } from '../../types';

const mockSettings: AppSettings = {
    defaultGradeScaleId: 'gs1',
    theme: 'dark',
    language: 'en',
    accentColor: '#3b82f6',
    defaultFormat: DEFAULT_FORMAT,
    userRole: 'admin',
};

const mockGradeScale: GradeScale = {
    id: 'gs1',
    name: 'Letter',
    type: 'letter',
    ranges: [{ min: 0, max: 100, label: 'A', color: '#22c55e' }],
};

const mockUpdateSettings = vi.fn((patch: Partial<AppSettings>) => Object.assign(mockSettings, patch));
const mockAddGradeScale = vi.fn(() => ({ ...mockGradeScale, id: 'gs2' }));
// Mirrors the real reducer: replace the entity so later handlers read the updated scale.
const mockUpdateGradeScale = vi.fn((scale: GradeScale) => {
    const idx = mockGradeScalesArr.findIndex((s) => s.id === scale.id);
    if (idx >= 0) mockGradeScalesArr[idx] = scale;
});
const mockDeleteGradeScale = vi.fn();
const mockImportBackup = vi.fn();
const mockShowToast = vi.fn();
const mockSaveAs = vi.fn();
const mockExportFullBackup = vi.fn(() => '{"rubrics":[{}],"students":[],"classes":[]}');
const mockHashPin = vi.fn(async (pin: string) => `hashed:${pin}`);
const mockVerifyPin = vi.fn(async () => true);
const mockIsHashed = vi.fn(() => true);
const mockChangeLanguage = vi.fn();
const mockDbStatus = vi.hoisted(() => ({ isConnected: false }));

const mockGradeScalesArr = [mockGradeScale];
const mockTargetsArr: StandardMasteryTarget[] = [];

const mockAppValue = {
    settings: mockSettings,
    updateSettings: mockUpdateSettings,
    gradeScales: mockGradeScalesArr,
    addGradeScale: mockAddGradeScale,
    updateGradeScale: mockUpdateGradeScale,
    deleteGradeScale: mockDeleteGradeScale,
    commentBank: [] as never[],
    exportTemplates: [] as never[],
    addExportTemplate: vi.fn(),
    deleteExportTemplate: vi.fn(),
    rubrics: [] as never[],
    students: [] as never[],
    classes: [] as never[],
    studentRubrics: [] as never[],
    importBackup: mockImportBackup,
    standardMasteryTargets: mockTargetsArr,
    addStandardMasteryTarget: vi.fn(),
    updateStandardMasteryTarget: vi.fn(),
    deleteStandardMasteryTarget: vi.fn(),
};

vi.mock('../../context/AppContext', () => ({
    useApp: () => mockAppValue,
    useRoster: () => mockAppValue,
    useStudents: () => mockAppValue,
    useClasses: () => mockAppValue,
    useGrading: () => mockAppValue,
    useAuthoring: () => mockAppValue,
    useAssessment: () => mockAppValue,
    useEssays: () => mockAppValue,
    useFlashcards: () => mockAppValue,
    useSettings: () => mockAppValue,
    usePlatform: () => mockAppValue,
}));

vi.mock('../../context/useStore', () => ({
    useStoreSelector: (selector: (state: never) => unknown) => selector(mockAppValue as never),
    useStoreActions: () => mockAppValue,
}));

// Cohort calibration is driven from here so the panel's calibrated and standard states are both
// reachable without fabricating piles of evidence; the real builder has its own test file.
const calibrationCohortsMock = vi.hoisted(() => ({ value: [] as unknown[] }));
vi.mock('../../utils/calibrationCohorts', () => ({
    buildCalibrationCohorts: () => calibrationCohortsMock.value,
}));

vi.mock('../../hooks/useDbStatus', () => ({
    useDbStatus: () => ({ isConnected: mockDbStatus.isConnected }),
}));

vi.mock('../../hooks/useToast', () => ({
    useToast: () => ({ showToast: mockShowToast }),
}));

vi.mock('file-saver', () => ({
    saveAs: (...args: unknown[]) => mockSaveAs(...args),
}));

let mockLocalMode = false;
vi.mock('../../store/storage', () => ({
    exportFullBackup: (...args: Parameters<typeof mockExportFullBackup>) => mockExportFullBackup(...args),
    isLocalMode: () => mockLocalMode,
}));

vi.mock('../../utils/pinHash', () => ({
    hashPin: (...args: Parameters<typeof mockHashPin>) => mockHashPin(...args),
    verifyPin: (...args: Parameters<typeof mockVerifyPin>) => mockVerifyPin(...args),
    isHashed: (...args: Parameters<typeof mockIsHashed>) => mockIsHashed(...args),
}));

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, opts?: string | Record<string, unknown>) => {
            if (typeof opts === 'string') return opts;
            if (opts && typeof opts === 'object') return `${key}:${JSON.stringify(opts)}`;
            return key;
        },
        i18n: { language: 'en', changeLanguage: mockChangeLanguage },
    }),
    Trans: ({ i18nKey }: { i18nKey: string }) => React.createElement('span', null, i18nKey),
}));

let SettingsPageComp: React.ComponentType;

function renderPage() {
    return renderWithRouter(<SettingsPageComp />);
}

function findButtonByText(text: string): HTMLElement {
    return screen.getAllByRole('button').find((b) => b.textContent?.includes(text))!;
}

describe('SettingsPage extended', () => {
    beforeEach(async () => {
        vi.clearAllMocks();
        mockSettings.userRole = 'admin';
        delete mockSettings.adminPin;
        mockSettings.language = 'en';
        mockSettings.accentColor = '#3b82f6';
        mockGradeScalesArr.length = 0;
        mockGradeScalesArr.push({ ...mockGradeScale });
        mockTargetsArr.length = 0;
        calibrationCohortsMock.value = [];
        mockDbStatus.isConnected = false;
        mockVerifyPin.mockResolvedValue(true);
        mockIsHashed.mockReturnValue(true);
        const mod = await import('../SettingsPage');
        SettingsPageComp = mod.default;
    });

    it('normalizes legacy and invalid stored roles', () => {
        mockSettings.userRole = 'user' as AppSettings['userRole'];
        renderPage();
        // 'user' maps to teacher (badge + switch button both show the teacher label)
        expect(screen.getAllByText('settings.role_teacher_label').length).toBeGreaterThan(0);

        mockSettings.userRole = 'alien' as AppSettings['userRole'];
        renderPage();
        // unknown values fall back to admin
        expect(screen.getAllByText('settings.role_admin_label').length).toBeGreaterThan(0);
    });

    // #615: AppContext applies the language on every route, so the page only records the choice.
    it('records a language pick as a choice instead of switching i18n itself', () => {
        mockSettings.language = 'nl';
        renderPage();
        expect(mockChangeLanguage).not.toHaveBeenCalled();
        fireEvent.change(document.getElementById('setting-language')!, { target: { value: 'fr' } });
        expect(mockUpdateSettings).toHaveBeenCalledWith({ language: 'fr', languageChosen: true });
    });

    it('shows a calibrated cohort with its weights, evidence count and residual spread', () => {
        calibrationCohortsMock.value = [
            {
                key: 'jaar-2|havo',
                year: 'jaar-2',
                voTrack: 'havo',
                classNames: ['HAVO 2A'],
                studentCount: 24,
                grammar: {
                    weights: { writing: 0.58, test: 0.29, flashcards: 0.13 },
                    source: 'calibrated',
                    sampleCount: 87,
                    blend: 0.59,
                    spread: { writing: 0, test: 2025, flashcards: 2025 },
                },
                cefr: [
                    {
                        skill: 'writing',
                        source: 'calibrated',
                        expectedRange: { min: 'a2-plus', max: 'a2-plus' },
                        standardRange: { min: 'b1-minus', max: 'b1-minus' },
                        studentCount: 18,
                        agreement: 0.83,
                        shift: -1,
                    },
                    { skill: 'reading', source: 'curriculum', studentCount: 4, agreement: 0, shift: 0 },
                ],
            },
        ];
        renderPage();
        fireEvent.click(screen.getByText('settings.tab_teaching'));

        expect(
            screen.getByText('settings.calibration_grammar_weights:{"writing":58,"test":29,"flashcards":13}')
        ).toBeInTheDocument();
        expect(screen.getByText('settings.calibration_grammar_samples:{"samples":87,"min":40}')).toBeInTheDocument();
        expect(screen.getByText('settings.calibration_cefr_shifted:{"count":1,"total":2}')).toBeInTheDocument();
        expect(screen.getByText('Jaar 2')).toBeInTheDocument();
        expect(screen.getByText('HAVO · HAVO 2A')).toBeInTheDocument();
        // Spread is shown as a root-mean-square disagreement tooltip on the blend cell. The testing
        // library's default normalizer collapses the newline between the two lines into a space.
        expect(
            screen.getByTitle(
                'settings.calibration_spread_label:{"writing":"0.0","test":"45.0","flashcards":"45.0"} settings.calibration_spread_tooltip'
            )
        ).toBeInTheDocument();
    });

    it('shows a cohort on the standard values with the reason it has not calibrated', () => {
        calibrationCohortsMock.value = [
            {
                key: 'jaar-3|vwo',
                year: 'jaar-3',
                voTrack: 'vwo',
                classNames: ['VWO 3B'],
                studentCount: 19,
                grammar: {
                    weights: { writing: 0.45, test: 0.35, flashcards: 0.2 },
                    source: 'standard',
                    sampleCount: 6,
                    blend: 0,
                    reason: 'insufficient-samples',
                },
                cefr: [{ skill: 'writing', source: 'curriculum', studentCount: 0, agreement: 0, shift: 0 }],
            },
        ];
        renderPage();
        fireEvent.click(screen.getByText('settings.tab_teaching'));

        expect(screen.getAllByText('settings.calibration_standard').length).toBe(2);
        expect(screen.getByText('settings.calibration_grammar_samples:{"samples":6,"min":40}')).toBeInTheDocument();
        expect(
            screen.getByTitle('settings.calibration_reason_insufficient:{"samples":6,"min":40}')
        ).toBeInTheDocument();
        expect(screen.getByTitle('settings.calibration_cefr_tooltip:{"min":10,"share":60}')).toBeInTheDocument();
    });

    it('switches i18n language to the stored setting on mount', () => {
        mockSettings.language = 'nl';
        renderPage();
        expect(mockChangeLanguage).not.toHaveBeenCalled();
        fireEvent.change(document.getElementById('setting-language')!, { target: { value: 'fr' } });
        expect(mockUpdateSettings).toHaveBeenCalledWith({ language: 'fr', languageChosen: true });
    });

    describe('switching to the Student role (#623)', () => {
        afterEach(() => {
            mockLocalMode = false;
        });

        it('asks for confirmation and does nothing when cancelled', async () => {
            mockSettings.userRole = 'teacher';
            renderPage();
            fireEvent.click(findButtonByText('settings.role_student_label'));
            expect(await screen.findByText('settings.switch_to_student_title')).toBeInTheDocument();
            expect(screen.getByText('settings.switch_to_student_message')).toBeInTheDocument();
            fireEvent.click(findButtonByText('common.cancel'));
            await waitFor(() => expect(screen.queryByText('settings.switch_to_student_title')).not.toBeInTheDocument());
            expect(mockUpdateSettings).not.toHaveBeenCalledWith({ userRole: 'student' });
        });

        it('switches after confirming and explains the way back in local mode', async () => {
            mockSettings.userRole = 'teacher';
            mockLocalMode = true;
            renderPage();
            fireEvent.click(findButtonByText('settings.role_student_label'));
            expect(await screen.findByText('settings.switch_to_student_message_local')).toBeInTheDocument();
            fireEvent.click(findButtonByText('settings.switch_to_student_confirm'));
            await waitFor(() => expect(mockUpdateSettings).toHaveBeenCalledWith({ userRole: 'student' }));
        });
    });

    describe('PIN-gated admin role switch', () => {
        it('requires the admin PIN to switch to admin and applies the role on success', async () => {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            renderPage();

            fireEvent.click(findButtonByText('settings.role_admin_label'));
            const input = screen.getByLabelText('settings.admin_password_label');
            fireEvent.change(input, { target: { value: '1234' } });
            fireEvent.click(findButtonByText('common.confirm'));

            await waitFor(() => expect(mockVerifyPin).toHaveBeenCalledWith('1234', 'rm-pin-v2:salt:hash'));
            await waitFor(() => expect(mockUpdateSettings).toHaveBeenCalledWith({ userRole: 'admin' }));
            expect(mockShowToast).toHaveBeenCalledWith(
                'settings.role_changed_to:{"role":"settings.role_admin_label"}',
                'success'
            );
        });

        it('shows an error and does not switch when the PIN is wrong', async () => {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            mockVerifyPin.mockResolvedValue(false);
            renderPage();

            fireEvent.click(findButtonByText('settings.role_admin_label'));
            fireEvent.change(screen.getByLabelText('settings.admin_password_label'), { target: { value: '0000' } });
            fireEvent.click(findButtonByText('common.confirm'));

            await waitFor(() => expect(screen.getByText('settings.admin_pin_incorrect')).toBeInTheDocument());
            expect(mockUpdateSettings).not.toHaveBeenCalledWith({ userRole: 'admin' });
        });

        it('upgrades a legacy plaintext PIN to a hash on first successful use', async () => {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = '1234';
            mockIsHashed.mockReturnValue(false);
            renderPage();

            fireEvent.click(findButtonByText('settings.role_admin_label'));
            fireEvent.change(screen.getByLabelText('settings.admin_password_label'), { target: { value: '1234' } });
            fireEvent.click(findButtonByText('common.confirm'));

            await waitFor(() => expect(mockUpdateSettings).toHaveBeenCalledWith({ adminPin: 'hashed:1234' }));
            expect(mockUpdateSettings).toHaveBeenCalledWith({ userRole: 'admin' });
        });

        it('toggles the PIN visibility in the role-switch dialog', () => {
            mockSettings.userRole = 'teacher';
            mockSettings.adminPin = '1234';
            renderPage();

            fireEvent.click(findButtonByText('settings.role_admin_label'));
            const input = screen.getByLabelText('settings.admin_password_label') as HTMLInputElement;
            expect(input.type).toBe('password');
            fireEvent.click(screen.getByRole('button', { name: 'settings.admin_show_password' }));
            expect(input.type).toBe('text');
        });
    });

    describe('admin PIN management', () => {
        function goToAdminTab() {
            fireEvent.click(screen.getByText('settings.tab_administration'));
        }

        it('sets a new admin password', async () => {
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_set_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_new_password'), { target: { value: '1234' } });
            fireEvent.change(screen.getByLabelText('settings.admin_confirm_password'), { target: { value: '1234' } });
            fireEvent.click(findButtonByText('settings.admin_save_password'));

            await waitFor(() => expect(mockUpdateSettings).toHaveBeenCalledWith({ adminPin: 'hashed:1234' }));
            expect(mockShowToast).toHaveBeenCalledWith('settings.admin_password_saved', 'success');
        });

        it('rejects an empty or mismatched new password', async () => {
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_set_password'));
            fireEvent.click(findButtonByText('settings.admin_save_password'));
            expect(screen.getByText('settings.admin_err_empty')).toBeInTheDocument();

            fireEvent.change(screen.getByLabelText('settings.admin_new_password'), { target: { value: 'aaaa' } });
            fireEvent.change(screen.getByLabelText('settings.admin_confirm_password'), { target: { value: 'bbbb' } });
            fireEvent.click(findButtonByText('settings.admin_save_password'));
            expect(screen.getByText('settings.admin_err_mismatch')).toBeInTheDocument();
            expect(mockUpdateSettings).not.toHaveBeenCalledWith({ adminPin: expect.any(String) });
        });

        it('verifies the current password when changing it', async () => {
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_change_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_current_password'), { target: { value: 'old' } });
            fireEvent.change(screen.getByLabelText('settings.admin_new_password'), { target: { value: 'new' } });
            fireEvent.change(screen.getByLabelText('settings.admin_confirm_password'), { target: { value: 'new' } });
            fireEvent.click(findButtonByText('settings.admin_save_password'));

            await waitFor(() => expect(mockVerifyPin).toHaveBeenCalledWith('old', 'rm-pin-v2:salt:hash'));
            expect(mockUpdateSettings).toHaveBeenCalledWith({ adminPin: 'hashed:new' });
        });

        it('rejects a change with the wrong current password', async () => {
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            mockVerifyPin.mockResolvedValue(false);
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_change_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_current_password'), { target: { value: 'wrong' } });
            fireEvent.change(screen.getByLabelText('settings.admin_new_password'), { target: { value: 'new' } });
            fireEvent.change(screen.getByLabelText('settings.admin_confirm_password'), { target: { value: 'new' } });
            fireEvent.click(findButtonByText('settings.admin_save_password'));

            await waitFor(() => expect(screen.getByText('settings.admin_err_current')).toBeInTheDocument());
            expect(mockUpdateSettings).not.toHaveBeenCalledWith({ adminPin: 'hashed:new' });
        });

        it('removes the admin password after verifying the current one', async () => {
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_remove_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_current_password'), { target: { value: '1234' } });
            fireEvent.click(findButtonByText('settings.admin_remove_password'));

            await waitFor(() => expect(mockUpdateSettings).toHaveBeenCalledWith({ adminPin: undefined }));
            expect(mockShowToast).toHaveBeenCalledWith('settings.admin_password_removed', 'info');
        });

        it('rejects removing the password with the wrong current one', async () => {
            mockSettings.adminPin = 'rm-pin-v2:salt:hash';
            mockVerifyPin.mockResolvedValue(false);
            renderPage();
            goToAdminTab();
            fireEvent.click(findButtonByText('settings.admin_remove_password'));
            fireEvent.change(screen.getByLabelText('settings.admin_current_password'), { target: { value: 'wrong' } });
            fireEvent.click(findButtonByText('settings.admin_remove_password'));

            await waitFor(() => expect(screen.getByText('settings.admin_err_current')).toBeInTheDocument());
            expect(mockUpdateSettings).not.toHaveBeenCalledWith({ adminPin: undefined });
        });
    });

    describe('backup export/import', () => {
        it('exports a backup file via saveAs', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_export_backup'));

            expect(mockExportFullBackup).toHaveBeenCalled();
            expect(mockSaveAs).toHaveBeenCalledWith(expect.any(Blob), 'rubric-maker-backup.json');
        });

        async function importBackupFile(content: string) {
            const file = new File([content], 'backup.json', { type: 'application/json' });
            const input = document.querySelector('input[type="file"]') as HTMLInputElement;
            fireEvent.change(input, { target: { files: [file] } });
        }

        it('previews a valid backup and confirms the import', async () => {
            mockImportBackup.mockResolvedValue(true);
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_administration'));
            await importBackupFile(
                '{"rubrics":[{"id":"r1"}],"students":[{"id":"s1"}],"classes":[],"studentRubrics":[]}'
            );

            const dialog = await screen.findByRole('dialog');
            expect(within(dialog).getByText('settings.backup_preview_title')).toBeInTheDocument();
            // Summary counts come from the parsed JSON — rubrics: 1, students: 1
            expect(within(dialog).getAllByText('1')).toHaveLength(2);

            fireEvent.click(within(dialog).getByText('settings.action_confirm_import'));
            await waitFor(() => expect(mockImportBackup).toHaveBeenCalled());
            expect(mockShowToast).toHaveBeenCalledWith('toast.import_success', 'success');
        });

        it('lists the settings a restore changes and says the role in the backup is ignored (#633)', async () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_administration'));
            const theme = mockSettings.theme === 'dark' ? 'light' : 'dark';
            await importBackupFile(JSON.stringify({ settings: { ...mockSettings, theme, userRole: 'student' } }));

            const dialog = await screen.findByRole('dialog');
            const section = within(dialog).getByRole('region', { name: 'settings.backup_preview_settings_title' });
            expect(within(section).getByText('theme')).toBeInTheDocument();
            expect(within(section).getByText(`: ${mockSettings.theme} → ${theme}`)).toBeInTheDocument();
            expect(within(section).queryByText('userRole')).toBeNull();
            expect(within(section).getByText('settings.backup_preview_protected_ignored')).toBeInTheDocument();
        });

        it('says no settings change when the backup has none', async () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_administration'));
            await importBackupFile('{"rubrics":[]}');

            const dialog = await screen.findByRole('dialog');
            expect(within(dialog).getByText('settings.backup_preview_settings_none')).toBeInTheDocument();
            expect(within(dialog).getByText('settings.backup_preview_protected_note')).toBeInTheDocument();
        });

        it('shows an error toast for invalid or non-object backup files', async () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_administration'));
            await importBackupFile('not json');
            await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('toast.import_error', 'error'));

            await importBackupFile('[]');
            await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('toast.import_error', 'error'));
        });

        it('shows an error toast when the import itself fails', async () => {
            mockImportBackup.mockResolvedValue(false);
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_administration'));
            await importBackupFile('{"rubrics":[]}');

            const dialog = await screen.findByRole('dialog');
            fireEvent.click(within(dialog).getByText('settings.action_confirm_import'));
            await waitFor(() => expect(mockShowToast).toHaveBeenCalledWith('toast.import_error', 'error'));
        });
    });

    describe('accent color', () => {
        it('flags an invalid hex color and does not persist it', () => {
            renderPage();
            const textInput = screen.getByLabelText('settings.accent_color_label');
            fireEvent.change(textInput, { target: { value: '#12345' } });
            expect(screen.getByText('settings.accent_color_invalid')).toBeInTheDocument();
            expect(mockUpdateSettings).not.toHaveBeenCalledWith(expect.objectContaining({ accentColor: '#12345' }));

            fireEvent.change(textInput, { target: { value: '#ffaa00' } });
            expect(screen.queryByText('settings.accent_color_invalid')).not.toBeInTheDocument();
            expect(mockUpdateSettings).toHaveBeenCalledWith({ accentColor: '#ffaa00', colorPreset: undefined });
        });
    });

    describe('grade scale management', () => {
        it('edits range fields and adds/removes ranges', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));

            const labelInput = screen.getAllByDisplayValue('A')[0] as HTMLInputElement;
            fireEvent.change(labelInput, { target: { value: 'Excellent' } });
            const labels = (call: number) =>
                (mockUpdateGradeScale.mock.calls[call][0] as GradeScale).ranges.map((r) => r.label);
            expect(labels(0)).toEqual(['Excellent']);

            fireEvent.click(findButtonByText('settings.action_add_range'));
            expect(labels(1)).toEqual(['Excellent', 'settings.grade_range_new']);

            // The ranges table contains a per-row delete button; removing the first
            // range leaves only the newly added one.
            const table = screen.getByRole('table');
            fireEvent.click(within(table).getByRole('button', { name: 'common.delete' }));
            expect(labels(2)).toEqual(['settings.grade_range_new']);

            fireEvent.click(findButtonByText('settings.action_collapse'));
            expect(screen.queryByText('settings.label_min_pct')).not.toBeInTheDocument();
        });

        it('shows range warnings for a malformed scale and hides them when collapsed', () => {
            // 0–49 + 60–95 leaves 50–59 in a gap and never reaches 100%.
            mockGradeScalesArr[0] = {
                id: 'gs1',
                name: 'Gappy',
                type: 'custom',
                ranges: [
                    { min: 60, max: 95, label: 'D', color: '#eab308' },
                    { min: 0, max: 49, label: 'F', color: '#ef4444' },
                ],
            } as GradeScale;
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));
            expect(screen.getByText('settings.range_warning_gap')).toBeInTheDocument();
            expect(screen.getByText('settings.range_warning_coverage')).toBeInTheDocument();
            expect(screen.queryByText('settings.range_warning_overlap')).not.toBeInTheDocument();

            fireEvent.click(findButtonByText('settings.action_collapse'));
            expect(screen.queryByText('settings.range_warning_gap')).not.toBeInTheDocument();
        });

        it('keeps the warnings quiet for a well-formed scale and for a fresh placeholder row', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));
            // 0–100 is complete.
            expect(screen.queryByText('settings.range_warning_coverage')).not.toBeInTheDocument();

            // A brand-new 0–0 row is a placeholder, so adding it raises nothing.
            fireEvent.click(findButtonByText('settings.action_add_range'));
            expect(screen.queryByText('settings.range_warning_coverage')).not.toBeInTheDocument();
        });

        it('leaves an untouched bound alone when another field of the row is edited', () => {
            // A scale imported with a fractional floor: renaming the row must not round 89.5 to 90.
            mockGradeScalesArr[0] = {
                id: 'gs1',
                name: 'Half marks',
                type: 'custom',
                ranges: [{ min: 89.5, max: 100, label: 'A', color: '#22c55e' }],
            } as GradeScale;
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));

            fireEvent.change(within(screen.getByRole('table')).getAllByRole('textbox')[0], {
                target: { value: 'A*' },
            });

            const saved = mockUpdateGradeScale.mock.calls[0][0] as GradeScale;
            expect(saved.ranges[0]).toMatchObject({ label: 'A*', min: 89.5, max: 100 });
        });

        it('clamps range percentages to 0–100', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(findButtonByText('settings.action_edit'));
            const [minInput, maxInput] = within(screen.getByRole('table')).getAllByRole(
                'spinbutton'
            ) as HTMLInputElement[];

            fireEvent.change(maxInput, { target: { value: '950' } });
            expect((mockUpdateGradeScale.mock.calls[0][0] as GradeScale).ranges[0].max).toBe(100);

            fireEvent.change(minInput, { target: { value: '-20' } });
            expect((mockUpdateGradeScale.mock.calls[1][0] as GradeScale).ranges[0].min).toBe(0);
        });

        it('deletes a non-default grade scale after confirmation', () => {
            mockGradeScalesArr.push({ id: 'gs2', name: 'Points', type: 'custom', ranges: [] });
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));

            const deleteButtons = screen.getAllByRole('button', { name: 'common.delete' });
            fireEvent.click(deleteButtons[1]);
            const dialog = screen.getByRole('dialog');
            expect(within(dialog).getByText('settings.delete_scale_confirm')).toBeInTheDocument();
            fireEvent.click(within(dialog).getByText('common.delete'));
            expect(mockDeleteGradeScale).toHaveBeenCalledWith('gs2');
        });

        it('blocks deleting the default grade scale with a toast', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            fireEvent.click(screen.getAllByRole('button', { name: 'common.delete' })[0]);

            expect(mockDeleteGradeScale).not.toHaveBeenCalled();
            expect(mockShowToast).toHaveBeenCalledWith('settings.alert_cannot_delete_default', 'info');
        });

        it('falls back to the scale name when no preset translation exists', () => {
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            expect(screen.getByRole('option', { name: 'Letter' })).toBeInTheDocument();
        });
    });

    describe('role restrictions', () => {
        it('hides the Teaching tab and downgrades back to General when a student clicks Administration', () => {
            mockSettings.userRole = 'student';
            renderPage();

            expect(screen.queryByText('settings.tab_teaching')).not.toBeInTheDocument();
            const adminTab = screen.getByRole('tab', { name: 'settings.tab_administration_locked' });
            fireEvent.click(adminTab);
            // The downgrade effect immediately resets non-general tabs for non-teacher roles.
            expect(screen.getByRole('tab', { name: 'settings.tab_general' })).toHaveAttribute('aria-selected', 'true');
        });

        it('resets to the General tab when the role downgrades while on Teaching', () => {
            mockSettings.userRole = 'teacher';
            renderPage();
            fireEvent.click(screen.getByText('settings.tab_teaching'));
            expect(screen.getByText('settings.grade_scales')).toBeInTheDocument();

            // Simulate the role changing from outside (e.g. a sync applying a stored role):
            // the next state change re-renders and the guard effect snaps back to General.
            mockSettings.userRole = 'student';
            fireEvent.click(screen.getByText('settings.tab_administration'));
            expect(screen.queryByText('settings.grade_scales')).not.toBeInTheDocument();
            expect(screen.getByRole('tab', { name: 'settings.tab_general' })).toHaveAttribute('aria-selected', 'true');
        });

        it('switches role without a PIN prompt when no admin PIN is set', () => {
            mockSettings.userRole = 'teacher';
            renderPage();
            fireEvent.click(findButtonByText('settings.role_admin_label'));
            expect(screen.queryByLabelText('Admin password')).not.toBeInTheDocument();
            expect(mockUpdateSettings).toHaveBeenCalledWith({ userRole: 'admin' });
        });
    });
});
