// setPointerCapture throws NotFoundError when the pointer is no longer active (released before
// the handler ran, or a synthetic event); the drag still works without capture, so keep going.
export function capturePointer(element: Element | null | undefined, pointerId: number): void {
    try {
        element?.setPointerCapture?.(pointerId);
    } catch {
        // capture is an enhancement, not a requirement
    }
}
