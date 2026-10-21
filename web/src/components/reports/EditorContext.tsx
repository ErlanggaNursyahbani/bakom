"use client";

import { createContext, useContext, useRef, type ReactNode, type RefObject } from "react";

/** Lets the workflow buttons save pending editor changes before submitting. */
type Flush = () => Promise<boolean>;

const EditorFlushContext = createContext<RefObject<Flush | null> | null>(null);

export function EditorFlushProvider({ children }: { children: ReactNode }) {
  const ref = useRef<Flush | null>(null);
  return <EditorFlushContext.Provider value={ref}>{children}</EditorFlushContext.Provider>;
}

/** The ref the editor registers its flush function in (null outside a provider). */
export function useEditorFlush(): RefObject<Flush | null> | null {
  return useContext(EditorFlushContext);
}
