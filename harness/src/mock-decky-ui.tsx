// Shim for @decky/ui, swapped in only inside the harness (see
// vite.config.ts alias) so that src/index.tsx can be imported completely
// unmodified. Implements real behavior for every export index.tsx uses,
// styled with harness-only CSS classes (see preview.css) instead of
// Steam's runtime-resolved class names, which don't exist outside Steam.
//
// If index.tsx starts using an @decky/ui export not implemented here,
// Vite will throw a clear "no matching export" error at that import —
// add the missing piece below rather than guessing.

import * as React from "react";
import { useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";

export const staticClasses = {
  Title: "mock-static-title",
};

export function definePlugin<T>(fn: () => T): () => T {
  return fn;
}

export function PanelSection({
  title,
  children,
}: {
  title?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="mock-panel-section">
      {title && <div className="mock-panel-title">{title}</div>}
      {children}
    </div>
  );
}

export function PanelSectionRow({ children }: { children?: React.ReactNode }) {
  return <div className="mock-panel-row">{children}</div>;
}

export function ButtonItem({
  children,
  onClick,
  disabled,
}: {
  children?: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  layout?: string;
}) {
  return (
    <button onClick={onClick} disabled={disabled}>
      {children}
    </button>
  );
}

export function Field({
  label,
  children,
}: {
  label?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div>
      {label && <label>{label}</label>}
      {children}
    </div>
  );
}

export function TextField({
  value,
  onChange,
  description,
}: {
  value?: string;
  onChange?: React.ChangeEventHandler<HTMLInputElement>;
  description?: string;
}) {
  return (
    <div>
      <input type="text" value={value} onChange={onChange} />
      {description && (
        <div style={{ fontSize: 11, color: "#8b9b99", marginTop: 4 }}>
          {description}
        </div>
      )}
    </div>
  );
}

export function Spinner() {
  return <span>⏳</span>;
}

export function ModalRoot({
  children,
  closeModal,
}: {
  children?: React.ReactNode;
  closeModal?: () => void;
  [key: string]: any;
}) {
  return (
    <div className="mock-modal">
      {children}
      <div style={{ marginTop: 8 }}>
        <button onClick={closeModal}>Close</button>
      </div>
    </div>
  );
}

// Injected by showModal so a button click can dismiss the modal. The real
// @decky/ui passes this in the same way.
export interface ConfirmModalProps {
  strTitle?: React.ReactNode;
  strDescription?: React.ReactNode;
  strOKButtonText?: React.ReactNode;
  strCancelButtonText?: React.ReactNode;
  bDestructiveWarning?: boolean;
  onOK?: () => void;
  onCancel?: () => void;
  closeModal?: () => void;
  children?: React.ReactNode;
}

export function ConfirmModal({
  strTitle,
  strDescription,
  strOKButtonText = "OK",
  strCancelButtonText = "Cancel",
  bDestructiveWarning,
  onOK,
  onCancel,
  closeModal,
  children,
}: ConfirmModalProps) {
  return (
    <div className="mock-modal">
      {strTitle && <div className="mock-modal-title">{strTitle}</div>}
      {strDescription && <div className="mock-modal-desc">{strDescription}</div>}
      {children}
      <div className="mock-modal-buttons">
        <button
          className={bDestructiveWarning ? "mock-modal-destructive" : undefined}
          onClick={() => {
            onOK?.();
            closeModal?.();
          }}
        >
          {strOKButtonText}
        </button>
        <button
          onClick={() => {
            onCancel?.();
            closeModal?.();
          }}
        >
          {strCancelButtonText}
        </button>
      </div>
    </div>
  );
}

export interface ShowModalResult {
  Close: () => void;
  Update: (modal: React.ReactNode) => void;
}

export function showModal(modal: React.ReactNode): ShowModalResult {
  const host = document.createElement("div");
  host.className = "mock-modal-backdrop";
  document.body.appendChild(host);
  const root = createRoot(host);

  const close = () => {
    root.unmount();
    host.remove();
  };
  const withClose = (node: React.ReactNode) =>
    React.isValidElement(node)
      ? React.cloneElement(node as React.ReactElement<any>, { closeModal: close })
      : node;

  root.render(withClose(modal));
  return { Close: close, Update: (m) => root.render(withClose(m)) };
}

export interface DropdownOption {
  data: string;
  label: React.ReactNode;
}

export function DropdownItem({
  label,
  rgOptions,
  selectedOption,
  onChange,
}: {
  label?: React.ReactNode;
  rgOptions: DropdownOption[];
  selectedOption: string;
  onChange: (option: DropdownOption) => void;
}) {
  return (
    <div>
      {label && <label>{label}</label>}
      <select
        value={selectedOption}
        onChange={(e) => {
          const opt = rgOptions.find((o) => o.data === e.target.value);
          if (opt) onChange(opt);
        }}
      >
        {rgOptions.map((o) => (
          <option key={o.data} value={o.data}>
            {typeof o.label === "string" ? o.label : o.data}
          </option>
        ))}
      </select>
    </div>
  );
}
