import { useId } from 'react';
import { AlertCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { STANDARDS_KEY_SETTINGS_PATH } from '../../utils/standardsKeyLink';
import { useSettings } from '../../context/AppContext';
import Modal from '../ui/Modal';
import StandardsPickerModal from './StandardsPickerModal';
import type { LinkedStandard } from '../../types';

export interface LinkStandardModalProps {
    onSelect: (standard: LinkedStandard) => void;
    onClose: () => void;
}

/** The standards picker, or — without a Common Standards Project API key — a note on where to add one. */
export default function LinkStandardModal({ onSelect, onClose }: LinkStandardModalProps) {
    const { t } = useTranslation();
    const { settings } = useSettings();
    const titleId = useId();
    const navigate = useNavigate();

    if (settings.standardsApiKey) {
        return <StandardsPickerModal apiKey={settings.standardsApiKey} onSelect={onSelect} onClose={onClose} />;
    }
    return (
        <Modal titleId={titleId} onClose={onClose} maxWidth={460}>
            <div className="modal-header">
                <h3 id={titleId}>
                    <AlertCircle size={16} /> {t('rubricBuilder.standards_modal_title')}
                </h3>
                <button className="btn btn-ghost btn-icon" aria-label={t('common.close')} onClick={onClose}>
                    ✕
                </button>
            </div>
            <div className="modal-body">
                <p>{t('tests.standards_api_key_required')}</p>
            </div>
            <div className="modal-footer">
                <button className="btn btn-secondary" onClick={onClose}>
                    {t('rubricBuilder.action_close')}
                </button>
                <button
                    className="btn btn-primary"
                    onClick={() => {
                        onClose();
                        navigate(STANDARDS_KEY_SETTINGS_PATH);
                    }}
                >
                    {t('rubricBuilder.action_open_settings')}
                </button>
            </div>
        </Modal>
    );
}
