import type { ReactNode } from 'react';
import { Draggable } from '@hello-pangea/dnd';
import CardGrip from './CardGrip';

export interface DraggableRowProps {
    draggableId: string;
    index: number;
    /** Accessible name of the grip. */
    gripLabel: string;
    onClick?: () => void;
    /** The row's cells; `grip` goes at the start of the first one. */
    children: (grip: ReactNode) => ReactNode;
}

/**
 * A list-view table row that drags by its grip, inside a `<Droppable>` `<tbody>`. Pair it with
 * `lockTableRowCells` in `onBeforeCapture` so the lifted row keeps its column widths.
 */
export default function DraggableRow({ draggableId, index, gripLabel, onClick, children }: DraggableRowProps) {
    return (
        <Draggable draggableId={draggableId} index={index}>
            {(provided, snapshot) => (
                <tr
                    ref={provided.innerRef}
                    {...provided.draggableProps}
                    onClick={onClick}
                    style={{
                        cursor: onClick ? 'pointer' : undefined,
                        ...(snapshot.isDragging
                            ? { display: 'table', background: 'var(--bg-elevated)', boxShadow: 'var(--shadow-lg)' }
                            : {}),
                        ...provided.draggableProps.style,
                    }}
                >
                    {children(
                        <CardGrip
                            {...provided.dragHandleProps}
                            label={gripLabel}
                            size={13}
                            // A press that never turns into a drag must not open the row.
                            onClick={(event) => event.stopPropagation()}
                        />
                    )}
                </tr>
            )}
        </Draggable>
    );
}
