import { ExternalLink, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import Modal from '../ui/Modal';
import CommentBankManager from './CommentBankManager';
import type { CommentBankItem } from '../../types';

interface CommentBankModalProps {
    onClose: () => void;
    onSelect?: (item: CommentBankItem) => void;
    /** CEFR skill/level (or other tag) strings to surface a "Suggested" group for, when set */
    suggestedTags?: string[];
}

export default function CommentBankModal({ onClose, onSelect, suggestedTags }: CommentBankModalProps) {
    const { t } = useTranslation();

    return (
        <Modal
            titleId="comment-bank-title"
            onClose={onClose}
            maxWidth={600}
            style={{ display: 'flex', flexDirection: 'column', maxHeight: '85vh' }}
        >
            <div className="modal-header">
                <h3 id="comment-bank-title">{t('commentBank.title')}</h3>
                {/* A new tab, so a grade in progress behind the dialog is not left. The app uses a hash router. */}
                <a
                    href="#/comments"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-ghost btn-sm"
                    style={{ marginLeft: 'auto' }}
                >
                    <ExternalLink size={13} aria-hidden="true" /> {t('commentBank.open_page')}
                    <span className="sr-only">{t('common.opens_new_tab')}</span>
                </a>
                <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label={t('common.close')}>
                    <X size={18} />
                </button>
            </div>

            <div
                className="modal-body"
                style={{ padding: 0, display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}
            >
                <CommentBankManager onSelect={onSelect} suggestedTags={suggestedTags} />
            </div>
        </Modal>
    );
}
