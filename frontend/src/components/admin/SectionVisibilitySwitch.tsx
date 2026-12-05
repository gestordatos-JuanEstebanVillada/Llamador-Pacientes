import { Eye, EyeOff } from "lucide-react";

export function SectionVisibilitySwitch({
  visible,
  onChange,
  id,
}: {
  visible: boolean;
  onChange: (visible: boolean) => void;
  id: string;
}) {
  return (
    <label
      htmlFor={id}
      className="inline-flex shrink-0 cursor-pointer select-none items-center gap-2"
    >
      {visible ? (
        <Eye className="h-4 w-4 text-slate-400" aria-hidden />
      ) : (
        <EyeOff className="h-4 w-4 text-slate-400" aria-hidden />
      )}
      <span className="text-xs font-medium text-slate-500">{visible ? "Visible" : "Oculto"}</span>
      <span className="relative inline-flex h-7 w-12 shrink-0">
        <input
          id={id}
          type="checkbox"
          role="switch"
          aria-checked={visible}
          className="peer sr-only"
          checked={visible}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span
          className={`absolute inset-0 rounded-full transition-colors ${
            visible ? "bg-[#E11D48]" : "bg-slate-200"
          }`}
        />
        <span
          className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${
            visible ? "left-[calc(100%-1.625rem)]" : "left-0.5"
          }`}
        />
      </span>
    </label>
  );
}