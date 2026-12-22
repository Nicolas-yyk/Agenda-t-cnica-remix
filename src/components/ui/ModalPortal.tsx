import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';

let openModalCount = 0;
let previousBodyOverflow = '';

interface ModalPortalProps {
  children: React.ReactNode;
}

/**
 * Renderiza modais e bottom-sheets diretamente em document.body para evitar que
 * ancestrais com transform/filter/overflow afetem o posicionamento `fixed`,
 * garantindo abertura sempre visível na viewport atual e trava de scroll no fundo.
 */
export const ModalPortal: React.FC<ModalPortalProps> = ({ children }) => {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (openModalCount === 0) {
      previousBodyOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
    }
    openModalCount += 1;

    return () => {
      openModalCount = Math.max(0, openModalCount - 1);
      if (openModalCount === 0) {
        document.body.style.overflow = previousBodyOverflow;
      }
    };
  }, []);

  if (typeof document === 'undefined') {
    return null;
  }

  return createPortal(children, document.body);
};
