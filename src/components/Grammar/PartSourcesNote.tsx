import { useTranslation } from 'react-i18next';
import type { PartSource, PartSourceKind } from '../../utils/partEvidence';

const KIND_KEYS: Record<PartSourceKind, string> = {
    'paradigm-column': 'grammarOverview.part_source_paradigm',
    'translation-chunk': 'grammarOverview.part_source_translation',
    'marking-point': 'grammarOverview.part_source_marking_point',
};

/** "From parts: Paradigm column “past participle”, …" — which tagged parts a test count came from. */
export default function PartSourcesNote({ sources }: { sources: PartSource[] | undefined }) {
    const { t } = useTranslation();
    if (!sources || sources.length === 0) return null;
    return (
        <div data-part-sources style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 2 }}>
            {t('grammarOverview.part_sources', {
                list: sources.map((s) => t(KIND_KEYS[s.kind], { label: s.label })).join(', '),
            })}
        </div>
    );
}
