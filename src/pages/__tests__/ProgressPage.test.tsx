import { act, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProgressTab } from '../../utils/progressTabs';

const settings = vi.hoisted(() => {
    const listeners = new Set<() => void>();
    const store = {
        current: { activeClassId: undefined as string | undefined },
        set(activeClassId: string | undefined) {
            store.current = { activeClassId };
            listeners.forEach((listener) => listener());
        },
        subscribe(listener: () => void) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
    return store;
});

vi.mock('react-i18next', () => ({
    useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('../../context/AppContext', async () => {
    const { useSyncExternalStore } = await import('react');
    return {
        useSettings: () => ({
            settings: useSyncExternalStore(settings.subscribe, () => settings.current),
        }),
    };
});

const CLASSES = [{ id: 'c1' }, { id: 'c2' }];

async function fakeTab(tab: ProgressTab) {
    const { default: ProgressTabs } = await import('../../components/Progress/ProgressTabs');
    const { useClassFilterParam } = await import('../../hooks/useClassFilterParam');
    return function FakeTab() {
        const [classId, setClassId] = useClassFilterParam(CLASSES);
        return (
            <>
                <h1>{tab}</h1>
                <ProgressTabs active={tab} />
                <output data-testid="class">{classId}</output>
                {['all', 'c1', 'c2'].map((id) => (
                    <button key={id} type="button" onClick={() => setClassId(id)}>
                        {`class ${id}`}
                    </button>
                ))}
            </>
        );
    };
}

vi.mock('../CefrOverviewPage', async () => ({ default: await fakeTab('cefr') }));
vi.mock('../GrammarOverviewPage', async () => ({ default: await fakeTab('grammar') }));
vi.mock('../VocabularyDashboardPage', async () => ({ default: await fakeTab('vocabulary') }));

function Where() {
    const { search } = useLocation();
    return <span data-testid="search">{search}</span>;
}

async function renderAt(url: string) {
    const { default: ProgressPage } = await import('../ProgressPage');
    const router = createMemoryRouter(
        [
            {
                path: '/progress',
                element: (
                    <>
                        <ProgressPage />
                        <Where />
                    </>
                ),
            },
        ],
        { initialEntries: [url] }
    );
    render(<RouterProvider router={router} />);
}

beforeEach(() => {
    settings.current = { activeClassId: undefined };
});

describe('ProgressPage', () => {
    it('opens the CEFR tab by default and the tab named in the address otherwise', async () => {
        await renderAt('/progress');
        expect(screen.getByRole('heading', { name: 'cefr' })).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'progress.tab_cefr' })).toHaveAttribute('aria-pressed', 'true');

        await renderAt('/progress?tab=vocabulary');
        expect(screen.getByRole('heading', { name: 'vocabulary' })).toBeInTheDocument();
    });

    it('falls back to the CEFR tab for an unknown tab', async () => {
        await renderAt('/progress?tab=nope');
        expect(screen.getByRole('heading', { name: 'cefr' })).toBeInTheDocument();
    });

    it('keeps the chosen class when switching tabs, and keeps focus on the tab bar', async () => {
        await renderAt('/progress');
        fireEvent.click(screen.getByRole('button', { name: 'class c2' }));
        expect(screen.getByTestId('class')).toHaveTextContent('c2');

        fireEvent.click(screen.getByRole('button', { name: 'progress.tab_grammar' }));
        expect(screen.getByRole('heading', { name: 'grammar' })).toBeInTheDocument();
        expect(screen.getByTestId('class')).toHaveTextContent('c2');
        expect(screen.getByTestId('search')).toHaveTextContent('?class=c2&tab=grammar');
        expect(screen.getByRole('button', { name: 'progress.tab_grammar' })).toHaveFocus();

        fireEvent.click(screen.getByRole('button', { name: 'progress.tab_cefr' }));
        expect(screen.getByTestId('search')).toHaveTextContent(/^\?class=c2$/);
    });

    it('starts on the Topbar class and stores only a different choice', async () => {
        settings.current = { activeClassId: 'c1' };
        await renderAt('/progress');
        expect(screen.getByTestId('class')).toHaveTextContent('c1');

        fireEvent.click(screen.getByRole('button', { name: 'class all' }));
        expect(screen.getByTestId('class')).toHaveTextContent('all');
        expect(screen.getByTestId('search')).toHaveTextContent('?class=all');

        fireEvent.click(screen.getByRole('button', { name: 'class c1' }));
        expect(screen.getByTestId('search')).toBeEmptyDOMElement();
    });

    it('ignores a class in the address that does not exist', async () => {
        settings.current = { activeClassId: 'c1' };
        await renderAt('/progress?class=gone');
        expect(screen.getByTestId('class')).toHaveTextContent('c1');
    });

    it('follows the Topbar again when its class changes', async () => {
        await renderAt('/progress?class=c2');
        expect(screen.getByTestId('class')).toHaveTextContent('c2');

        act(() => settings.set('c1'));
        expect(screen.getByTestId('class')).toHaveTextContent('c1');
        expect(screen.getByTestId('search')).toBeEmptyDOMElement();
    });
});
