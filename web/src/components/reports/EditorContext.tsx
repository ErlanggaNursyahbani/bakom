"use client";

import { createContext, useContext, useRef, useState, type ReactNode, type RefObject } from "react";

/** Lets the workflow buttons save pending editor changes before submitting, and know whether there are any. */
type Flush = () => Promise<boolean>;

interface EditorState {
  flush: RefObject<Flush | null>;
  /** Unsaved edits: "Simpan versi" is then the one primary action, otherwise "Ajukan". */
  dirty: boolean;
  setDirty: (dirty: boolean) => void;
}

const EditorContext = createContext<EditorState | null>(null);

export function EditorFlushProvider({ children }: { children: ReactNode }) {
  const flush = useRef<Flush | null>(null);
  const [dirty, setDirty] = useState(false);
  return <EditorContext.Provider value={{ flush, dirty, setDirty }}>{children}</EditorContext.Provider>;
}

/** The ref the editor registers its flush function in (null outside a provider). */
export function useEditorFlush(): RefObject<Flush | null> | null {
  return useContext(EditorContext)?.flush ?? null;
}

export function useEditorDirty(): [boolean, (dirty: boolean) => void] {
  const ctx = useContext(EditorContext);
  return [ctx?.dirty ?? false, ctx?.setDirty ?? (() => {})];
}
