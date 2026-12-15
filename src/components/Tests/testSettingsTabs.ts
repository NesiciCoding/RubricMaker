export type TestSettingsTab = 'basics' | 'delivery' | 'scoring' | 'placement' | 'print';

export const TEST_SETTINGS_TABS: { id: TestSettingsTab; labelKey: string }[] = [
    { id: 'basics', labelKey: 'tests.settings_tab_basics' },
    { id: 'delivery', labelKey: 'tests.settings_tab_delivery' },
    { id: 'scoring', labelKey: 'tests.settings_tab_scoring' },
    { id: 'placement', labelKey: 'tests.settings_tab_placement' },
    { id: 'print', labelKey: 'tests.settings_tab_print' },
];
