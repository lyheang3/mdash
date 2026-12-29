import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from 'react';

export function Modal({ onClose, children, ...props }: ComponentPropsWithoutRef<'dialog'> & { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return <dialog {...props} ref={ref} onCancel={event => {
    event.preventDefault();
    onClose();
  }} onClick={event => {
    if (event.target === event.currentTarget) onClose();
  }}>{children}</dialog>;
}
