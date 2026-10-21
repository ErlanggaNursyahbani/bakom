/** Result of an admin/profile server action, consumed by useActionState in client forms. */
export interface ActionState {
  ok?: boolean;
  error?: string;
  message?: string;
  /** One-time secret to show the admin (temporary password). Never logged. */
  secret?: string;
  /** Changes on every result so clients can react (toast, close dialog) to repeated identical results. */
  at?: number;
}

export interface ChainState {
  checked?: number;
  ok?: boolean;
  brokenAt?: number | null;
  at?: number;
  error?: string;
}
