import type React from 'react';
import { saveAs } from 'file-saver';

/** Saves the first chart (svg) inside the container as a PNG on a white background. */
export function exportChartAsPng(containerRef: React.RefObject<HTMLDivElement | null>, filename: string) {
    /* v8 ignore next -- every export button renders alongside a chart container with an svg */
    if (!containerRef.current) return;
    const svg = containerRef.current.querySelector('svg');
    /* v8 ignore next -- every export button renders alongside a chart container with an svg */
    if (!svg) return;
    const svgData = new XMLSerializer().serializeToString(svg);
    const svgBlob = new Blob([svgData], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = svg.clientWidth || 600;
        canvas.height = svg.clientHeight || 420;
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
        canvas.toBlob((blob) => {
            if (blob) saveAs(blob, filename);
        }, 'image/png');
    };
    img.src = url;
}
