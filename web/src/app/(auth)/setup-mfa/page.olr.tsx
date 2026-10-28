import { redirect } from "next/navigation";

/** OLR build runs in demo mode (no MFA): the login page explains when an account still needs MFA. */
export default function SetupMfaPage(): never {
  redirect("/login");
}
