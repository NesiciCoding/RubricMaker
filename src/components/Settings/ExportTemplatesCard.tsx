import { useState } from 'react';
import { SETTINGS_SECTION_IDS } from '../../utils/settingsLinks';
import { useTranslation, Trans } from 'react-i18next';
import { Trash2, Download, Upload, Layout, Star } from 'lucide-react';
import TemplateUploadModal from '../Rubric/TemplateUploadModal';
import { useStoreActions, useStoreSelector } from '../../context/useStore';

export default function ExportTemplatesCard() {
    const { t } = useTranslation();
    const { exportTemplates, settings } = useStoreSelector((s) => ({
        exportTemplates: s.exportTemplates,
        settings: s.settings,
    }));
    const { addExportTemplate, deleteExportTemplate, updateSettings } = useStoreActions();
    const [showTemplateUpload, setShowTemplateUpload] = useState(false);
    return (
        <>
            {/* Export Templates */}
            <div
                id={SETTINGS_SECTION_IDS.exportTemplates}
                className="card"
                style={{ marginBottom: 24, borderLeft: '4px solid var(--accent)' }}
            >
                <div
                    style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        marginBottom: 16,
                    }}
                >
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
                        <Layout size={20} style={{ color: 'var(--accent-text)' }} aria-hidden="true" />
                        <div>
                            <h2 style={{ margin: 0 }}>{t('settings.export_templates')}</h2>
                            <p className="text-muted text-xs" style={{ marginTop: 2 }}>
                                {t('settings.export_templates_help')}
                            </p>
                        </div>
                    </div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <a
                            href="sample-template.docx"
                            download="sample-template.docx"
                            className="btn btn-secondary btn-sm"
                            style={{ textDecoration: 'none' }}
                        >
                            <Download size={14} aria-hidden="true" /> {t('settings.sample_template')}
                        </a>
                        <button className="btn btn-primary btn-sm" onClick={() => setShowTemplateUpload(true)}>
                            <Upload size={14} aria-hidden="true" /> {t('settings.action_upload_template')}
                        </button>
                    </div>
                </div>

                {exportTemplates.length === 0 ? (
                    <div
                        style={{
                            textAlign: 'center',
                            padding: '20px 0',
                            color: 'var(--text-muted)',
                            fontSize: '0.85rem',
                        }}
                    >
                        <Trans i18nKey="settings.empty_state_templates">
                            No templates uploaded yet. Click <strong>Upload Template</strong> to add one.
                        </Trans>
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                        {exportTemplates.map((tmpl) => {
                            const isStyle = tmpl.kind === 'style';
                            const activeId = isStyle ? settings.styleTemplateId : settings.exportTemplateId;
                            const isActive = activeId === tmpl.id;
                            return (
                                <div
                                    key={tmpl.id}
                                    style={{
                                        display: 'flex',
                                        alignItems: 'center',
                                        gap: 12,
                                        background: 'var(--bg-elevated)',
                                        borderRadius: 10,
                                        padding: '12px 16px',
                                        border: isActive ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                                    }}
                                >
                                    <div
                                        style={{
                                            width: 32,
                                            height: 32,
                                            borderRadius: 8,
                                            background: isStyle
                                                ? (tmpl.headingColor ?? 'var(--text-muted)')
                                                : (tmpl.headerColor ?? '#1e3a5f'),
                                            flexShrink: 0,
                                        }}
                                    />
                                    <div style={{ flex: 1 }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                            <span style={{ fontWeight: 600, fontSize: '0.9rem' }}>{tmpl.name}</span>
                                            <span
                                                style={{
                                                    fontSize: '0.7rem',
                                                    fontWeight: 600,
                                                    color: 'var(--text-muted)',
                                                    background: 'var(--bg-panel)',
                                                    borderRadius: 4,
                                                    padding: '1px 6px',
                                                }}
                                            >
                                                {isStyle
                                                    ? t('settings.template_kind_style')
                                                    : t('settings.template_kind_table')}
                                            </span>
                                        </div>
                                        <div
                                            style={{
                                                fontSize: '0.78rem',
                                                color: 'var(--text-muted)',
                                                marginTop: 2,
                                            }}
                                        >
                                            {isStyle
                                                ? tmpl.headingFont || tmpl.bodyFont
                                                    ? t('settings.template_style_summary', {
                                                          heading:
                                                              tmpl.headingFont ?? t('settings.template_default_font'),
                                                          body: tmpl.bodyFont ?? t('settings.template_default_font'),
                                                      })
                                                    : t('settings.template_style_none_detected')
                                                : tmpl.levelHeaders.length > 0
                                                  ? tmpl.levelHeaders.join(' · ')
                                                  : t('settings.no_level_headers')}
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', gap: 6 }}>
                                        <button
                                            type="button"
                                            className={`btn btn-sm ${isActive ? 'btn-primary' : 'btn-ghost'}`}
                                            onClick={() =>
                                                updateSettings(
                                                    isStyle
                                                        ? {
                                                              styleTemplateId: isActive ? undefined : tmpl.id,
                                                          }
                                                        : {
                                                              exportTemplateId: isActive ? undefined : tmpl.id,
                                                          }
                                                )
                                            }
                                        >
                                            <Star size={13} aria-hidden="true" />
                                            {isActive ? t('settings.label_default') : t('settings.action_set_default')}
                                        </button>
                                        <button
                                            type="button"
                                            className="btn btn-ghost btn-icon btn-sm"
                                            aria-label={t('common.delete')}
                                            style={{ color: 'var(--red-text)' }}
                                            onClick={() => {
                                                deleteExportTemplate(tmpl.id);
                                                if (isActive)
                                                    updateSettings(
                                                        isStyle
                                                            ? { styleTemplateId: undefined }
                                                            : { exportTemplateId: undefined }
                                                    );
                                            }}
                                        >
                                            <Trash2 size={14} aria-hidden="true" />
                                        </button>
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
            {showTemplateUpload && (
                <TemplateUploadModal
                    onClose={() => setShowTemplateUpload(false)}
                    onSave={(tmpl) => {
                        addExportTemplate(tmpl);
                        setShowTemplateUpload(false);
                    }}
                />
            )}
        </>
    );
}
