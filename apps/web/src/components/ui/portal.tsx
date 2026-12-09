import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface PortalProps {
  children: ReactNode;
}

/**
 * Renders overlays directly under document.body so page-level stacking
 * contexts (for example the `isolate` wrappers used by page layouts) can
 * never paint the application header above a modal.
 */
export function Portal({ children }: PortalProps) {
  return createPortal(children, document.body);
}
