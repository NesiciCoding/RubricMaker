import React, { useState } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

// Drop-in for MemoryRouter that is a data router, which hooks like useBlocker require.
export function MemoryRouter({
    initialEntries = ['/'],
    children,
}: {
    initialEntries?: string[];
    children: React.ReactNode;
}) {
    const [router] = useState(() => createMemoryRouter([{ path: '*', element: children }], { initialEntries }));
    return <RouterProvider router={router} />;
}
