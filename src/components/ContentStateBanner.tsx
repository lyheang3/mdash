import { MatrixLoader } from './MotionPrimitives';
import { X } from 'lucide-react';
import type { Task } from '../types/domain';

export function Loader({ small = false, refresh = false, label = 'Loading workspace' }) {
  return (
    <div
      role="status"
      aria-busy="true"
      className={refresh ? 'nx-revalidating' : small ? 'nx-loader nx-loader-sm' : 'nx-loader'}
    >
      <MatrixLoader variant={refresh ? 'scan' : small ? 'pulse' : 'twinkle'} />
      <span className="sr-only">{label}</span>
    </div>
  );
}
export function ErrorBanner({
  message,
  onRetry,
  onClose,
}: {
  message: string;
  onRetry?: () => void;
  onClose?: () => void;
}) {
  return (
    <div role="alert" className="panel nx-row error">
      <span className="grow">{message}</span>
      {onRetry && (
        <button className="nx-action" onClick={onRetry}>
          Retry
        </button>
      )}
      {onClose && (
        <button className="icon-btn" aria-label="Close error" onClick={onClose}>
          <X />
        </button>
      )}
    </div>
  );
}
export type Toast = { message: string; undoTask?: Task };
export function UndoToast({
  toast,
  onUndo,
  onClose,
}: {
  toast: Toast;
  onUndo: (task: Task) => void;
  onClose: () => void;
}) {
  return (
    <div role="status" className="toast panel tools">
      <span className="grow">{toast.message}</span>
      {toast.undoTask && (
        <button className="nx-link" onClick={() => onUndo(toast.undoTask!)}>
          Undo
        </button>
      )}
      <button className="icon-btn" aria-label="Close notification" onClick={onClose}>
        <X />
      </button>
    </div>
  );
}
