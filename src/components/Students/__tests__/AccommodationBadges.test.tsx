import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

import AccommodationBadges from '../AccommodationBadges';

describe('AccommodationBadges', () => {
    it('renders nothing without accommodations', () => {
        const { container } = render(<AccommodationBadges />);
        expect(container).toBeEmptyDOMElement();
    });

    it('shows the read-aloud badge', () => {
        render(<AccommodationBadges readAloud />);
        expect(screen.getByText('accommodations.read_aloud')).toBeInTheDocument();
        expect(screen.queryByText('accommodations.time_extra')).toBeNull();
    });

    it('shows the extra-time badge', () => {
        render(<AccommodationBadges time="extra" />);
        expect(screen.getByText('accommodations.time_extra')).toBeInTheDocument();
        expect(screen.queryByText('accommodations.read_aloud')).toBeNull();
    });

    it('shows both badges, including untimed', () => {
        render(<AccommodationBadges readAloud time="untimed" />);
        expect(screen.getByText('accommodations.read_aloud')).toBeInTheDocument();
        expect(screen.getByText('accommodations.time_untimed')).toBeInTheDocument();
    });
});
