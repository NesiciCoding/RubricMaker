import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { TestQuestion } from '../../../types';

vi.mock('react-i18next', () => ({
    useTranslation: () => ({
        t: (key: string, params?: Record<string, unknown>) => (params ? `${key} ${JSON.stringify(params)}` : key),
        i18n: { language: 'en' },
    }),
}));

import ImageLabelAnswer from '../ImageLabelAnswer';
import ImageLabelResult from '../ImageLabelResult';
import ImageLabelFields from '../ImageLabelFields';
import QuestionStimulus from '../QuestionStimulus';

const zoneName = (number: number, name: string) =>
    `tests.taking.image_label_zone_named ${JSON.stringify({ number, name })}`;

const question: TestQuestion = {
    id: 'il',
    type: 'image-label',
    prompt: 'Label the house.',
    points: 2,
    imageUrl: 'https://example.com/house.png',
    imageLabelZones: [
        { id: 'roof', rect: { x: 10, y: 5, w: 80, h: 30 }, correctLabel: 'roof', altText: 'the top' },
        { id: 'door', rect: { x: 40, y: 60, w: 20, h: 35 }, correctLabel: 'door', altText: 'the middle' },
    ],
    imageLabelDistractors: ['garden'],
};

const hotspot: TestQuestion = {
    ...question,
    imageLabelMode: 'hotspot',
    imageLabelZones: question.imageLabelZones!.map((zone) => ({ ...zone, isTarget: zone.id === 'door' })),
};

describe('ImageLabelAnswer', () => {
    it('offers every label alphabetically in a dropdown per numbered zone, and shows the choice on the picture', () => {
        const onChange = vi.fn();
        const { rerender, container } = render(<ImageLabelAnswer question={question} value="" onChange={onChange} />);
        const roof = screen.getByRole('combobox', { name: zoneName(1, 'the top') });
        expect(
            within(roof)
                .getAllByRole('option')
                .map((o) => o.textContent)
        ).toEqual(['tests.taking.matching_select_placeholder', 'door', 'garden', 'roof']);
        fireEvent.change(roof, { target: { value: 'roof' } });
        expect(JSON.parse(onChange.mock.lastCall![0])).toEqual({ roof: 'roof' });

        rerender(<ImageLabelAnswer question={question} value='{"roof":"roof"}' onChange={onChange} />);
        const marker = container.querySelector('[data-zone="1"] label')!;
        expect(marker.getAttribute('for')).toBe(roof.id);
        expect(marker.textContent).toContain('roof');
        expect(container.querySelector('[data-zone="1"]')!.getAttribute('style')).toContain('left: 10%');
    });

    it('toggles hotspot zones as pressed buttons', () => {
        function Harness() {
            const [value, setValue] = useState('');
            return <ImageLabelAnswer question={hotspot} value={value} onChange={setValue} />;
        }
        render(<Harness />);
        const door = screen.getByRole('button', { name: zoneName(2, 'the middle') });
        expect(door).toHaveAttribute('aria-pressed', 'false');
        fireEvent.click(door);
        expect(door).toHaveAttribute('aria-pressed', 'true');
        fireEvent.click(door);
        expect(door).toHaveAttribute('aria-pressed', 'false');
    });

    it('still answers by zone name when the picture is missing', () => {
        const onChange = vi.fn();
        render(<ImageLabelAnswer question={{ ...hotspot, imageUrl: undefined }} value="" onChange={onChange} />);
        fireEvent.click(screen.getByRole('button', { name: zoneName(1, 'the top') }));
        expect(JSON.parse(onChange.mock.lastCall![0])).toEqual(['roof']);
    });
});

describe('ImageLabelResult', () => {
    it('marks each zone right or wrong with the key beside the answer', () => {
        render(<ImageLabelResult question={question} response='{"roof":"roof","door":"garden"}' />);
        const rows = screen.getAllByRole('row').slice(1);
        expect(rows[0]).toHaveTextContent('✓ roof');
        expect(rows[1]).toHaveTextContent('✗ garden');
        expect(rows[1]).toHaveTextContent('door');
    });

    it('shows picked and not picked in hotspot mode', () => {
        render(<ImageLabelResult question={hotspot} response='["roof"]' />);
        const rows = screen.getAllByRole('row').slice(1);
        expect(rows[0]).toHaveTextContent('✗ tests.results.image_label_picked');
        expect(rows[1]).toHaveTextContent('✗ tests.results.image_label_not_picked');
        expect(rows[1]).toHaveTextContent('tests.results.image_label_picked');
    });
});

describe('ImageLabelFields', () => {
    function Editor({ initial }: { initial: TestQuestion }) {
        const [q, setQ] = useState(initial);
        return (
            <>
                <ImageLabelFields question={q} update={(patch) => setQ((prev) => ({ ...prev, ...patch }))} />
                <output data-testid="state">{JSON.stringify(q)}</output>
            </>
        );
    }
    const state = () => JSON.parse(screen.getByTestId('state').textContent!) as TestQuestion;

    it('adds, describes, places and removes zones without a pointer', () => {
        render(<Editor initial={{ ...question, imageLabelZones: [] }} />);
        fireEvent.click(screen.getByRole('button', { name: 'tests.image_label_add_zone' }));
        expect(state().imageLabelZones).toHaveLength(1);
        fireEvent.change(screen.getByLabelText(/tests.image_label_zone_alt/), { target: { value: 'the top' } });
        fireEvent.change(screen.getByLabelText(/tests.image_label_zone_label/), { target: { value: 'roof' } });
        fireEvent.change(screen.getByLabelText('tests.image_label_rect_x'), { target: { value: '95' } });
        expect(state().imageLabelZones![0]).toMatchObject({
            altText: 'the top',
            correctLabel: 'roof',
            rect: { x: 80, y: 40, w: 20, h: 15 },
        });
        fireEvent.click(screen.getByRole('button', { name: /tests.image_label_zone_remove/ }));
        expect(state().imageLabelZones).toEqual([]);
    });

    it('switches to hotspots, where a zone is marked as a target instead of labelled', () => {
        render(<Editor initial={question} />);
        fireEvent.click(screen.getByLabelText('tests.image_label_mode_hotspot'));
        expect(state().imageLabelMode).toBe('hotspot');
        expect(screen.queryByText('tests.image_label_distractors_label')).not.toBeInTheDocument();
        fireEvent.click(screen.getByLabelText(/tests.image_label_zone_target {"number":2}/));
        expect(state().imageLabelZones![1].isTarget).toBe(true);
    });

    it('draws a zone by dragging on the picture, and moves one by dragging it', () => {
        const { container } = render(<Editor initial={{ ...question, imageLabelZones: [] }} />);
        const surface = container.querySelector('[data-image-label-editor]') as HTMLElement;
        surface.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
        fireEvent.pointerDown(surface, { clientX: 20, clientY: 10 });
        fireEvent.pointerMove(surface, { clientX: 60, clientY: 40 });
        fireEvent.pointerUp(surface);
        expect(state().imageLabelZones![0].rect).toEqual({ x: 10, y: 10, w: 20, h: 30 });

        const zone = surface.querySelector('[aria-hidden="true"]') as HTMLElement;
        fireEvent.pointerDown(zone, { clientX: 30, clientY: 20 });
        fireEvent.pointerMove(surface, { clientX: 50, clientY: 30 });
        fireEvent.pointerUp(surface);
        expect(state().imageLabelZones![0].rect).toEqual({ x: 20, y: 20, w: 20, h: 30 });
    });

    it('asks for the picture before zones can be drawn on it', () => {
        const { container } = render(<Editor initial={{ ...question, imageUrl: undefined }} />);
        expect(screen.getByText('tests.image_label_no_image')).toBeInTheDocument();
        fireEvent.change(container.querySelector('#image-label-image-il')!, {
            target: { value: 'https://example.com/x.png' },
        });
        expect(state().imageUrl).toBe('https://example.com/x.png');
    });
});

describe('QuestionStimulus', () => {
    it('leaves the picture to the image-label surface, which draws the zones on it', () => {
        const { container } = render(<QuestionStimulus question={question} />);
        expect(container.querySelector('img')).toBeNull();
    });
});
