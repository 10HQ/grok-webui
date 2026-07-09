import { useEffect } from "react";

export type ToastItem = {
  id: string;
  type: "info" | "error" | "success";
  text: string;
};

export function ToastHost({
  items,
  onDismiss,
}: {
  items: ToastItem[];
  onDismiss: (id: string) => void;
}) {
  return (
    <div className="toast-host" aria-live="polite">
      {items.map((t) => (
        <ToastRow key={t.id} item={t} onDismiss={onDismiss} />
      ))}
    </div>
  );
}

function ToastRow({
  item,
  onDismiss,
}: {
  item: ToastItem;
  onDismiss: (id: string) => void;
}) {
  useEffect(() => {
    const t = setTimeout(() => onDismiss(item.id), item.type === "error" ? 8000 : 4000);
    return () => clearTimeout(t);
  }, [item.id, item.type, onDismiss]);

  return (
    <div className={`toast toast-${item.type}`} onClick={() => onDismiss(item.id)}>
      {item.text}
    </div>
  );
}
